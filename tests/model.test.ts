import { describe, expect, test } from "vitest";
import { aggregate } from "../src/aggregate";
import { resolveDisplay } from "../src/settings";
import { call, type Call } from "../src/source";
import { fmtOf } from "../src/shared/format";
import type { Usage } from "../src/shared/types";
import { at } from "../src/shared/zone";
import { words } from "../web/src/lib/i18n";
import { cumulative, delta, deltaText, filterRows, insights, monthForecast, prevName, rangeName, shareItems, topSeries, trendModel } from "../web/src/lib/model";
import type { RangeSpec } from "../src/shared/types";
import { printout } from "../web/src/print/data";

const TZ = "Asia/Tokyo";
const NOW = at(2026, 12, 4, TZ, 23);
const t = (m: number, d: number, h = 12) => new Date(at(2026, m, d, TZ, h));
const mk = (when: Date, extra: Partial<Call> = {}) => call({ t: when, agent: "claude", provider: "anthropic", model: "claude-x", input: 100, output: 10, cacheRead: 1000, cost: 0.01, ...extra });

function usage(calls: Call[], range: RangeSpec = { preset: "30d" }): Usage {
  const a = aggregate(calls, { now: NOW, timeZone: TZ, range });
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

describe("trend models over the picked range", () => {
  const calls: Call[] = [];
  for (let d = 1; d <= 30; d += 1) calls.push(mk(t(11, d), { callerKeyId: d % 2 ? "k1" : "k2", model: d % 3 ? "a" : "b" }));
  for (let d = 1; d <= 4; d += 1) calls.push(mk(t(12, d, 9), { callerKeyId: "k1" }));

  test("every preset and split has a point per bucket", () => {
    for (const preset of ["today", "yesterday", "7d", "30d", "90d", "month", "lastMonth", "all"] as const) {
      const u = usage(calls, { preset });
      for (const by of ["total", "parts", "key", "model", "upstream", "agent"] as const) {
        for (const cum of [false, true]) {
          const m = trendModel(u, { by, metric: "total", w: zh, cumulative: cum, budget: { tokens: 5000 } });
          expect(m.labels, `${preset} ${by}`).toHaveLength(u.range.buckets.length);
          for (const s of m.series) expect(s.values, `${preset} ${by} ${s.id}`).toHaveLength(u.range.buckets.length);
        }
      }
    }
  });

  test("the total, the span before it dashed, and a 7-day average over days", () => {
    const u = usage(calls, { preset: "30d" });
    const m = trendModel(u, { by: "total", metric: "calls", w: en });
    expect(m.series.map((s) => s.id)).toEqual(["total", "prev", "avg7"]);
    expect(m.series[0].total).toBe(30); // Nov 5 – Dec 4
    expect(m.series[1].dashed).toBe(true);
    expect(rangeName(u, en)).toBe("Last 30 days");
    expect(prevName(u, zh)).toContain("较上一期");
  });

  test("token parts stack to the total", () => {
    const u = usage(calls, { preset: "30d" });
    const parts = trendModel(u, { by: "parts", metric: "total", w: en });
    const total = trendModel(u, { by: "total", metric: "total", w: en });
    expect(parts.stacked).toBe(true);
    expect(parts.series.map((s) => s.id).sort()).toEqual(["cacheRead", "input", "output"]);
    const at = (i: number) => parts.series.reduce((a, s) => a + (s.values[i] || 0), 0);
    for (let i = 0; i < 30; i += 1) expect(at(i)).toBe(total.series[0].values[i]);
    expect(trendModel(u, { by: "parts", metric: "io", w: en }).series.map((s) => s.id).sort()).toEqual(["input", "output"]);
    expect(trendModel(u, { by: "parts", metric: "calls", w: en }).stacked).toBe(false);
  });

  test("this month, cumulative: last month, forecast, budget", () => {
    const u = usage(calls, { preset: "month" });
    const m = trendModel(u, { by: "total", metric: "total", w: en, cumulative: true, budget: { tokens: 5000 } });
    expect(m.series.map((s) => s.id)).toEqual(["total", "prev"]);
    expect(m.series[0].values).toEqual([1110, 2220, 3330, 4440]);
    expect(m.guides[0].value).toBe(5000);
    // the forecast needs days left in the range: this month's range ends today
    expect(monthForecast(u, "total").sofar).toBe(4440);
  });

  test("today by the hour, now marked; cumulative stops at now", () => {
    const u = usage(calls, { preset: "today" });
    const m = trendModel(u, { by: "total", metric: "calls", w: en, cumulative: true });
    expect(m.labels[9]).toBe("09:00–09:59");
    expect(m.series[0].values[9]).toBe(1);
    expect(m.series[0].values[23]).toBe(1);
  });

  test("top series and the rest", () => {
    const u = usage(calls, { preset: "30d" });
    const top1 = topSeries(u, u.range.by.key, "key", "calls", 1, en);
    expect(top1).toHaveLength(2);
    expect(top1[1].id).toBe("__other");
    expect(cumulative([1, 2, null, 3], 2)).toEqual([1, 3, 3, null]);
  });
});

describe("share, insights, filter", () => {
  const u = usage([
    mk(t(12, 4), { callerKeyId: "k1", callerKeyName: "alpha", input: 900, cacheRead: 5000 }),
    mk(t(12, 4), { callerKeyId: "k2", callerKeyName: "beta" }),
    mk(t(12, 2), { callerKeyId: "k2", callerKeyName: "beta", failed: true }),
  ]);
  const f = fmtOf({ chineseUnits: false, currency: "usd", rate: 1 });

  test("share over the range", () => {
    expect(shareItems(u, "key", "total", en).map((i) => i.name)).toEqual(["alpha", "beta"]);
  });

  test("insights", () => {
    const by = Object.fromEntries(insights(u, "total", f, en).map((i) => [i.id, i]));
    expect(by.topKey.value).toBe("alpha");
    expect(by.errors.value).toBe("33.3%");
    expect(by.peak.value).toBe("12:00–12:59");
    expect(by.busiest.value).toBe("2026-12-04");
    // cache hit: of every prompt token, the ones read from the cache
    expect(by.cache.value).toBe(`${((7000 / (7000 + 1100)) * 100).toFixed(1)}%`);
  });

  test("the printout: keys, models, totals and a serial", () => {
    const p = printout(u, en);
    expect(p.lines.map((l) => l.name)).toEqual(["alpha", "beta"]);
    expect(p.lines[1].calls).toBe(2);
    expect(p.lines[0].children[0].name).toBe("claude-x");
    expect(p.tokens).toBe(5910 + 1110 * 2);
    expect(p.models[0]).toMatchObject({ name: "claude-x", share: 1 });
    expect(p.number).toMatch(/^\d{8}$/);
    expect(p.period).toBe("2026-11-05 ~ 2026-12-04");
    expect(p.series.length).toBe(30);
  });

  test("filter keeps a parent whose child matches", () => {
    const rows = filterRows(u.dimensions.key, "claude");
    expect(rows.length).toBe(2);
    expect(rows[0].forcedOpen).toBe(true);
    expect(filterRows(u.dimensions.key, "zzz")).toHaveLength(0);
  });
});
