// Turns flat calls (source.ts) into what the page shows, counted in the
// reader's time zone:
//
// - three windows side by side — today, the last 7 days and this calendar
//   month, each from a midnight as Magpie's own Usage page counts them —
//   and the same span before each (today so far against yesterday up to the
//   same time, the 7 days before, last month up to the same day and hour);
// - those windows grouped by the gateway key that made the calls, by model,
//   by the upstream account or API key that served them, and by agent, each
//   with a second level below it;
// - series for the charts, with every token part kept apart (input, output,
//   cache read, cache write) so the page can show the total and its mix: by
//   the hour over the last 7 days, by the day from the start of last month
//   (or 30 days back) to today, overall and per dimension; and a weekday ×
//   hour grid of the last 30 days.
//
// Accounting follows Magpie's: a try handed on to another account is no call
// of its own (its tokens still count), and an error is a call the agent got
// an error for.

import type { Dim, RecentCall, Row, Series, Totals, Usage, Win, Windows } from "./shared/types";
import { DIMS, WINDOWS } from "./shared/types";
import { addDays, dayKey, keyOfYmd, startOf, wall, ymdOf } from "./shared/zone";
import type { Call } from "./source";

export const NO_KEY = "none";
const HOUR = 3_600_000;
const RECENT = 80;

const CHILD: Record<Dim, Dim> = { key: "model", model: "key", upstream: "model", agent: "model" };

export interface Periods {
  today: number;
  week: number;
  month: number;
  nextMonth: number;
  prevMonth: number;
  days30: number;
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
  const days30 = startOf(addDays(t, -29), zone);
  const month = startOf({ y: t.y, m: t.m, d: 1 }, zone);
  const nm = t.m === 12 ? { y: t.y + 1, m: 1 } : { y: t.y, m: t.m + 1 };
  const pm = t.m === 1 ? { y: t.y - 1, m: 12 } : { y: t.y, m: t.m - 1 };
  const nextMonth = startOf({ ...nm, d: 1 }, zone);
  const prevMonth = startOf({ ...pm, d: 1 }, zone);
  // The span before each window, as far into it as the window is now:
  // [start, end), never past the window's own start.
  const prev: Record<Win, [number, number]> = {
    today: [yesterday, Math.min(today, yesterday + (now - today))],
    week: [prevWeek, Math.min(week, prevWeek + (now - week))],
    month: [prevMonth, Math.min(month, prevMonth + (now - month))],
  };
  const earliest = Math.min(prevMonth, prevWeek, days30);
  return { today, week, month, nextMonth, prevMonth, days30, tomorrow, prev, earliest, todayYmd: t };
}

export function earliestStart(now: number, zone: string): number {
  return periods(now, zone).earliest;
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

function blankWindows(): Windows {
  return { today: blank(), week: blank(), month: blank() };
}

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
  children: Map<string, Group>;
}

function group(map: Map<string, Group>, part: ReturnType<typeof keyOf>, at: number): Group {
  let g = map.get(part.id);
  if (!g) {
    g = { ...part, last: at, windows: blankWindows(), children: new Map() };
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
    ...(withChildren ? { children: finish(g.children, false) } : {}),
  }));
  rows.sort(
    (a, b) =>
      tot(b.windows.month) - tot(a.windows.month) ||
      tot(b.windows.week) - tot(a.windows.week) ||
      tot(b.windows.today) - tot(a.windows.today) ||
      a.label.localeCompare(b.label),
  );
  return rows;
}

export interface AggregateOptions {
  now?: number;
  timeZone: string;
}

export function aggregate(calls: Call[], options: AggregateOptions): Omit<Usage, "source" | "display" | "version"> {
  const zone = options.timeZone;
  const now = options.now ?? Date.now();
  const p = periods(now, zone);
  const totals = blankWindows();
  const prev = blankWindows();
  const maps = Object.fromEntries(DIMS.map((d) => [d, new Map<string, Group>()])) as Record<Dim, Map<string, Group>>;

  // by the day, from the earliest span to today, in the reader's calendar
  const days: string[] = [];
  const startYmd = ymdOf(p.earliest, zone);
  for (let i = 0; ; i += 1) {
    const k = keyOfYmd(addDays(startYmd, i));
    days.push(k);
    if (k === keyOfYmd(p.todayYmd) || i > 400) break;
  }
  const dayIndex = new Map(days.map((k, i) => [k, i]));
  const nd = days.length;
  const daily = blankSeries(nd);
  const dailyBy = Object.fromEntries(DIMS.map((d) => [d, new Map<string, Series>()])) as Record<Dim, Map<string, Series>>;

  // by the hour, from the 7-day window's first midnight to the end of today
  const nh = Math.round((p.tomorrow - p.week) / HOUR);
  const hourly = blankSeries(nh);
  const hourlyBy = Object.fromEntries(DIMS.map((d) => [d, new Map<string, Series>()])) as Record<Dim, Map<string, Series>>;

  // weekday (0 = Sunday) × hour, the last 30 days
  const heat = blankSeries(7 * 24);
  const recent: Call[] = [];
  let counted = 0;

  for (const c of calls) {
    const t = c.t.getTime();
    if (!(t >= p.earliest) || t > now) continue;
    const inWin: Record<Win, boolean> = { today: t >= p.today, week: t >= p.week, month: t >= p.month };
    for (const w of WINDOWS) {
      if (inWin[w]) add(totals[w], c);
      const [a, b] = p.prev[w];
      if (t >= a && t < b) add(prev[w], c);
    }
    const parts = Object.fromEntries(DIMS.map((d) => [d, keyOf(c, d)])) as Record<Dim, ReturnType<typeof keyOf>>;

    if (inWin.week || inWin.month) {
      counted += 1;
      recent.push(c);
      for (const dim of DIMS) {
        const g = group(maps[dim], parts[dim], t);
        const child = group(g.children, parts[CHILD[dim]], t);
        for (const w of WINDOWS) {
          if (!inWin[w]) continue;
          add(g.windows[w], c);
          add(child.windows[w], c);
        }
      }
    }

    const di = dayIndex.get(dayKey(t, zone));
    if (di != null) {
      addAt(daily, di, c);
      for (const dim of DIMS) addAt(seriesIn(dailyBy[dim], parts[dim].id, nd), di, c);
    }
    const hi = Math.floor((t - p.week) / HOUR);
    if (hi >= 0 && hi < nh) {
      addAt(hourly, hi, c);
      for (const dim of DIMS) addAt(seriesIn(hourlyBy[dim], parts[dim].id, nh), hi, c);
    }
    if (t >= p.days30) {
      const w = wall(t, zone);
      addAt(heat, w.wd * 24 + w.h, c);
    }
  }

  recent.sort((a, b) => b.t.getTime() - a.t.getTime());
  recent.length = Math.min(recent.length, RECENT);

  const iso = (t: number) => new Date(t).toISOString();
  const tidyMap = (m: Map<string, Series>) => Object.fromEntries([...m].map(([k, s]) => [k, tidy(s)]));
  const dimensions = Object.fromEntries(DIMS.map((d) => [d, finish(maps[d], true)])) as Record<Dim, Row[]>;
  const monthDays = Math.round((p.nextMonth - p.month) / 86_400_000);

  return {
    generatedAt: new Date().toISOString(),
    now: iso(now),
    timeZone: zone,
    starts: { today: iso(p.today), week: iso(p.week), month: iso(p.month) },
    startDays: {
      today: dayKey(p.today, zone),
      week: dayKey(p.week, zone),
      month: dayKey(p.month, zone),
      prevMonth: dayKey(p.prevMonth, zone),
      days30: dayKey(p.days30, zone),
    },
    monthEnd: iso(p.nextMonth),
    monthDays,
    prevRanges: {
      today: [iso(p.prev.today[0]), iso(p.prev.today[1])],
      week: [iso(p.prev.week[0]), iso(p.prev.week[1])],
      month: [iso(p.prev.month[0]), iso(p.prev.month[1])],
    },
    calls: counted,
    totals,
    prev,
    dimensions,
    daily: { days, total: tidy(daily), ...(Object.fromEntries(DIMS.map((d) => [d, tidyMap(dailyBy[d])])) as Record<Dim, Record<string, Series>>) },
    hourly: {
      start: iso(p.week),
      hours: nh,
      todayIndex: Math.round((p.today - p.week) / HOUR),
      total: tidy(hourly),
      ...(Object.fromEntries(DIMS.map((d) => [d, tidyMap(hourlyBy[d])])) as Record<Dim, Record<string, Series>>),
    },
    heat: { from: iso(p.days30), ...tidy(heat) },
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
  };
}
