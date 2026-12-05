import { describe, expect, test } from "vitest";
import { aggregate } from "../src/aggregate";
import { resolveDisplay } from "../src/settings";
import { call, type Call } from "../src/source";
import { fmtOf } from "../src/shared/format";
import type { Usage } from "../src/shared/types";
import { at } from "../src/shared/zone";
import { words } from "../web/src/lib/i18n";
import { cumulative, delta, deltaText, filterRows, insights, monthForecast, shareItems, topSeries, trendModel } from "../web/src/lib/model";

const TZ = "Asia/Tokyo";
const NOW = at(2026, 12, 4, TZ, 23);
const t = (m: number, d: number, h = 12) => new Date(at(2026, m, d, TZ, h));
const mk = (when: Date, extra: Partial<Call> = {}) => call({ t: when, agent: "claude", provider: "anthropic", model: "claude-x", input: 100, output: 10, cacheRead: 1000, cost: 0.01, ...extra });

function usage(calls: Call[]): Usage {
  const a = aggregate(calls, { now: NOW, timeZone: TZ });
  return { ...a, source: { kind: "cli", detail: "" }, display: resolveDisplay({ timeZone: TZ }, {}, "cli"), version: "t" } as Usage;
}

const en = words("en");
const zh = words("zh");

describe("comparisons and forecast", () => {
  test("delta", () => {
    expect(delta(0, 0)).toBeNull();
    expect(delta(5, 0)!.kind).toBe("new");
    expect(deltaText(delta(150, 100), en)).toBe("↑ 50%");
    expect(deltaText(delta(50, 100), zh)).toBe("↓ 50%");
    expect(deltaText(delta(100, 100), zh)).toBe("持平");
    expect(deltaText(delta(2000, 100), en)).toBe("↑ 19×");
  });

  test("the month at the pace so far", () => {
    const u = usage([mk(t(12, 1)), mk(t(12, 3))]);
    const f = monthForecast(u, "total");
    expect(f.sofar).toBe(2 * 1110);
    const frac = (NOW - at(2026, 12, 1, TZ)) / (31 * 86_400_000);
    expect(f.value).toBeCloseTo(2220 / frac, 6);
  });
});

describe("trend models", () => {
  const calls: Call[] = [];
  for (let d = 1; d <= 30; d += 1) calls.push(mk(t(11, d), { callerKeyId: d % 2 ? "k1" : "k2", model: d % 3 ? "a" : "b" }));
  for (let d = 1; d <= 4; d += 1) calls.push(mk(t(12, d, 9), { callerKeyId: "k1" }));
  const u = usage(calls);

  test("every range and split has a point per label", () => {
    for (const range of ["24h", "7d", "30d", "month"] as const) {
      for (const by of ["total", "parts", "key", "model", "upstream", "agent"] as const) {
        const m = trendModel(u, { range, by, metric: "total", w: zh, budget: { tokens: 5000 } });
        const want = { "24h": 24, "7d": by === "total" ? 168 : 56, "30d": 30, month: 31 }[range];
        expect(m.labels, `${range} ${by}`).toHaveLength(want);
        for (const s of m.series) expect(s.values, `${range} ${by} ${s.id}`).toHaveLength(want);
        expect(m.series.length, `${range} ${by}`).toBeGreaterThan(0);
      }
    }
  });

  test("token parts stack to the total", () => {
    const parts = trendModel(u, { range: "30d", by: "parts", metric: "total", w: en });
    const total = trendModel(u, { range: "30d", by: "total", metric: "total", w: en });
    expect(parts.stacked).toBe(true);
    expect(parts.series.map((s) => s.id).sort()).toEqual(["cacheRead", "input", "output"]);
    const sumAt = (i: number) => parts.series.reduce((a, s) => a + (s.values[i] || 0), 0);
    for (let i = 0; i < 30; i += 1) expect(sumAt(i)).toBe(total.series[0].values[i]);
    // in + out shows only those two
    const io = trendModel(u, { range: "30d", by: "parts", metric: "io", w: en });
    expect(io.series.map((s) => s.id).sort()).toEqual(["input", "output"]);
    // parts make no sense for calls: it falls back to the total
    expect(trendModel(u, { range: "30d", by: "parts", metric: "calls", w: en }).stacked).toBe(false);
  });

  test("the month, cumulative: this month, last month, forecast, budget", () => {
    const m = trendModel(u, { range: "month", by: "total", metric: "total", w: en, budget: { tokens: 5000 } });
    expect(m.series.map((s) => s.id)).toEqual(["total", "last", "forecast"]);
    expect(m.series[0].values[3]).toBe(4 * 1110);
    expect(m.series[0].values[4]).toBeNull();
    expect(m.series[1].values[29]).toBe(30 * 1110);
    expect(m.guides[0].value).toBe(5000);
    const cost = trendModel(u, { range: "month", by: "total", metric: "cost", w: en, budget: { cost: 3 } });
    expect(cost.guides[0].value).toBe(3);
  });

  test("hours read in the reader's zone; 7 days split by 3 hours sums the same", () => {
    const day = trendModel(u, { range: "24h", by: "total", metric: "calls", w: en });
    expect(day.labels[9]).toBe("09:00–09:59");
    expect(day.series[0].values[9]).toBe(1);
    const wk = trendModel(u, { range: "7d", by: "key", metric: "calls", w: en });
    const hr = trendModel(u, { range: "7d", by: "total", metric: "calls", w: en });
    const s = (a: (number | null)[]) => a.reduce<number>((x, v) => x + (v || 0), 0);
    expect(s(wk.series.flatMap((x) => x.values))).toBe(s(hr.series[0].values));
    expect(wk.labels[0]).toBe("11/28 00:00 – 02:59");
  });

  test("top series and the rest", () => {
    const top1 = topSeries(u, u.daily.key, "key", "calls", 0, u.daily.days.length, 1, en);
    expect(top1).toHaveLength(2);
    expect(top1[1].id).toBe("__other");
    expect(cumulative([1, 2, null, 3], 2)).toEqual([1, 3, 3, null]);
  });
});

describe("share, insights, filter", () => {
  const u = usage([
    mk(t(12, 4), { callerKeyId: "k1", callerKeyName: "alpha", input: 900 }),
    mk(t(12, 4), { callerKeyId: "k2", callerKeyName: "beta" }),
    mk(t(12, 2), { callerKeyId: "k2", callerKeyName: "beta", failed: true }),
  ]);
  const f = fmtOf({ chineseUnits: false, currency: "usd", rate: 1 });

  test("share", () => {
    expect(shareItems(u, "key", "today", "total", en).map((i) => i.name)).toEqual(["alpha", "beta"]);
  });

  test("insights", () => {
    const by = Object.fromEntries(insights(u, "total", f, en).map((i) => [i.id, i]));
    expect(by.topKey.value).toBe("alpha");
    expect(by.errors.value).toBe("33.3%");
    expect(by.peak.value).toBe("12:00–12:59");
    // cache hit: of every prompt token, the ones read from the cache
    expect(by.cache.value).toBe(`${((3000 / (3000 + 1100)) * 100).toFixed(1)}%`);
  });

  test("filter keeps a parent whose child matches", () => {
    const rows = filterRows(u.dimensions.key, "claude");
    expect(rows.length).toBe(2);
    expect(rows[0].forcedOpen).toBe(true);
    expect(filterRows(u.dimensions.key, "zzz")).toHaveLength(0);
  });
});
