// Turns flat calls (source.mjs) into what the page shows:
//
// - three windows side by side — today, the last 7 days and this calendar
//   month, each counted from a local midnight as Magpie's own Usage page
//   counts them — and the same span of the period before each, for a
//   like-for-like comparison (today so far against yesterday up to the same
//   time, and so on);
// - those windows grouped by the gateway key that made the calls, by model,
//   by the upstream account or API key that served them, and by agent, each
//   with a second level below it;
// - series for the charts: by the hour over the last 7 days, by the day from
//   the start of last month (or 30 days back) to today, overall and per key,
//   model, upstream and agent; and a weekday × hour grid of the last 30 days.
//
// Accounting follows Magpie's: a try handed on to another account is no call
// of its own (its tokens still count), an error is a call the agent got an
// error for, and "tokens" are input + output, cache reads and writes beside.

export const WINDOWS = ["today", "week", "month"];
export const NO_KEY = "none";
export const METRICS = ["tokens", "calls", "cost", "cacheRead", "errors"];

const HOUR = 3_600_000;
const DAY = 86_400_000;

const DIMENSIONS = {
  key: { child: "model" },
  model: { child: "key" },
  upstream: { child: "model" },
  agent: { child: "model" },
};
const HOURLY_DIMS = Object.keys(DIMENSIONS);
const RECENT = 60;

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export function dayKey(d) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

// Every span the page needs, in this computer's time zone.
export function periods(now = new Date()) {
  const today = startOfDay(now);
  const week = addDays(today, -6);
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const yesterday = addDays(today, -1);
  const prevWeek = addDays(week, -7);
  const days30 = addDays(today, -29);
  const sinceToday = now.getTime() - today.getTime();
  const sinceMonth = now.getTime() - month.getTime();
  // The period before each window, as far into it as the window is now:
  // [start, end), the end never past the window's own start.
  const prev = {
    today: [yesterday, new Date(Math.min(today.getTime(), yesterday.getTime() + sinceToday))],
    week: [prevWeek, new Date(Math.min(week.getTime(), now.getTime() - 7 * DAY))],
    month: [prevMonth, new Date(Math.min(month.getTime(), prevMonth.getTime() + sinceMonth))],
  };
  const earliest = new Date(Math.min(prevMonth.getTime(), prevWeek.getTime(), days30.getTime()));
  return { today, week, month, nextMonth, prevMonth, yesterday, days30, prev, earliest };
}

export function windowStarts(now = new Date()) {
  const p = periods(now);
  return { today: p.today, week: p.week, month: p.month };
}

// The earliest call anything on the page needs.
export function earliestStart(now = new Date()) {
  return periods(now).earliest;
}

export function blank() {
  return {
    calls: 0,
    errors: 0,
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    reasoning: 0,
    tokens: 0,
    cost: 0,
    unpriced: 0,
  };
}

function add(t, c) {
  if (!c.handedOn) {
    t.calls += 1;
    if (c.failed) t.errors += 1;
  }
  t.input += c.input;
  t.output += c.output;
  t.cacheRead += c.cacheRead;
  t.cacheWrite += c.cacheWrite;
  t.reasoning += c.reasoning;
  t.tokens += c.input + c.output;
  if (c.cost == null) {
    if (c.input + c.output + c.cacheRead + c.cacheWrite > 0) t.unpriced += 1;
  } else {
    t.cost += c.cost;
  }
}

function blankWindows() {
  const out = {};
  for (const w of WINDOWS) out[w] = blank();
  return out;
}

// ---- series: one array per metric -----------------------------------------

function blankSeries(n) {
  const s = {};
  for (const m of METRICS) s[m] = new Array(n).fill(0);
  return s;
}

function addAt(s, i, c) {
  s.tokens[i] += c.input + c.output;
  s.cacheRead[i] += c.cacheRead;
  if (c.cost != null) s.cost[i] += c.cost;
  if (!c.handedOn) {
    s.calls[i] += 1;
    if (c.failed) s.errors[i] += 1;
  }
}

function seriesOf(map, id, n) {
  let s = map.get(id);
  if (!s) {
    s = blankSeries(n);
    map.set(id, s);
  }
  return s;
}

function tidy(s) {
  s.cost = s.cost.map((v) => Math.round(v * 1e6) / 1e6);
  return s;
}

function tidyMap(map) {
  const out = {};
  for (const [id, s] of map) out[id] = tidy(s);
  return out;
}

// ---- grouping ---------------------------------------------------------------

// The part of a call each dimension groups it by: an id, and what to call it.
export function keyOf(c, dim) {
  switch (dim) {
    case "key": {
      if (!c.callerKeyId) return { id: NO_KEY, label: "", kind: "none" };
      return { id: c.callerKeyId, label: c.callerKeyName || c.callerKeyId, kind: "key" };
    }
    case "model": {
      const id = c.provider ? `${c.provider}/${c.model || "?"}` : c.model || "?";
      return { id, label: c.model || "?", sub: c.provider, kind: "model" };
    }
    case "upstream": {
      const who = c.account || c.providerKeyName || c.providerKeyId;
      const kind = c.account ? "account" : who ? "api-key" : "provider";
      return {
        id: `${c.provider}\u001f${who || ""}`,
        label: who || c.provider || "?",
        sub: c.provider,
        kind,
      };
    }
    case "agent":
      return { id: c.agent || "?", label: c.agent || "?", kind: "agent" };
    default:
      throw new Error(`no dimension ${dim}`);
  }
}

function group(map, part, at) {
  let g = map.get(part.id);
  if (!g) {
    g = { id: part.id, label: part.label, sub: part.sub || "", kind: part.kind, last: at, windows: blankWindows(), children: new Map() };
    map.set(part.id, g);
  } else if (at > g.last) {
    // A renamed key is called what its newest call called it.
    g.last = at;
    if (part.label) g.label = part.label;
  }
  return g;
}

function finish(map, withChildren) {
  const rows = [...map.values()].map((g) => {
    const row = {
      id: g.id,
      label: g.label,
      sub: g.sub,
      kind: g.kind,
      last: g.last.toISOString(),
      windows: g.windows,
    };
    if (withChildren) row.children = finish(g.children, false);
    return row;
  });
  rows.sort(
    (a, b) =>
      b.windows.month.tokens - a.windows.month.tokens ||
      b.windows.week.tokens - a.windows.week.tokens ||
      b.windows.today.tokens - a.windows.today.tokens ||
      String(a.label).localeCompare(String(b.label)),
  );
  return rows;
}

export function aggregate(calls, options = {}) {
  const now = options.now || new Date();
  const p = periods(now);
  const totals = blankWindows();
  const prev = blankWindows();
  const maps = {};
  for (const dim of Object.keys(DIMENSIONS)) maps[dim] = new Map();

  // by the day, from the earliest span to today
  const days = [];
  for (let d = p.earliest; d <= p.today; d = addDays(d, 1)) days.push(dayKey(d));
  const dayIndex = new Map(days.map((k, i) => [k, i]));
  const nd = days.length;
  const daily = blankSeries(nd);
  const dailyBy = {};
  for (const dim of Object.keys(DIMENSIONS)) dailyBy[dim] = new Map();

  // by the hour, from the 7-day window's first midnight to the end of today
  const hourStart = p.week.getTime();
  const nh = Math.round((addDays(p.today, 1).getTime() - hourStart) / HOUR);
  const hourly = blankSeries(nh);
  const hourlyBy = {};
  for (const dim of HOURLY_DIMS) hourlyBy[dim] = new Map();

  // weekday (0 = Sunday) × hour of the last 30 days
  const heat = blankSeries(7 * 24);

  let first = null;
  let last = null;
  let counted = 0;
  const recent = [];
  for (const c of calls) {
    if (!(c.t instanceof Date) || c.t < p.earliest || c.t > now) continue;
    const t = c.t;
    const inWin = { today: t >= p.today, week: t >= p.week, month: t >= p.month };
    for (const w of WINDOWS) {
      if (inWin[w]) add(totals[w], c);
      const [a, b] = p.prev[w];
      if (t >= a && t < b) add(prev[w], c);
    }

    const parts = {};
    for (const dim of Object.keys(DIMENSIONS)) parts[dim] = keyOf(c, dim);

    if (inWin.week || inWin.month) {
      counted += 1;
      if (!first || t < first) first = t;
      if (!last || t > last) last = t;
      for (const [dim, spec] of Object.entries(DIMENSIONS)) {
        const g = group(maps[dim], parts[dim], t);
        const child = group(g.children, parts[spec.child], t);
        for (const w of WINDOWS) {
          if (!inWin[w]) continue;
          add(g.windows[w], c);
          add(child.windows[w], c);
        }
      }
    }

    const di = dayIndex.get(dayKey(t));
    if (di != null) {
      addAt(daily, di, c);
      for (const dim of Object.keys(DIMENSIONS)) addAt(seriesOf(dailyBy[dim], parts[dim].id, nd), di, c);
    }

    const hi = Math.floor((t.getTime() - hourStart) / HOUR);
    if (hi >= 0 && hi < nh) {
      addAt(hourly, hi, c);
      for (const dim of HOURLY_DIMS) addAt(seriesOf(hourlyBy[dim], parts[dim].id, nh), hi, c);
    }

    if (t >= p.days30) addAt(heat, t.getDay() * 24 + t.getHours(), c);
    if (inWin.week || inWin.month) recent.push(c);
  }
  recent.sort((a, b) => b.t - a.t);
  recent.length = Math.min(recent.length, RECENT);

  const dimensions = {};
  for (const dim of Object.keys(DIMENSIONS)) dimensions[dim] = finish(maps[dim], true);

  const iso = (d) => d.toISOString();
  return {
    generatedAt: new Date().toISOString(),
    now: iso(now),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "",
    starts: { today: iso(p.today), week: iso(p.week), month: iso(p.month) },
    startDays: {
      today: dayKey(p.today),
      week: dayKey(p.week),
      month: dayKey(p.month),
      prevMonth: dayKey(p.prevMonth),
      days30: dayKey(p.days30),
    },
    monthEnd: iso(p.nextMonth),
    prevRanges: Object.fromEntries(WINDOWS.map((w) => [w, [iso(p.prev[w][0]), iso(p.prev[w][1])]])),
    calls: counted,
    first: first ? iso(first) : "",
    last: last ? iso(last) : "",
    totals,
    prev,
    dimensions,
    daily: {
      days,
      total: tidy(daily),
      ...Object.fromEntries(Object.keys(DIMENSIONS).map((dim) => [dim, tidyMap(dailyBy[dim])])),
    },
    hourly: {
      start: iso(p.week),
      hours: nh,
      todayIndex: Math.round((p.today.getTime() - hourStart) / HOUR),
      total: tidy(hourly),
      ...Object.fromEntries(HOURLY_DIMS.map((dim) => [dim, tidyMap(hourlyBy[dim])])),
    },
    heat: { from: iso(p.days30), ...tidy(heat) },
    recent: recent.map((c) => ({
      t: iso(c.t),
      key: keyOf(c, "key").id,
      keyName: keyOf(c, "key").label,
      model: keyOf(c, "model").id,
      upstream: keyOf(c, "upstream").id,
      upstreamName: keyOf(c, "upstream").label,
      agent: c.agent,
      input: c.input,
      output: c.output,
      cacheRead: c.cacheRead,
      cost: c.cost,
      failed: c.failed,
      handedOn: c.handedOn,
    })),
  };
}
