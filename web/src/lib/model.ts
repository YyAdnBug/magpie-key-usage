// The page's derived numbers, with no React: comparisons, the month's
// forecast, chart series, the share donut and the insights. Tested directly.
import { cacheHitRate, metricOf, seriesOf } from "@shared/metrics";
import { compact, money, pct, type Fmt } from "@shared/format";
import type { Dim, Metric, Row, Series, Totals, Usage, Win } from "@shared/types";
import { md } from "@shared/zone";
import type { Words } from "./i18n";

const DAY = 86_400_000;
const HOUR = 3_600_000;

export type Range = "24h" | "7d" | "30d" | "month";
export type SplitBy = "total" | "parts" | Dim;

// ---- numbers ---------------------------------------------------------------

export function fmtMetric(v: number, m: Metric, f: Fmt, axis = false): string {
  if (m === "cost") return money(v, f, { axis });
  if (m === "calls") return axis ? compact(v, { ...f, chineseUnits: false }) : Math.round(v).toLocaleString("en-US");
  return compact(v, f);
}

export interface Delta {
  kind: "up" | "down" | "flat" | "new";
  ratio: number;
}

export function delta(cur: number, prev: number): Delta | null {
  if (!cur && !prev) return null;
  if (!prev) return { kind: "new", ratio: Infinity };
  const ratio = (cur - prev) / prev;
  if (Math.abs(ratio) < 0.005) return { kind: "flat", ratio: 0 };
  return { kind: ratio > 0 ? "up" : "down", ratio };
}

export function deltaText(d: Delta | null, w: Words): string {
  if (!d) return "";
  if (d.kind === "new") return w.newly;
  if (d.kind === "flat") return w.flat;
  const r = Math.abs(d.ratio);
  const p = r >= 10 ? `${Math.round(r)}×` : pct(r, r >= 1 ? 0 : 1);
  return `${d.kind === "up" ? "↑" : "↓"} ${p}`;
}

// The month at the pace so far: what it comes to by its end.
export function monthForecast(u: Usage, m: Metric) {
  const start = Date.parse(u.starts.month);
  const end = Date.parse(u.monthEnd);
  const now = Date.parse(u.now);
  const elapsed = Math.max(0, now - start);
  const sofar = metricOf(u.totals.month, m);
  if (elapsed < HOUR || !sofar) return { sofar, value: sofar, thin: true };
  return { sofar, value: (sofar * (end - start)) / elapsed, thin: elapsed < 3 * DAY };
}

// ---- labels ----------------------------------------------------------------

export function rowLabel(row: Pick<Row, "kind" | "label" | "id" | "sub">, w: Words): { name: string; sub: string } {
  if (row.kind === "none") return { name: w.noKey, sub: "" };
  if (row.kind === "key") return { name: row.label, sub: row.label !== row.id ? row.id : "" };
  if (row.kind === "model") return { name: row.label, sub: row.sub };
  if (row.kind === "account") return { name: row.label, sub: `${row.sub} · ${w.account}` };
  if (row.kind === "api-key") return { name: row.label, sub: `${row.sub} · ${w.apiKey}` };
  return { name: row.label, sub: row.sub || "" };
}

// A series id's name: from the table's rows, or from the id itself (a key
// or model used last month only has no row this month).
export function labelOf(u: Usage, dim: Dim, id: string, w: Words): string {
  const row = u.dimensions[dim]?.find((r) => r.id === id);
  if (row) return rowLabel(row, w).name;
  if (dim === "key") return id === "none" ? w.noKey : id;
  if (dim === "model") return id.includes("/") ? id.slice(id.indexOf("/") + 1) : id;
  if (dim === "upstream") {
    const [p, who] = id.split("\u001f");
    return who || p;
  }
  return id;
}

export function filterRows(rows: Row[], query: string): (Row & { forcedOpen?: boolean })[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const hit = (r: Row) => `${r.label} ${r.id} ${r.sub}`.toLowerCase().includes(q);
  const out: (Row & { forcedOpen?: boolean })[] = [];
  for (const r of rows) {
    if (hit(r)) out.push(r);
    else {
      const kids = (r.children ?? []).filter(hit);
      if (kids.length) out.push({ ...r, children: kids, forcedOpen: true });
    }
  }
  return out;
}

export function sortRows<T extends Row>(rows: T[], m: Metric, win: Win): T[] {
  return [...rows].sort(
    (a, b) =>
      metricOf(b.windows[win], m) - metricOf(a.windows[win], m) ||
      metricOf(b.windows.month, m) - metricOf(a.windows.month, m) ||
      a.label.localeCompare(b.label),
  );
}

// ---- chart series ----------------------------------------------------------

export interface ModelSeries {
  id: string;
  name: string;
  values: (number | null)[];
  total?: number;
  dashed?: boolean;
  area?: boolean;
  other?: boolean;
  role?: "total" | "prev" | "forecast" | "avg" | "part";
}

export interface TrendModel {
  labels: string[];
  ticks: { i: number; text: string }[];
  series: ModelSeries[];
  guides: { id: string; name: string; value: number }[];
  markers: { i: number; text?: string }[];
  stacked: boolean;
  keepOrder: boolean;
}

const sum = (a: (number | null)[], from = 0, to = a.length) => {
  let s = 0;
  for (let i = Math.max(0, from); i < Math.min(a.length, to); i += 1) s += a[i] || 0;
  return s;
};

const PARTS = ["cacheRead", "input", "output", "cacheWrite"] as const;

// The parts of the total stacked: what the total is made of.
function partSeries(s: Series, from: number, to: number, w: Words): ModelSeries[] {
  return PARTS.map((p) => {
    const values = s[p].slice(from, to);
    return { id: p, name: w[p], values, total: sum(values), role: "part" as const };
  }).filter((x) => x.total > 0);
}

// The `top` biggest series of a map over [from, to), and the rest as one.
export function topSeries(u: Usage, map: Record<string, Series>, dim: Dim, m: Metric, from: number, to: number, top: number, w: Words): ModelSeries[] {
  const all = Object.entries(map || {}).map(([id, s]) => {
    const values = seriesOf(s, m).slice(from, to);
    return { id, values, total: sum(values) };
  });
  const live = all.filter((s) => s.total > 0).sort((a, b) => b.total - a.total);
  const out: ModelSeries[] = live.slice(0, top).map((s) => ({ ...s, name: labelOf(u, dim, s.id, w) }));
  const rest = live.slice(top);
  if (rest.length) {
    const values = new Array<number>(to - from).fill(0);
    for (const s of rest) s.values.forEach((v, i) => (values[i] += v));
    out.push({ id: "__other", name: `${w.other} (${rest.length})`, values, total: sum(values), other: true });
  }
  return out;
}

export function cumulative(values: (number | null)[], upto?: number): (number | null)[] {
  let acc = 0;
  return values.map((v, i) => {
    if (upto != null && i > upto) return null;
    acc += v || 0;
    return acc;
  });
}

function bucket(m: TrendModel, b: number): TrendModel {
  const n = Math.ceil(m.labels.length / b);
  return {
    ...m,
    labels: Array.from({ length: n }, (_, i) => {
      const a = m.labels[i * b];
      const z = m.labels[Math.min(m.labels.length, (i + 1) * b) - 1];
      return `${a.split("–")[0]} – ${z.slice(z.lastIndexOf(" ") + 1).split("–")[0].replace(":00", ":59")}`;
    }),
    ticks: m.ticks.map((t) => ({ i: Math.floor(t.i / b), text: t.text })),
    markers: m.markers.map((k) => ({ ...k, i: Math.floor(k.i / b) })),
    series: m.series.map((s) => ({
      ...s,
      values: Array.from({ length: n }, (_, i) => {
        const part = s.values.slice(i * b, (i + 1) * b);
        return part.every((v) => v == null) ? null : part.reduce<number>((x, v) => x + (v || 0), 0);
      }),
    })),
  };
}

// The hour labels, read in the reader's zone: the series start at the
// zone's midnight, so the hour of point i is i mod 24 — except across a
// DST switch, which the label tolerates.
function hourLabel(startIso: string, i: number, zone: string) {
  const d = new Date(Date.parse(startIso) + i * HOUR);
  const p = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", month: "numeric", day: "numeric", hour: "2-digit" }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { m: get("month"), d: get("day"), h: get("hour") };
}

export function trendModel(u: Usage, o: { range: Range; by: SplitBy; metric: Metric; w: Words; budget?: { tokens?: number; cost?: number }; top?: number }): TrendModel {
  const { range, by, w } = o;
  // the token parts only add up for token metrics
  const metric = o.metric;
  const parts = by === "parts" && (metric === "total" || metric === "io");
  const top = o.top ?? 6;
  const now = Date.parse(u.now);
  const out: TrendModel = { labels: [], ticks: [], series: [], guides: [], markers: [], stacked: parts, keepOrder: false };
  const partList = (s: Series, from: number, to: number) =>
    metric === "io" ? partSeries(s, from, to, w).filter((x) => x.id === "input" || x.id === "output") : partSeries(s, from, to, w);

  if (range === "24h" || range === "7d") {
    const H = u.hourly;
    const nowIdx = Math.floor((now - Date.parse(H.start)) / HOUR);
    const from = range === "24h" ? H.todayIndex : 0;
    const to = range === "24h" ? Math.min(H.hours, H.todayIndex + 24) : H.hours;
    for (let i = from; i < to; i += 1) {
      const { m, d, h } = hourLabel(H.start, i, u.timeZone);
      out.labels.push(range === "24h" ? `${h}:00–${h}:59` : `${m}/${d} ${h}:00`);
      if (range === "24h" ? Number(h) % 3 === 0 : h === "00") out.ticks.push({ i: i - from, text: range === "24h" ? `${h}:00` : `${m}/${d}` });
    }
    const cut = (vals: (number | null)[]) => vals.map((v, i) => (from + i > nowIdx ? null : v));
    if (parts) {
      out.series = partList(H.total, from, to).map((s) => ({ ...s, values: cut(s.values) }));
    } else if (by === "total" || by === "parts") {
      const vals = seriesOf(H.total, metric).slice(from, to);
      out.series.push({ id: "total", name: range === "24h" ? w.today : w.total, values: cut(vals), area: true, total: sum(vals), role: "total" });
      if (range === "24h" && from >= 24) {
        const y = seriesOf(H.total, metric).slice(from - 24, from);
        out.series.push({ id: "yesterday", name: w.yesterday, values: y, dashed: true, total: sum(y), role: "prev" });
      }
    } else {
      out.series = topSeries(u, H[by], by, metric, from, to, top, w).map((s) => ({ ...s, values: cut(s.values) }));
    }
    if (range === "7d") out.markers.push({ i: H.todayIndex, text: w.today });
    if (range === "7d" && by !== "total") return bucket(out, 3);
    return out;
  }

  const D = u.daily;
  const last = D.days.length - 1;
  if (range === "30d") {
    const from = Math.max(0, D.days.indexOf(u.startDays.days30));
    const to = D.days.length;
    for (let i = from; i < to; i += 1) {
      out.labels.push(D.days[i]);
      out.ticks.push({ i: i - from, text: md(D.days[i]) });
    }
    if (parts) out.series = partList(D.total, from, to);
    else if (by === "total" || by === "parts") {
      const vals = seriesOf(D.total, metric).slice(from, to);
      out.series.push({ id: "total", name: w.total, values: vals, area: true, total: sum(vals), role: "total" });
      out.series.push({
        id: "avg7",
        name: w.avg7,
        values: vals.map((_, i) => sum(vals, Math.max(0, i - 6), i + 1) / (i + 1 - Math.max(0, i - 6))),
        dashed: true,
        role: "avg",
      });
    } else out.series = topSeries(u, D[by], by, metric, from, to, top, w);
    const mi = D.days.indexOf(u.startDays.month) - from;
    if (mi > 0) out.markers.push({ i: mi, text: md(u.startDays.month) });
    return out;
  }

  // the month, cumulative, by day of the month
  const len = u.monthDays;
  const from = D.days.indexOf(u.startDays.month);
  const upto = last - from;
  const [yy, mm] = u.startDays.month.split("-").map(Number);
  for (let i = 0; i < len; i += 1) {
    out.labels.push(`${mm}/${i + 1}`);
    if (i === 0 || (i + 1) % 5 === 0 || i === len - 1) out.ticks.push({ i, text: `${mm}/${i + 1}` });
  }
  void yy;
  const pad = (a: number[]) => a.concat(new Array(Math.max(0, len - a.length)).fill(0)).slice(0, len);
  if (parts) {
    out.series = partList(D.total, from, from + len).map((s) => {
      const c = cumulative(pad(s.values as number[]), upto);
      return { ...s, values: c, total: c[upto] ?? 0 };
    });
  } else if (by === "total" || by === "parts") {
    const cum = cumulative(pad(seriesOf(D.total, metric).slice(from, from + len)), upto);
    out.series.push({ id: "total", name: w.thisMonth, values: cum, area: true, total: cum[upto] ?? 0, role: "total" });
    const pFrom = D.days.indexOf(u.startDays.prevMonth);
    if (pFrom >= 0) {
      const pc = cumulative(seriesOf(D.total, metric).slice(pFrom, from)).slice(0, len);
      out.series.push({ id: "last", name: w.lastMonth, values: pad(pc as number[]).map((v, i) => (i < pc.length ? v : null)), dashed: true, total: (pc.at(-1) as number) ?? 0, role: "prev" });
    }
    const f = monthForecast(u, metric);
    if (f.value > 0 && upto < len - 1) {
      const fc = new Array<number | null>(len).fill(null);
      const base = (cum[upto] as number) || 0;
      const perDay = (f.value - base) / (len - 1 - upto);
      for (let i = upto; i < len; i += 1) fc[i] = base + perDay * (i - upto);
      out.series.push({ id: "forecast", name: w.forecastLine, values: fc, dashed: true, total: f.value, role: "forecast" });
    }
    const b = metric === "total" ? o.budget?.tokens : metric === "cost" ? o.budget?.cost : 0;
    if (b && b > 0) out.guides.push({ id: "budget", name: w.budgetLine, value: b });
    out.keepOrder = true;
  } else {
    out.series = topSeries(u, D[by], by, metric, from, Math.min(D.days.length, from + len), top, w).map((s) => {
      const c = cumulative(pad(s.values as number[]), upto);
      return { ...s, values: c, total: c[upto] ?? 0 };
    });
  }
  out.markers.push({ i: upto, text: w.now });
  return out;
}

// The last `n` days of one row, for a table sparkline.
export function sparkValues(u: Usage, dim: Dim, id: string, m: Metric, n = 14): number[] {
  return seriesOf(u.daily[dim]?.[id], m, n).slice(-n);
}

export function shareItems(u: Usage, dim: Dim, win: Win, m: Metric, w: Words, top = 6) {
  const rows = (u.dimensions[dim] || [])
    .map((r) => ({ r, v: metricOf(r.windows[win], m) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v);
  const out = rows.slice(0, top).map(({ r, v }) => {
    const l = rowLabel(r, w);
    return { id: r.id, name: l.name, sub: l.sub, value: v, other: false };
  });
  const rest = rows.slice(top);
  if (rest.length) out.push({ id: "__other", name: `${w.other} (${rest.length})`, sub: "", value: rest.reduce((a, b) => a + b.v, 0), other: true });
  return out;
}

// ---- insights --------------------------------------------------------------

export interface Insight {
  id: string;
  label: string;
  value: string;
  sub: string;
  tone?: "up" | "down";
}

export function insights(u: Usage, m: Metric, f: Fmt, w: Words): Insight[] {
  const F = (v: number) => fmtMetric(v, m, f);
  const out: Insight[] = [];
  const topOf = (dim: Dim, win: Win) =>
    [...(u.dimensions[dim] || [])].filter((r) => metricOf(r.windows[win], m) > 0).sort((a, b) => metricOf(b.windows[win], m) - metricOf(a.windows[win], m))[0];

  const todayTotal = metricOf(u.totals.today, m);
  const tk = topOf("key", "today");
  out.push(
    tk
      ? { id: "topKey", label: w.topKeyToday, value: rowLabel(tk, w).name, sub: `${F(metricOf(tk.windows.today, m))} · ${pct(metricOf(tk.windows.today, m) / (todayTotal || 1), 0)}` }
      : { id: "topKey", label: w.topKeyToday, value: w.noData, sub: "" },
  );
  const tm = topOf("model", "today");
  out.push(tm ? { id: "topModel", label: w.topModelToday, value: tm.label, sub: `${tm.sub} · ${F(metricOf(tm.windows.today, m))}` } : { id: "topModel", label: w.topModelToday, value: w.noData, sub: "" });

  let best: { id: string; cur: number; before: number; score: number } | null = null;
  for (const [id, s] of Object.entries(u.daily.key || {})) {
    const v = seriesOf(s, m);
    const n = v.length;
    const cur = sum(v, n - 7, n);
    const before = sum(v, n - 14, n - 7);
    if (!cur) continue;
    const score = before ? (cur - before) / before : Number.MAX_SAFE_INTEGER - 1 / cur;
    if (!best || score > best.score) best = { id, cur, before, score };
  }
  if (best) {
    const d = delta(best.cur, best.before);
    out.push({ id: "growth", label: w.fastest, value: labelOf(u, "key", best.id, w), sub: `${w.fastestSub} · ${deltaText(d, w)}`, tone: d?.kind === "up" ? "up" : d?.kind === "down" ? "down" : undefined });
  }

  const mo: Totals = u.totals.month;
  const hit = cacheHitRate(mo);
  out.push({ id: "cache", label: `${w.cacheHitRate} · ${w.month}`, value: pct(hit), sub: `${w.cacheRead} ${compact(mo.cacheRead, f)} · ${w.cacheWrite} ${compact(mo.cacheWrite, f)}` });

  const wk = u.totals.week;
  out.push({ id: "errors", label: `${w.errorRate} · ${w.week}`, value: wk.calls ? pct(wk.errors / wk.calls) : "—", sub: `${w.errors(wk.errors)} / ${w.calls(wk.calls)}`, tone: wk.calls && wk.errors / wk.calls > 0.05 ? "down" : undefined });
  out.push({
    id: "perCall",
    label: `${w.perCall} · ${w.week}`,
    value: wk.calls ? `${compact(metricOf(wk, m === "io" ? "io" : "total") / wk.calls, f)} Token` : "—",
    sub: wk.calls ? money(wk.cost / wk.calls, f) : "",
  });

  const byHour = new Array<number>(24).fill(0);
  seriesOf(u.heat, m).forEach((v, i) => (byHour[i % 24] += v));
  const peak = byHour.indexOf(Math.max(...byHour));
  const peakTotal = sum(byHour);
  const hh = String(peak).padStart(2, "0");
  out.push({ id: "peak", label: `${w.peak} · ${w.heatSub}`, value: peakTotal ? `${hh}:00–${hh}:59` : "—", sub: peakTotal ? `${pct(byHour[peak] / peakTotal, 0)} · ${F(byHour[peak])}` : "" });

  const days = Math.max(1, Math.round((Date.parse(u.starts.today) - Date.parse(u.starts.month)) / DAY) + 1);
  out.push({ id: "avg", label: `${w.dailyAvg} · ${w.month}`, value: F(metricOf(mo, m) / days), sub: w.daysSoFar(days) });
  return out;
}
