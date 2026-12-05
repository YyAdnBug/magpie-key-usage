// What the receipt, the bill and the share card print, from the page's
// data: the picked range's lines per key and model, and its totals. Kept
// apart from the drawing so a test can read it.
import { cacheHitRate, totalTokens } from "@shared/metrics";
import type { Row, Totals, Usage } from "@shared/types";
import type { Words } from "@/lib/i18n";
import { rangeName, rowLabel } from "@/lib/model";

export interface Line {
  name: string;
  sub: string;
  tokens: number;
  calls: number;
  cost: number;
  unpriced: number;
  parts: Pick<Totals, "input" | "output" | "cacheRead" | "cacheWrite">;
  children: { name: string; tokens: number; calls: number; cost: number }[];
}

export interface Printout {
  title: string;
  period: string;
  periodDays: number;
  issued: string;
  number: string;
  zone: string;
  totals: Totals;
  tokens: number;
  lines: Line[];
  models: { name: string; tokens: number; share: number }[];
  hit: number | null;
  series: number[]; // the range's total tokens point by point
  peak: { label: string; tokens: number } | null;
  // the cache discount: what the cached prompt would have cost as fresh
  // input, at a typical 10% cache-read price — an estimate, said so
  cacheSaved: number;
}

const lineOf = (r: Row, w: Words): Line => ({
  name: rowLabel(r, w).name,
  sub: rowLabel(r, w).sub,
  tokens: totalTokens(r.windows.range),
  calls: r.windows.range.calls,
  cost: r.windows.range.cost,
  unpriced: r.windows.range.unpriced,
  parts: r.windows.range,
  children: (r.children ?? [])
    .filter((c) => c.windows.range.calls || totalTokens(c.windows.range))
    .sort((a, b) => totalTokens(b.windows.range) - totalTokens(a.windows.range))
    .map((c) => ({ name: rowLabel(c, w).name, tokens: totalTokens(c.windows.range), calls: c.windows.range.calls, cost: c.windows.range.cost })),
});

// A stable number for the printout: the range and the moment it was read.
function serial(u: Usage): string {
  let h = 2166136261;
  for (const ch of `${u.range.fromDay}${u.range.toDay}${u.generatedAt}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return String(h % 100000000).padStart(8, "0");
}

export function printout(u: Usage, w: Words): Printout {
  const t = u.totals.range;
  const lines = u.dimensions.key
    .filter((r) => r.windows.range.calls || totalTokens(r.windows.range))
    .sort((a, b) => totalTokens(b.windows.range) - totalTokens(a.windows.range))
    .map((r) => lineOf(r, w));
  const tokens = totalTokens(t);
  const models = u.dimensions.model
    .map((r) => ({ name: r.label, tokens: totalTokens(r.windows.range) }))
    .filter((m) => m.tokens > 0)
    .sort((a, b) => b.tokens - a.tokens)
    .map((m) => ({ ...m, share: tokens ? m.tokens / tokens : 0 }));
  const R = u.range;
  const series = R.total.input.map((v, i) => v + R.total.output[i] + R.total.cacheRead[i] + R.total.cacheWrite[i]).slice(0, Math.min(R.buckets.length, R.nowIndex + 1));
  const pi = series.indexOf(Math.max(0, ...series));
  // fresh input's share of the cost is unknown per call; estimate the cache
  // discount as 90% of what the cache reads would cost at the range's mean
  // price per fresh-equivalent token
  const priced = t.input + t.output * 5 + t.cacheRead * 0.1 + t.cacheWrite * 1.25;
  const perUnit = priced > 0 ? t.cost / priced : 0;
  const cacheSaved = t.cacheRead * 0.9 * perUnit;
  const issued = new Intl.DateTimeFormat("sv-SE", { timeZone: u.timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(u.generatedAt));
  return {
    title: rangeName(u, w),
    period: R.fromDay === R.toDay ? R.fromDay : `${R.fromDay} ~ ${R.toDay}`,
    periodDays: R.days,
    issued,
    number: serial(u),
    zone: u.timeZone,
    totals: t,
    tokens,
    lines,
    models,
    hit: cacheHitRate(t),
    series,
    peak: pi >= 0 && series[pi] > 0 ? { label: R.buckets[pi].label, tokens: series[pi] } : null,
    cacheSaved,
  };
}
