import test from "node:test";
import assert from "node:assert/strict";
import { aggregate, windowStarts, earliestStart, periods, NO_KEY } from "../lib/aggregate.mjs";
import { call, callFromCSV, callFromRecord } from "../lib/source.mjs";
import { parseCSV, parseCSVObjects } from "../lib/csv.mjs";

import "../ui/view.js";

const V = globalThis.KeyUsageView;

const NOW = new Date(2026, 11, 4, 23, 0, 0); // Dec 4, local time

function at(day, hour = 12, month = 11) {
  return new Date(2026, month, day, hour, 0, 0);
}

function mk(t, extra = {}) {
  return call({ t, agent: "claude", provider: "anthropic", model: "claude-x", input: 100, output: 10, cost: 0.01, ...extra });
}

test("windows start at local midnights", () => {
  const s = windowStarts(NOW);
  assert.equal(s.today.getTime(), new Date(2026, 11, 4).getTime());
  assert.equal(s.week.getTime(), new Date(2026, 10, 28).getTime());
  assert.equal(s.month.getTime(), new Date(2026, 11, 1).getTime());
  // the page reads back to the start of last month (for "last month by now")
  assert.equal(earliestStart(NOW).getTime(), new Date(2026, 10, 1).getTime());
  // ...or further, when 30 days or the week before reach past it
  const p = periods(new Date(2026, 2, 3, 10)); // Mar 3
  assert.equal(p.earliest.getTime(), new Date(2026, 1, 1).getTime());
  assert.equal(periods(new Date(2026, 0, 2, 10)).earliest.getTime(), new Date(2025, 11, 1).getTime());
});

test("calls fall into today, 7 days and this month", () => {
  const calls = [
    mk(at(4)), // today
    mk(at(2)), // this week & month
    mk(at(29, 12, 10)), // Nov 29: week, not month
    mk(at(20, 12, 10)), // Nov 20: neither
  ];
  const r = aggregate(calls, { now: NOW });
  assert.equal(r.totals.today.calls, 1);
  assert.equal(r.totals.week.calls, 3);
  assert.equal(r.totals.month.calls, 2);
  assert.equal(r.calls, 3);
  assert.equal(r.totals.week.tokens, 330);
  assert.ok(Math.abs(r.totals.month.cost - 0.02) < 1e-9);
});

test("gateway keys are grouped by id, with models below and a no-key row", () => {
  const calls = [
    mk(at(4), { callerKeyId: "k1", callerKeyName: "alice", model: "m1" }),
    mk(at(4), { callerKeyId: "k1", callerKeyName: "alice", model: "m2", input: 1000 }),
    mk(at(3), { callerKeyId: "k2", callerKeyName: "bob", model: "m1" }),
    mk(at(3)),
  ];
  const r = aggregate(calls, { now: NOW });
  const keys = r.dimensions.key;
  assert.deepEqual(keys.map((k) => k.id).sort(), ["k1", "k2", NO_KEY].sort());
  const alice = keys.find((k) => k.id === "k1");
  assert.equal(alice.label, "alice");
  assert.equal(alice.windows.today.calls, 2);
  assert.equal(alice.children.length, 2);
  assert.equal(alice.children[0].label, "m2"); // most tokens first
  assert.equal(keys[0].id, "k1");
  // models list keys below them
  const m1 = r.dimensions.model.find((m) => m.id === "anthropic/m1");
  assert.deepEqual(m1.children.map((c) => c.id).sort(), ["k1", "k2"]);
});

test("a renamed key takes its newest name", () => {
  const r = aggregate([
    mk(at(1), { callerKeyId: "k1", callerKeyName: "old" }),
    mk(at(3), { callerKeyId: "k1", callerKeyName: "new" }),
    mk(at(2), { callerKeyId: "k1", callerKeyName: "middle" }),
  ], { now: NOW });
  assert.equal(r.dimensions.key[0].label, "new");
});

test("handed-on tries count tokens, not calls; unpriced is not zero cost", () => {
  const r = aggregate([
    mk(at(4), { handedOn: true, failed: true }),
    mk(at(4), { cost: null }),
    mk(at(4), { failed: true }),
  ], { now: NOW });
  const t = r.totals.today;
  assert.equal(t.calls, 2);
  assert.equal(t.errors, 1);
  assert.equal(t.tokens, 330);
  assert.equal(t.unpriced, 1);
  assert.ok(Math.abs(t.cost - 0.02) < 1e-9);
});

test("upstream groups accounts and API keys", () => {
  const r = aggregate([
    mk(at(4), { account: "a@x.com" }),
    mk(at(4), { providerKeyName: "prod key", providerKeyId: "fp1" }),
    mk(at(4)),
  ], { now: NOW });
  const kinds = r.dimensions.upstream.map((u) => u.kind).sort();
  assert.deepEqual(kinds, ["account", "api-key", "provider"]);
});

test("daily series run from the start of last month to today", () => {
  const r = aggregate([mk(at(4), { callerKeyId: "k1" }), mk(at(1)), mk(at(15, 12, 10), { callerKeyId: "k1" })], { now: NOW });
  assert.equal(r.daily.days[0], "2026-11-01");
  assert.equal(r.daily.days.at(-1), "2026-12-04");
  assert.equal(r.daily.days.length, 34);
  assert.equal(r.daily.total.calls.at(-1), 1);
  assert.equal(r.daily.total.tokens.at(-1), 110);
  assert.equal(r.daily.key.k1.calls.at(-1), 1);
  assert.equal(r.daily.key.k1.calls[14], 1); // Nov 15
  assert.equal(r.daily.key[NO_KEY].calls[30], 1); // Dec 1
  assert.equal(r.daily.model["anthropic/claude-x"].calls.reduce((a, b) => a + b), 3);
  // Nov 15 is neither in the week nor the month: not in the table
  assert.equal(r.dimensions.key.find((k) => k.id === "k1").windows.month.calls, 1);
});

test("comparisons: each window against the same span before it", () => {
  const calls = [
    mk(at(4, 10)), // today 10:00 (now is 23:00)
    mk(at(3, 9)), // yesterday 09:00: before "now" yesterday
    mk(at(3, 23, 11), { input: 5000 }), // yesterday 23:00: not before "now" yesterday
    mk(at(26, 12, 10)), // Nov 26: in the 7 days before the week
    mk(at(3, 12, 10)), // Nov 3: last month by the 4th's 23:00
    mk(at(10, 12, 10)), // Nov 10: last month, but past "by now"
  ];
  const r = aggregate(calls, { now: NOW });
  assert.equal(r.prev.today.calls, 1); // 09:00 only: [Dec 3 00:00, Dec 3 23:00)
  assert.equal(r.prev.week.calls, 1); // Nov 26
  assert.equal(r.prev.month.calls, 1); // Nov 3
});

test("hourly series cover the 7-day window, by key and model", () => {
  const r = aggregate([mk(at(4, 10), { callerKeyId: "k1" }), mk(at(28, 0, 10))], { now: NOW });
  assert.equal(r.hourly.hours, 7 * 24);
  assert.equal(r.hourly.todayIndex, 6 * 24);
  assert.equal(r.hourly.total.calls[6 * 24 + 10], 1);
  assert.equal(r.hourly.total.calls[0], 1);
  assert.equal(r.hourly.key.k1.calls[6 * 24 + 10], 1);
});

test("heatmap counts weekday x hour over 30 days; recent calls newest first", () => {
  const r = aggregate([mk(at(4, 10)), mk(at(3, 22)), mk(at(1, 3, 10))], { now: NOW });
  const fri = new Date(2026, 11, 4).getDay();
  assert.equal(r.heat.calls[fri * 24 + 10], 1);
  assert.equal(r.heat.calls.reduce((a, b) => a + b), 2); // Nov 1 is past 30 days
  assert.equal(r.recent.length, 2);
  assert.ok(r.recent[0].t > r.recent[1].t);
});

test("CSV rows from magpie usage --csv become calls", () => {
  const csv = [
    "time,agent,requested_model,provider,host,model,served_model,swapped,effort,input_tokens,output_tokens,cache_write_tokens,cache_read_tokens,reasoning_tokens,cost_usd,duration_ms,ttft_ms,status,error,session,kind,provider_key_id,provider_key_name,provider_account,route_id,request_id,endpoint,error_message,error_type,source,rejected,session_provider,session_account,session_official_login,caller_key_id,caller_key_name,response_id,upstream,cache_write_5m_tokens,cache_write_1h_tokens,tries,handed_on",
    '2026-12-03T22:53:43Z,cursor,,cursor,,grok,,false,,82167,918,0,19200,0,0.179442,0,,200,false,s1,,,,a@b.c,,r1,,"bad, ""quoted""\nline",,,false,,,false,ck1,team-a,,,0,0,,false',
    "2026-12-03T22:54:43Z,cursor,,cursor,,grok,,false,,1,1,0,0,0,,0,,500,true,s1,,,,,,r2,,,,,false,,,false,,,,,0,0,,true",
    "2026-12-03T22:55:43Z,cursor,,cursor,,grok,,false,,1,1,0,0,0,,0,,403,true,s1,,,,,,r3,,,,,true,,,false,,,,,0,0,,false",
  ].join("\n");
  const rows = parseCSVObjects(csv);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].error_message, 'bad, "quoted"\nline');
  const calls = rows.map(callFromCSV).filter(Boolean);
  assert.equal(calls.length, 2); // the rejected one is left out
  assert.equal(calls[0].callerKeyId, "ck1");
  assert.equal(calls[0].callerKeyName, "team-a");
  assert.equal(calls[0].account, "a@b.c");
  assert.equal(calls[0].input, 82167);
  assert.equal(calls[0].cost, 0.179442);
  assert.equal(calls[1].cost, null);
  assert.equal(calls[1].failed, true);
  assert.equal(calls[1].handedOn, true);
});

test("usage.jsonl records become calls", () => {
  const c = callFromRecord({ t: "2026-12-03T16:12:17.696Z", agent: "cursor", provider: "cursor", host: "api.x as me@x.com", model: "m", in: 5, out: 6, cache_read: 7, cache_write: 8, status: 200, callerKeyId: "k", callerKeyName: "n", cost: 0.5 });
  assert.equal(c.account, "me@x.com");
  assert.equal(c.callerKeyId, "k");
  assert.equal(c.cacheRead, 7);
  assert.equal(c.cost, 0.5);
  assert.equal(callFromRecord({ t: "x" }), null);
  assert.equal(callFromRecord({ t: "2026-12-03T16:12:17Z", rejected: true }), null);
});

test("csv parser keeps empty trailing fields", () => {
  assert.deepEqual(parseCSV("a,b,\n1,,3\n"), [["a", "b", ""], ["1", "", "3"]]);
});

test("view: comparisons, forecast, budget parsing", () => {
  assert.deepEqual(V.delta(0, 0), null);
  assert.equal(V.delta(5, 0).kind, "new");
  assert.equal(V.delta(150, 100).kind, "up");
  assert.equal(V.deltaText(V.delta(150, 100), "en"), "↑ 50%");
  assert.equal(V.deltaText(V.delta(50, 100), "zh"), "↓ 50%");
  assert.equal(V.deltaText(V.delta(100, 100), "zh"), "持平");
  assert.equal(V.parseAmount("5000万"), 5e7);
  assert.equal(V.parseAmount("50M"), 5e7);
  assert.equal(V.parseAmount("1.5亿"), 1.5e8);
  assert.equal(V.parseAmount("$12.5"), 12.5);
  assert.equal(V.parseAmount(""), 0);
  assert.ok(Number.isNaN(V.parseAmount("abc")));

  const r = aggregate([mk(at(1)), mk(at(3))], { now: NOW });
  const f = V.monthForecast(r, "tokens");
  assert.equal(f.sofar, 220);
  // 220 over ~3.96 days of a 31-day month
  const frac = (NOW - new Date(2026, 11, 1)) / (31 * 86400000);
  assert.ok(Math.abs(f.value - 220 / frac) < 1e-6);
});

test("view: trend models for every range and split", () => {
  const calls = [];
  for (let d = 1; d <= 30; d += 1) calls.push(mk(at(d, 12, 10), { callerKeyId: d % 2 ? "k1" : "k2", model: d % 3 ? "a" : "b" }));
  for (let d = 1; d <= 4; d += 1) calls.push(mk(at(d, 9), { callerKeyId: "k1" }));
  const r = aggregate(calls, { now: NOW });
  for (const range of ["24h", "7d", "30d", "month"]) {
    for (const by of ["total", "key", "model", "upstream", "agent"]) {
      const m = V.trendModel(r, { range, by, metric: "tokens", lang: "zh", budget: { tokens: 5000 } });
      const want = { "24h": 24, "7d": by === "total" ? 168 : 56, "30d": 30, month: 31 }[range];
      assert.equal(m.labels.length, want, `${range} ${by}`);
      for (const s of m.series) assert.equal(s.values.length, m.labels.length, `${range} ${by} ${s.id}`);
      assert.ok(m.series.length >= 1, `${range} ${by}`);
    }
  }
  const month = V.trendModel(r, { range: "month", by: "total", metric: "tokens", lang: "en", budget: { tokens: 5000 } });
  const ids = month.series.map((s) => s.id);
  assert.deepEqual(ids, ["total", "last", "forecast"]);
  assert.equal(month.series[0].values[3], 4 * 110); // Dec 4: 4 calls so far
  assert.equal(month.series[0].values[4], null); // the future is not drawn
  assert.equal(month.series[1].values[29], 30 * 110); // last month, all 30 days
  assert.equal(month.guides[0].value, 5000);
  const wk = V.trendModel(r, { range: "7d", by: "key", metric: "calls", lang: "en" });
  const hourly = V.trendModel(r, { range: "7d", by: "total", metric: "calls", lang: "en" });
  const sumOf = (a) => a.reduce((x, v) => x + (v || 0), 0);
  assert.equal(sumOf(wk.series.flatMap((s) => s.values)), sumOf(hourly.series[0].values));
  assert.equal(wk.labels[0], "11/28 00:00 – 02:59");
  const d30 = V.trendModel(r, { range: "30d", by: "total", metric: "calls", lang: "en" });
  assert.equal(d30.series[1].id, "avg7");
  const byKey = V.trendModel(r, { range: "30d", by: "key", metric: "calls", lang: "en" });
  assert.deepEqual(byKey.series.map((s) => s.id).sort(), ["k1", "k2"]);
  const top1 = V.topSeries(r, r.daily.key, "key", "calls", 0, r.daily.days.length, 1, "en");
  assert.equal(top1.length, 2);
  assert.equal(top1[1].id, "__other");
});

test("view: share and insights", () => {
  const r = aggregate([
    mk(at(4), { callerKeyId: "k1", callerKeyName: "alpha", input: 900 }),
    mk(at(4), { callerKeyId: "k2", callerKeyName: "beta" }),
    mk(at(2), { callerKeyId: "k2", callerKeyName: "beta", failed: true }),
  ], { now: NOW });
  const items = V.shareItems(r, "key", "today", "tokens", "en");
  assert.deepEqual(items.map((i) => i.name), ["alpha", "beta"]);
  const ins = V.insights(r, "tokens", "en", { code: "usd", rate: 1 });
  const by = Object.fromEntries(ins.map((i) => [i.id, i]));
  assert.equal(by.topKey.value, "alpha");
  assert.equal(by.errors.value, "33.3%");
  assert.ok(by.peak.value.startsWith("12:00"));
});

test("view formats tokens and money", () => {
  assert.equal(V.tokens(1234567, "en"), "1.23M");
  assert.equal(V.tokens(310509, "zh"), "31.1万");
  assert.equal(V.tokens(999, "en"), "999");
  assert.equal(V.money(0.473457, { code: "usd", rate: 1 }), "$0.47");
  assert.equal(V.money(1, { code: "cny", rate: 7 }), "¥7.00");
  assert.equal(V.money(0.001, { code: "usd", rate: 1 }), "<$0.01");
  const rows = [{ id: "a", label: "alpha", windows: { today: { tokens: 1 }, week: {}, month: {} }, children: [{ id: "m", label: "gpt-x", windows: {} }] }];
  assert.equal(V.filterRows(rows, "gpt").length, 1);
  assert.equal(V.filterRows(rows, "gpt")[0].forcedOpen, true);
  assert.equal(V.filterRows(rows, "zzz").length, 0);
});
