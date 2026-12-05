import { describe, expect, test } from "vitest";
import { aggregate, earliestStart, NO_KEY, periods } from "../src/aggregate";
import { call, callFromCSV, callFromRecord, type Call } from "../src/source";
import { parseCSV, parseCSVObjects } from "../src/csv";
import { totalTokens, ioTokens, cacheHitRate, metricOf } from "../src/shared/metrics";
import { at, dayKey } from "../src/shared/zone";

const TZ = "Asia/Tokyo";
// Fri Dec 4 2026, 23:00 in Tokyo
const NOW = at(2026, 12, 4, TZ, 23);
const t = (m: number, d: number, h = 12, zone = TZ) => new Date(at(2026, m, d, zone, h));
const mk = (when: Date, extra: Partial<Call> = {}) =>
  call({ t: when, agent: "claude", provider: "anthropic", model: "claude-x", input: 100, output: 10, cost: 0.01, ...extra });

describe("time zones", () => {
  test("windows start at the reader's midnights, whatever the computer's zone", () => {
    const p = periods(NOW, TZ);
    expect(dayKey(p.today, TZ)).toBe("2026-12-04");
    expect(new Date(p.today).toISOString()).toBe("2026-12-03T15:00:00.000Z");
    expect(dayKey(p.week, TZ)).toBe("2026-11-28");
    expect(dayKey(p.month, TZ)).toBe("2026-12-01");
    expect(dayKey(p.prevMonth, TZ)).toBe("2026-11-01");
    expect(dayKey(earliestStart(NOW, TZ), TZ)).toBe("2026-11-01");
  });

  test("the same calls counted in UTC and in Tokyo give different todays", () => {
    // 2026-12-04 08:00 Tokyo = 2026-12-03 23:00 UTC
    const calls = [mk(new Date("2026-12-03T23:00:00Z"))];
    const now = Date.parse("2026-12-04T10:00:00Z");
    expect(aggregate(calls, { now, timeZone: TZ }).totals.today.calls).toBe(1);
    expect(aggregate(calls, { now, timeZone: "UTC" }).totals.today.calls).toBe(0);
  });

  test("a DST zone keeps 24 hours a day except its switch day", () => {
    // New York leaves DST on 2026-11-01: that day has 25 hours
    expect(at(2026, 11, 2, "America/New_York") - at(2026, 11, 1, "America/New_York")).toBe(25 * 3600_000);
    expect(at(2026, 11, 3, "America/New_York") - at(2026, 11, 2, "America/New_York")).toBe(24 * 3600_000);
  });
});

describe("windows and comparisons", () => {
  test("calls fall into today, 7 days and this month", () => {
    const r = aggregate([mk(t(12, 4)), mk(t(12, 2)), mk(t(11, 29)), mk(t(11, 20))], { now: NOW, timeZone: TZ });
    expect(r.totals.today.calls).toBe(1);
    expect(r.totals.week.calls).toBe(3);
    expect(r.totals.month.calls).toBe(2);
    expect(r.calls).toBe(3);
  });

  test("each window against the same span before it", () => {
    const r = aggregate(
      [
        mk(t(12, 4, 10)), // today
        mk(t(12, 3, 9)), // yesterday 09:00: before "now" (23:00) yesterday
        mk(t(12, 3, 23, TZ)), // yesterday 23:00: not before it
        mk(t(11, 26)), // in the 7 days before the week
        mk(t(11, 3)), // last month by the 4th's 23:00
        mk(t(11, 10)), // last month, past "by now"
      ],
      { now: NOW, timeZone: TZ },
    );
    expect(r.prev.today.calls).toBe(1);
    expect(r.prev.week.calls).toBe(1);
    expect(r.prev.month.calls).toBe(1);
  });
});

describe("tokens", () => {
  // The case that read wrong: a call that is mostly a cached prompt.
  const heavy = { input: 84, output: 66_537, cacheRead: 10_723_436, cacheWrite: 343_247 };

  test("the total counts every token read and written, as vendors bill", () => {
    const r = aggregate([mk(t(12, 4), { ...heavy, cost: 5.19 })], { now: NOW, timeZone: TZ });
    const w = r.totals.today;
    expect(totalTokens(w)).toBe(84 + 66_537 + 10_723_436 + 343_247);
    expect(ioTokens(w)).toBe(66_621);
    expect(metricOf(w, "total")).toBe(11_133_304);
    expect(cacheHitRate(w)).toBeCloseTo(10_723_436 / (84 + 10_723_436 + 343_247), 6);
  });

  test("series keep the four parts apart", () => {
    const r = aggregate([mk(t(12, 4, 10), { ...heavy })], { now: NOW, timeZone: TZ });
    const i = r.daily.days.indexOf("2026-12-04");
    expect(r.daily.total.cacheRead[i]).toBe(10_723_436);
    expect(r.daily.total.output[i]).toBe(66_537);
    const h = r.hourly.todayIndex + 10;
    expect(r.hourly.total.cacheWrite[h]).toBe(343_247);
  });

  test("tables are ranked by the total, not by input + output", () => {
    const r = aggregate(
      [
        mk(t(12, 4), { callerKeyId: "io", input: 50_000, output: 1_000, cacheRead: 0 }),
        mk(t(12, 4), { callerKeyId: "cached", input: 100, output: 100, cacheRead: 2_000_000 }),
      ],
      { now: NOW, timeZone: TZ },
    );
    expect(r.dimensions.key.map((k) => k.id)).toEqual(["cached", "io"]);
  });

  test("handed-on tries count tokens, not calls; unpriced is not zero cost", () => {
    const r = aggregate([mk(t(12, 4), { handedOn: true, failed: true }), mk(t(12, 4), { cost: null }), mk(t(12, 4), { failed: true })], { now: NOW, timeZone: TZ });
    const w = r.totals.today;
    expect(w.calls).toBe(2);
    expect(w.errors).toBe(1);
    expect(ioTokens(w)).toBe(330);
    expect(w.unpriced).toBe(1);
    expect(w.cost).toBeCloseTo(0.02, 9);
  });
});

describe("groups", () => {
  test("gateway keys by id, with models below and a no-key row", () => {
    const r = aggregate(
      [
        mk(t(12, 4), { callerKeyId: "k1", callerKeyName: "alice", model: "m1" }),
        mk(t(12, 4), { callerKeyId: "k1", callerKeyName: "alice", model: "m2", input: 1000 }),
        mk(t(12, 3), { callerKeyId: "k2", callerKeyName: "bob", model: "m1" }),
        mk(t(12, 3)),
      ],
      { now: NOW, timeZone: TZ },
    );
    const keys = r.dimensions.key;
    expect(keys.map((k) => k.id).sort()).toEqual(["k1", "k2", NO_KEY].sort());
    const alice = keys.find((k) => k.id === "k1")!;
    expect(alice.label).toBe("alice");
    expect(alice.children!.map((c) => c.label)).toEqual(["m2", "m1"]);
    const m1 = r.dimensions.model.find((m) => m.id === "anthropic/m1")!;
    expect(m1.children!.map((c) => c.id).sort()).toEqual(["k1", "k2"]);
  });

  test("a renamed key takes its newest name", () => {
    const r = aggregate([mk(t(12, 1), { callerKeyId: "k", callerKeyName: "old" }), mk(t(12, 3), { callerKeyId: "k", callerKeyName: "new" }), mk(t(12, 2), { callerKeyId: "k", callerKeyName: "mid" })], { now: NOW, timeZone: TZ });
    expect(r.dimensions.key[0].label).toBe("new");
  });

  test("upstream: accounts, API keys and bare providers", () => {
    const r = aggregate([mk(t(12, 4), { account: "a@x.com" }), mk(t(12, 4), { providerKeyName: "prod" }), mk(t(12, 4))], { now: NOW, timeZone: TZ });
    expect(r.dimensions.upstream.map((u) => u.kind).sort()).toEqual(["account", "api-key", "provider"]);
  });
});

describe("series", () => {
  test("daily from the start of last month to today, per key", () => {
    const r = aggregate([mk(t(12, 4), { callerKeyId: "k1" }), mk(t(12, 1)), mk(t(11, 15), { callerKeyId: "k1" })], { now: NOW, timeZone: TZ });
    expect(r.daily.days[0]).toBe("2026-11-01");
    expect(r.daily.days.at(-1)).toBe("2026-12-04");
    expect(r.daily.days).toHaveLength(34);
    expect(r.daily.key.k1.calls[14]).toBe(1);
    expect(r.daily.key[NO_KEY].calls[30]).toBe(1);
    expect(r.monthDays).toBe(31);
  });

  test("hourly covers the 7-day window; heat is weekday × hour in the zone", () => {
    const r = aggregate([mk(t(12, 4, 10), { callerKeyId: "k1" }), mk(t(11, 28, 0))], { now: NOW, timeZone: TZ });
    expect(r.hourly.hours).toBe(168);
    expect(r.hourly.todayIndex).toBe(144);
    expect(r.hourly.total.calls[144 + 10]).toBe(1);
    expect(r.hourly.total.calls[0]).toBe(1);
    expect(r.hourly.key.k1.calls[154]).toBe(1);
    expect(r.heat.calls[5 * 24 + 10]).toBe(1); // Friday 10:00
    expect(r.recent[0].t > r.recent[1].t).toBe(true);
  });
});

describe("sources", () => {
  test("magpie usage --csv rows", () => {
    const csv = [
      "time,agent,requested_model,provider,model,input_tokens,output_tokens,cache_write_tokens,cache_read_tokens,reasoning_tokens,cost_usd,status,error,provider_key_id,provider_key_name,provider_account,error_message,rejected,caller_key_id,caller_key_name,handed_on",
      '2026-12-03T22:53:43Z,cursor,,cursor,grok,82167,918,0,19200,0,0.179442,200,false,,,a@b.c,"bad, ""quoted""\nline",false,ck1,team-a,false',
      "2026-12-03T22:54:43Z,cursor,,cursor,grok,1,1,0,0,0,,500,true,,,,,false,,,true",
      "2026-12-03T22:55:43Z,cursor,,cursor,grok,1,1,0,0,0,,403,true,,,,,true,,,false",
    ].join("\n");
    const rows = parseCSVObjects(csv);
    expect(rows[0].error_message).toBe('bad, "quoted"\nline');
    const calls = rows.map(callFromCSV).filter(Boolean) as Call[];
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ callerKeyId: "ck1", callerKeyName: "team-a", account: "a@b.c", input: 82167, cacheRead: 19200, cost: 0.179442 });
    expect(calls[1]).toMatchObject({ cost: null, failed: true, handedOn: true });
  });

  test("usage.jsonl records", () => {
    const c = callFromRecord({ t: "2026-12-03T16:12:17Z", provider: "p", host: "api.x as me@x.com", model: "m", in: 5, out: 6, cache_read: 7, cache_write: 8, status: 200, callerKeyId: "k", cost: 0.5 })!;
    expect(c).toMatchObject({ account: "me@x.com", callerKeyId: "k", cacheRead: 7, cacheWrite: 8, cost: 0.5 });
    expect(callFromRecord({ t: "x" })).toBeNull();
    expect(callFromRecord({ t: "2026-12-03T16:12:17Z", rejected: true })).toBeNull();
  });

  test("csv keeps empty trailing fields", () => {
    expect(parseCSV("a,b,\n1,,3\n")).toEqual([["a", "b", ""], ["1", "", "3"]]);
  });
});
