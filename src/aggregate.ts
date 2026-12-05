// Turns flat calls (source.ts) into what the page shows, counted in the
// reader's time zone:
//
// - three fixed windows for the cards — today, the last 7 days and this
//   calendar month, each from a midnight as Magpie's own Usage page counts
//   them — and the same span before each;
// - the range the reader picked (range.ts), which the trend, the token mix,
//   the share, the heatmap, the insights and the recent calls follow, with
//   the span before it;
// - every window and the range grouped by gateway key, model, upstream
//   account and agent, each with a second level below it, so the table can
//   show today, 7 days, this month and the picked range side by side.
//
// Accounting follows Magpie's: a try handed on to another account is no call
// of its own (its tokens still count), and an error is a call the agent got
// an error for.

import { cutRange, resolveRange } from "./range";
import type { Dim, RangeSpec, RecentCall, Row, Series, Totals, Usage, Win, WinKey, Windows } from "./shared/types";
import { DIMS, WINDOWS } from "./shared/types";
import { addDays, dayKey, keyOfYmd, startOf, wall, ymdOf } from "./shared/zone";
import type { Call } from "./source";

export const NO_KEY = "none";
const HOUR = 3_600_000;
const RECENT = 120;
const KEYS: WinKey[] = [...WINDOWS, "range"];

const CHILD: Record<Dim, Dim> = { key: "model", model: "key", upstream: "model", agent: "model" };

export interface Periods {
  today: number;
  week: number;
  month: number;
  nextMonth: number;
  prevMonth: number;
  tomorrow: number;
  prev: Record<Win, [number, number]>;
  earliest: number;
  todayYmd: { y: number; m: number; d: number };
}

export function periods(now: number, zone: string): Periods {
  const t = ymdOf(now, zone);
  const today = startOf(t, zone);
  const tomorrow = startOf(addDays(t, 1), zone);
  const week = startOf(addDays(t, -6), zone);
  const yesterday = startOf(addDays(t, -1), zone);
  const prevWeek = startOf(addDays(t, -13), zone);
  const month = startOf({ y: t.y, m: t.m, d: 1 }, zone);
  const nm = t.m === 12 ? { y: t.y + 1, m: 1 } : { y: t.y, m: t.m + 1 };
  const pm = t.m === 1 ? { y: t.y - 1, m: 12 } : { y: t.y, m: t.m - 1 };
  const nextMonth = startOf({ ...nm, d: 1 }, zone);
  const prevMonth = startOf({ ...pm, d: 1 }, zone);
  const prev: Record<Win, [number, number]> = {
    today: [yesterday, Math.min(today, yesterday + (now - today))],
    week: [prevWeek, Math.min(week, prevWeek + (now - week))],
    month: [prevMonth, Math.min(month, prevMonth + (now - month))],
  };
  return { today, week, month, nextMonth, prevMonth, tomorrow, prev, earliest: Math.min(prevMonth, prevWeek), todayYmd: t };
}

// The earliest call the cards need; a range may need earlier ones.
export function earliestStart(now: number, zone: string, spec?: RangeSpec, first?: string): number {
  const p = periods(now, zone);
  if (!spec) return p.earliest;
  const r = resolveRange(spec, now, zone, first);
  return Math.min(p.earliest, r.prev ? r.prev.from : r.from);
}

export function blank(): Totals {
  return { calls: 0, errors: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, cost: 0, unpriced: 0 };
}

function add(t: Totals, c: Call): void {
  if (!c.handedOn) {
    t.calls += 1;
    if (c.failed) t.errors += 1;
  }
  t.input += c.input;
  t.output += c.output;
  t.cacheRead += c.cacheRead;
  t.cacheWrite += c.cacheWrite;
  t.reasoning += c.reasoning;
  if (c.cost == null) {
    if (c.input + c.output + c.cacheRead + c.cacheWrite > 0) t.unpriced += 1;
  } else {
    t.cost += c.cost;
  }
}

const blankWindows = (): Windows => ({ today: blank(), week: blank(), month: blank(), range: blank() });

function blankSeries(n: number): Series {
  const z = () => new Array<number>(n).fill(0);
  return { calls: z(), errors: z(), input: z(), output: z(), cacheRead: z(), cacheWrite: z(), cost: z() };
}

function addAt(s: Series, i: number, c: Call): void {
  s.input[i] += c.input;
  s.output[i] += c.output;
  s.cacheRead[i] += c.cacheRead;
  s.cacheWrite[i] += c.cacheWrite;
  if (c.cost != null) s.cost[i] += c.cost;
  if (!c.handedOn) {
    s.calls[i] += 1;
    if (c.failed) s.errors[i] += 1;
  }
}

function tidy(s: Series): Series {
  s.cost = s.cost.map((v) => Math.round(v * 1e6) / 1e6);
  return s;
}

function seriesIn(map: Map<string, Series>, id: string, n: number): Series {
  let s = map.get(id);
  if (!s) {
    s = blankSeries(n);
    map.set(id, s);
  }
  return s;
}

// The part of a call each dimension groups it by: an id, and what to call it.
export function keyOf(c: Call, dim: Dim): { id: string; label: string; sub: string; kind: Row["kind"] } {
  switch (dim) {
    case "key":
      if (!c.callerKeyId) return { id: NO_KEY, label: "", sub: "", kind: "none" };
      return { id: c.callerKeyId, label: c.callerKeyName || c.callerKeyId, sub: "", kind: "key" };
    case "model": {
      const id = c.provider ? `${c.provider}/${c.model || "?"}` : c.model || "?";
      return { id, label: c.model || "?", sub: c.provider, kind: "model" };
    }
    case "upstream": {
      const who = c.account || c.providerKeyName || c.providerKeyId;
      return {
        id: `${c.provider}\u001f${who || ""}`,
        label: who || c.provider || "?",
        sub: c.provider,
        kind: c.account ? "account" : who ? "api-key" : "provider",
      };
    }
    case "agent":
      return { id: c.agent || "?", label: c.agent || "?", sub: "", kind: "agent" };
  }
}

interface Group {
  id: string;
  label: string;
  sub: string;
  kind: Row["kind"];
  last: number;
  windows: Windows;
  prev: Totals;
  children: Map<string, Group>;
}

function group(map: Map<string, Group>, part: ReturnType<typeof keyOf>, at: number): Group {
  let g = map.get(part.id);
  if (!g) {
    g = { ...part, last: at, windows: blankWindows(), prev: blank(), children: new Map() };
    map.set(part.id, g);
  } else if (at > g.last) {
    // a renamed key is called what its newest call called it
    g.last = at;
    if (part.label) g.label = part.label;
  }
  return g;
}

const tot = (t: Totals) => t.input + t.output + t.cacheRead + t.cacheWrite;

function finish(map: Map<string, Group>, withChildren: boolean): Row[] {
  const rows: Row[] = [...map.values()].map((g) => ({
    id: g.id,
    label: g.label,
    sub: g.sub,
    kind: g.kind,
    last: new Date(g.last).toISOString(),
    windows: g.windows,
    prev: g.prev,
    ...(withChildren ? { children: finish(g.children, false) } : {}),
  }));
  rows.sort(
    (a, b) =>
      tot(b.windows.range) - tot(a.windows.range) ||
      tot(b.windows.month) - tot(a.windows.month) ||
      tot(b.windows.week) - tot(a.windows.week) ||
      a.label.localeCompare(b.label),
  );
  return rows;
}

export interface AggregateOptions {
  now?: number;
  timeZone: string;
  range?: RangeSpec;
  firstDay?: string; // the ledger's first day, for "all"
}

export function aggregate(calls: Call[], options: AggregateOptions): Omit<Usage, "source" | "display" | "version"> {
  const zone = options.timeZone;
  const now = options.now ?? Date.now();
  const p = periods(now, zone);
  const firstDay = options.firstDay ?? (calls.length ? dayKey(Math.min(...calls.map((c) => c.t.getTime())), zone) : undefined);
  const r = resolveRange(options.range ?? { preset: "30d" }, now, zone, firstDay);
  const cut = cutRange(r, zone);
  const nb = cut.buckets.length;

  const totals = blankWindows();
  const prev = blankWindows();
  const maps = Object.fromEntries(DIMS.map((d) => [d, new Map<string, Group>()])) as Record<Dim, Map<string, Group>>;

  // the cards' sparklines: today by the hour, the 7 days by the hour, the
  // month by the day
  const nh = Math.round((p.tomorrow - p.week) / HOUR);
  const hourly = blankSeries(nh);
  const cardDays: string[] = [];
  const monthYmd = ymdOf(p.month, zone);
  for (let i = 0; i < 31; i += 1) {
    const k = keyOfYmd(addDays(monthYmd, i));
    if (k > keyOfYmd(p.todayYmd)) break;
    cardDays.push(k);
  }
  const cardDayIdx = new Map(cardDays.map((k, i) => [k, i]));
  const daily = blankSeries(cardDays.length);

  // the picked range's series, overall and per dimension, and the span before
  const total = blankSeries(nb);
  const prevTotal = r.prev ? blankSeries(nb) : null;
  const by = Object.fromEntries(DIMS.map((d) => [d, new Map<string, Series>()])) as Record<Dim, Map<string, Series>>;
  const heat = blankSeries(7 * 24);
  const recent: Call[] = [];
  let counted = 0;

  // a call before the range lands on the point it is as far into the span
  // before as that point is into the range
  const prevIndex = (t: number) => (r.prev ? cut.index(t - r.prev.from + r.from) : -1);

  for (const c of calls) {
    const t = c.t.getTime();
    if (t > now) continue;
    const inWin: Record<WinKey, boolean> = { today: t >= p.today, week: t >= p.week, month: t >= p.month, range: t >= r.from && t < r.until };
    const inPrev = r.prev != null && t >= r.prev.from && t < r.prev.until;
    if (!inWin.week && !inWin.month && !inWin.range && !inPrev && t < p.earliest) continue;

    for (const w of WINDOWS) {
      const [a, b] = p.prev[w];
      if (t >= a && t < b) add(prev[w], c);
    }
    if (inPrev) add(prev.range, c);
    for (const w of KEYS) if (inWin[w]) add(totals[w], c);

    const parts = Object.fromEntries(DIMS.map((d) => [d, keyOf(c, d)])) as Record<Dim, ReturnType<typeof keyOf>>;
    if (inWin.week || inWin.month || inWin.range || inPrev) {
      for (const dim of DIMS) {
        const g = group(maps[dim], parts[dim], t);
        const child = group(g.children, parts[CHILD[dim]], t);
        for (const w of KEYS) {
          if (!inWin[w]) continue;
          add(g.windows[w], c);
          add(child.windows[w], c);
        }
        if (inPrev) {
          add(g.prev, c);
          add(child.prev, c);
        }
      }
    }

    const hi = Math.floor((t - p.week) / HOUR);
    if (hi >= 0 && hi < nh) addAt(hourly, hi, c);
    const di = cardDayIdx.get(dayKey(t, zone));
    if (di != null && t >= p.month) addAt(daily, di, c);

    if (inWin.range) {
      counted += 1;
      const i = cut.index(t);
      if (i >= 0) {
        addAt(total, i, c);
        for (const dim of DIMS) addAt(seriesIn(by[dim], parts[dim].id, nb), i, c);
      }
      const w = wall(t, zone);
      addAt(heat, w.wd * 24 + w.h, c);
      recent.push(c);
    } else if (inPrev && prevTotal) {
      const i = prevIndex(t);
      if (i >= 0) addAt(prevTotal, i, c);
    }
  }

  recent.sort((a, b) => b.t.getTime() - a.t.getTime());
  recent.length = Math.min(recent.length, RECENT);

  const iso = (t: number) => new Date(t).toISOString();
  const tidyMap = (m: Map<string, Series>) => Object.fromEntries([...m].map(([k, s]) => [k, tidy(s)]));
  const dimensions = Object.fromEntries(DIMS.map((d) => [d, finish(maps[d], true)])) as Record<Dim, Row[]>;
  // where now falls among the range's points
  let nowIndex = nb;
  if (now < r.end) {
    const i = cut.index(now);
    nowIndex = i >= 0 ? i : nb;
  }

  return {
    generatedAt: new Date().toISOString(),
    now: iso(now),
    timeZone: zone,
    starts: { today: iso(p.today), week: iso(p.week), month: iso(p.month) },
    startDays: { today: dayKey(p.today, zone), week: dayKey(p.week, zone), month: dayKey(p.month, zone) },
    monthEnd: iso(p.nextMonth),
    monthDays: Math.round((p.nextMonth - p.month) / 86_400_000),
    calls: counted,
    totals,
    prev,
    dimensions,
    cards: {
      hourly: { start: iso(p.week), hours: nh, todayIndex: Math.round((p.today - p.week) / HOUR), total: tidy(hourly) },
      daily: { days: cardDays, total: tidy(daily) },
    },
    range: {
      preset: r.preset,
      fromDay: keyOfYmd(r.fromYmd),
      toDay: keyOfYmd(r.toYmd),
      days: r.days,
      from: iso(r.from),
      end: iso(r.end),
      until: iso(r.until),
      prev: r.prev ? { fromDay: keyOfYmd(r.prev.fromYmd), toDay: keyOfYmd(r.prev.toYmd), from: iso(r.prev.from), until: iso(r.prev.until) } : null,
      granularity: cut.granularity,
      step: cut.step,
      buckets: cut.buckets,
      nowIndex,
      total: tidy(total),
      prevTotal: prevTotal ? tidy(prevTotal) : null,
      by: Object.fromEntries(DIMS.map((d) => [d, tidyMap(by[d])])) as Record<Dim, Record<string, Series>>,
      heat: tidy(heat),
      recent: recent.map(
        (c): RecentCall => ({
          t: c.t.toISOString(),
          key: keyOf(c, "key").id,
          keyName: keyOf(c, "key").label,
          model: keyOf(c, "model").id,
          upstreamName: keyOf(c, "upstream").label,
          agent: c.agent,
          input: c.input,
          output: c.output,
          cacheRead: c.cacheRead,
          cacheWrite: c.cacheWrite,
          cost: c.cost,
          failed: c.failed,
          handedOn: c.handedOn,
        }),
      ),
    },
    firstDay,
  };
}
