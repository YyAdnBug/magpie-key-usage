// magpie-key-usage — built file, see src/ in the repository

// src/server.ts
import { createHash, randomBytes } from "node:crypto";
import { existsSync as existsSync2, readFileSync as readFileSync2 } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir as homedir3 } from "node:os";
import { dirname, extname, join as join3, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

// src/shared/types.ts
var WINDOWS = ["today", "week", "month"];
var DIMS = ["key", "model", "upstream", "agent"];

// src/shared/zone.ts
var parts = /* @__PURE__ */ new Map();
function dtf(zone) {
  let f = parts.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short"
    });
    parts.set(zone, f);
  }
  return f;
}
function validZone(zone) {
  if (!zone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
var WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
function wall(t, zone) {
  const out = {};
  for (const p of dtf(zone).formatToParts(typeof t === "number" ? t : t.getTime())) out[p.type] = p.value;
  return {
    y: Number(out.year),
    m: Number(out.month),
    d: Number(out.day),
    h: Number(out.hour),
    min: Number(out.minute),
    s: Number(out.second),
    wd: WD[out.weekday] ?? 0
  };
}
function at(y, m, d, zone, h = 0) {
  const want = Date.UTC(y, m - 1, d, h);
  let t = want;
  for (let i = 0; i < 3; i += 1) {
    const w = wall(t, zone);
    const got = Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s);
    const diff = got - want;
    if (diff === 0) break;
    t -= diff;
  }
  return t;
}
function ymdOf(t, zone) {
  const w = wall(t, zone);
  return { y: w.y, m: w.m, d: w.d };
}
function dayKey(t, zone) {
  const w = wall(t, zone);
  return `${w.y}-${String(w.m).padStart(2, "0")}-${String(w.d).padStart(2, "0")}`;
}
function addDays(a, n) {
  const t = new Date(Date.UTC(a.y, a.m - 1, a.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
function keyOfYmd(a) {
  return `${a.y}-${String(a.m).padStart(2, "0")}-${String(a.d).padStart(2, "0")}`;
}
function startOf(a, zone) {
  return at(a.y, a.m, a.d, zone);
}

// src/aggregate.ts
var NO_KEY = "none";
var HOUR = 36e5;
var RECENT = 80;
var CHILD = { key: "model", model: "key", upstream: "model", agent: "model" };
function periods(now, zone) {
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
  const prev = {
    today: [yesterday, Math.min(today, yesterday + (now - today))],
    week: [prevWeek, Math.min(week, prevWeek + (now - week))],
    month: [prevMonth, Math.min(month, prevMonth + (now - month))]
  };
  const earliest = Math.min(prevMonth, prevWeek, days30);
  return { today, week, month, nextMonth, prevMonth, days30, tomorrow, prev, earliest, todayYmd: t };
}
function earliestStart(now, zone) {
  return periods(now, zone).earliest;
}
function blank() {
  return { calls: 0, errors: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, cost: 0, unpriced: 0 };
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
  if (c.cost == null) {
    if (c.input + c.output + c.cacheRead + c.cacheWrite > 0) t.unpriced += 1;
  } else {
    t.cost += c.cost;
  }
}
function blankWindows() {
  return { today: blank(), week: blank(), month: blank() };
}
function blankSeries(n) {
  const z = () => new Array(n).fill(0);
  return { calls: z(), errors: z(), input: z(), output: z(), cacheRead: z(), cacheWrite: z(), cost: z() };
}
function addAt(s, i, c) {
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
function tidy(s) {
  s.cost = s.cost.map((v) => Math.round(v * 1e6) / 1e6);
  return s;
}
function seriesIn(map, id, n) {
  let s = map.get(id);
  if (!s) {
    s = blankSeries(n);
    map.set(id, s);
  }
  return s;
}
function keyOf(c, dim) {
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
        id: `${c.provider}${who || ""}`,
        label: who || c.provider || "?",
        sub: c.provider,
        kind: c.account ? "account" : who ? "api-key" : "provider"
      };
    }
    case "agent":
      return { id: c.agent || "?", label: c.agent || "?", sub: "", kind: "agent" };
  }
}
function group(map, part, at2) {
  let g = map.get(part.id);
  if (!g) {
    g = { ...part, last: at2, windows: blankWindows(), children: /* @__PURE__ */ new Map() };
    map.set(part.id, g);
  } else if (at2 > g.last) {
    g.last = at2;
    if (part.label) g.label = part.label;
  }
  return g;
}
var tot = (t) => t.input + t.output + t.cacheRead + t.cacheWrite;
function finish(map, withChildren) {
  const rows = [...map.values()].map((g) => ({
    id: g.id,
    label: g.label,
    sub: g.sub,
    kind: g.kind,
    last: new Date(g.last).toISOString(),
    windows: g.windows,
    ...withChildren ? { children: finish(g.children, false) } : {}
  }));
  rows.sort(
    (a, b) => tot(b.windows.month) - tot(a.windows.month) || tot(b.windows.week) - tot(a.windows.week) || tot(b.windows.today) - tot(a.windows.today) || a.label.localeCompare(b.label)
  );
  return rows;
}
function aggregate(calls, options) {
  const zone = options.timeZone;
  const now = options.now ?? Date.now();
  const p = periods(now, zone);
  const totals = blankWindows();
  const prev = blankWindows();
  const maps = Object.fromEntries(DIMS.map((d) => [d, /* @__PURE__ */ new Map()]));
  const days = [];
  const startYmd = ymdOf(p.earliest, zone);
  for (let i = 0; ; i += 1) {
    const k = keyOfYmd(addDays(startYmd, i));
    days.push(k);
    if (k === keyOfYmd(p.todayYmd) || i > 400) break;
  }
  const dayIndex = new Map(days.map((k, i) => [k, i]));
  const nd = days.length;
  const daily = blankSeries(nd);
  const dailyBy = Object.fromEntries(DIMS.map((d) => [d, /* @__PURE__ */ new Map()]));
  const nh = Math.round((p.tomorrow - p.week) / HOUR);
  const hourly = blankSeries(nh);
  const hourlyBy = Object.fromEntries(DIMS.map((d) => [d, /* @__PURE__ */ new Map()]));
  const heat = blankSeries(7 * 24);
  const recent = [];
  let counted = 0;
  for (const c of calls) {
    const t = c.t.getTime();
    if (!(t >= p.earliest) || t > now) continue;
    const inWin = { today: t >= p.today, week: t >= p.week, month: t >= p.month };
    for (const w of WINDOWS) {
      if (inWin[w]) add(totals[w], c);
      const [a, b] = p.prev[w];
      if (t >= a && t < b) add(prev[w], c);
    }
    const parts2 = Object.fromEntries(DIMS.map((d) => [d, keyOf(c, d)]));
    if (inWin.week || inWin.month) {
      counted += 1;
      recent.push(c);
      for (const dim of DIMS) {
        const g = group(maps[dim], parts2[dim], t);
        const child = group(g.children, parts2[CHILD[dim]], t);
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
      for (const dim of DIMS) addAt(seriesIn(dailyBy[dim], parts2[dim].id, nd), di, c);
    }
    const hi = Math.floor((t - p.week) / HOUR);
    if (hi >= 0 && hi < nh) {
      addAt(hourly, hi, c);
      for (const dim of DIMS) addAt(seriesIn(hourlyBy[dim], parts2[dim].id, nh), hi, c);
    }
    if (t >= p.days30) {
      const w = wall(t, zone);
      addAt(heat, w.wd * 24 + w.h, c);
    }
  }
  recent.sort((a, b) => b.t.getTime() - a.t.getTime());
  recent.length = Math.min(recent.length, RECENT);
  const iso = (t) => new Date(t).toISOString();
  const tidyMap = (m) => Object.fromEntries([...m].map(([k, s]) => [k, tidy(s)]));
  const dimensions = Object.fromEntries(DIMS.map((d) => [d, finish(maps[d], true)]));
  const monthDays = Math.round((p.nextMonth - p.month) / 864e5);
  return {
    generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
    now: iso(now),
    timeZone: zone,
    starts: { today: iso(p.today), week: iso(p.week), month: iso(p.month) },
    startDays: {
      today: dayKey(p.today, zone),
      week: dayKey(p.week, zone),
      month: dayKey(p.month, zone),
      prevMonth: dayKey(p.prevMonth, zone),
      days30: dayKey(p.days30, zone)
    },
    monthEnd: iso(p.nextMonth),
    monthDays,
    prevRanges: {
      today: [iso(p.prev.today[0]), iso(p.prev.today[1])],
      week: [iso(p.prev.week[0]), iso(p.prev.week[1])],
      month: [iso(p.prev.month[0]), iso(p.prev.month[1])]
    },
    calls: counted,
    totals,
    prev,
    dimensions,
    daily: { days, total: tidy(daily), ...Object.fromEntries(DIMS.map((d) => [d, tidyMap(dailyBy[d])])) },
    hourly: {
      start: iso(p.week),
      hours: nh,
      todayIndex: Math.round((p.today - p.week) / HOUR),
      total: tidy(hourly),
      ...Object.fromEntries(DIMS.map((d) => [d, tidyMap(hourlyBy[d])]))
    },
    heat: { from: iso(p.days30), ...tidy(heat) },
    recent: recent.map(
      (c) => ({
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
        handedOn: c.handedOn
      })
    )
  };
}

// src/csv.ts
function parseCSV(text2) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const n = text2.length;
  for (let i = 0; i < n; ) {
    const c = text2[i];
    if (quoted) {
      if (c === '"') {
        if (text2[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      field += c;
      i += 1;
      continue;
    }
    if (c === '"' && field === "") {
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") {
      field += c;
    }
    i += 1;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
function parseCSVObjects(text2) {
  const rows = parseCSV(String(text2 || "").replace(/^\uFEFF/, ""));
  if (!rows.length) return [];
  const head = rows[0].map((h) => h.trim());
  const out = [];
  for (let r = 1; r < rows.length; r += 1) {
    const cells = rows[r];
    if (cells.length === 1 && cells[0] === "") continue;
    const obj = {};
    for (let c = 0; c < head.length; c += 1) obj[head[c]] = cells[c] ?? "";
    out.push(obj);
  }
  return out;
}
function csvCell(v) {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

// src/settings.ts
import { readFileSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { join as join2 } from "node:path";

// src/source.ts
import { execFile } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import { createInterface } from "node:readline";
var text = (v) => v == null ? "" : String(v).trim();
var int = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : 0;
};
var num = (v) => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
var bool = (v) => v === true || v === "true" || v === "1";
function call(f) {
  return {
    t: f.t,
    agent: text(f.agent),
    provider: text(f.provider),
    model: text(f.model),
    callerKeyId: text(f.callerKeyId),
    callerKeyName: text(f.callerKeyName),
    providerKeyId: text(f.providerKeyId),
    providerKeyName: text(f.providerKeyName),
    account: text(f.account),
    input: int(f.input),
    output: int(f.output),
    cacheRead: int(f.cacheRead),
    cacheWrite: int(f.cacheWrite),
    reasoning: int(f.reasoning),
    cost: f.cost == null ? null : Number(f.cost),
    failed: Boolean(f.failed),
    handedOn: Boolean(f.handedOn)
  };
}
function callFromCSV(row) {
  if (bool(row.rejected)) return null;
  const t = new Date(row.time);
  if (Number.isNaN(t.getTime())) return null;
  const status = int(row.status);
  return call({
    t,
    agent: row.agent,
    provider: row.provider,
    model: row.model || row.served_model || row.requested_model,
    callerKeyId: row.caller_key_id,
    callerKeyName: row.caller_key_name,
    providerKeyId: row.provider_key_id,
    providerKeyName: row.provider_key_name,
    account: row.provider_account,
    input: int(row.input_tokens),
    output: int(row.output_tokens),
    cacheRead: int(row.cache_read_tokens),
    cacheWrite: int(row.cache_write_tokens),
    reasoning: int(row.reasoning_tokens),
    cost: num(row.cost_usd),
    failed: bool(row.error) || status >= 400 && status !== 499,
    handedOn: bool(row.handed_on)
  });
}
function callFromRecord(rec) {
  if (!rec || typeof rec !== "object" || rec.rejected) return null;
  const t = new Date(String(rec.t));
  if (Number.isNaN(t.getTime())) return null;
  const status = int(rec.status);
  let account = text(rec.providerAccount);
  if (!account) {
    const host = text(rec.host);
    const at2 = host.lastIndexOf(" as ");
    if (at2 >= 0) account = host.slice(at2 + 4);
  }
  return call({
    t,
    agent: text(rec.agent),
    provider: text(rec.provider),
    model: text(rec.model),
    callerKeyId: text(rec.callerKeyId),
    callerKeyName: text(rec.callerKeyName),
    providerKeyId: text(rec.providerKeyId),
    providerKeyName: text(rec.providerKeyName),
    account,
    input: int(rec.in),
    output: int(rec.out),
    cacheRead: int(rec.cache_read),
    cacheWrite: int(rec.cache_write),
    reasoning: int(rec.reasoning),
    cost: typeof rec.cost === "number" ? rec.cost : null,
    failed: Boolean(rec.err) || status >= 400 && status !== 499,
    handedOn: Boolean(rec.handed_on)
  });
}
function magpieCandidates(options = {}) {
  const out = [];
  const push = (v) => {
    const p = text(v);
    if (p && !out.includes(p)) out.push(p);
  };
  push(options.magpie);
  push(process.env.MAGPIE_KEY_USAGE_BIN);
  push(process.env.MAGPIE_BIN);
  if (process.platform === "darwin") {
    push("/Applications/magpie.app/Contents/MacOS/magpie");
    push(join(homedir(), "Applications/magpie.app/Contents/MacOS/magpie"));
  }
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    push(join(process.env.LOCALAPPDATA, "Programs", "magpie", "magpie.exe"));
    push(join(process.env.LOCALAPPDATA, "magpie", "magpie.exe"));
  }
  for (const dir of String(process.env.PATH || "").split(delimiter)) {
    if (dir) push(join(dir, process.platform === "win32" ? "magpie.exe" : "magpie"));
  }
  push(join(homedir(), ".local", "bin", "magpie"));
  push("/usr/local/bin/magpie");
  push("/usr/bin/magpie");
  push("/opt/homebrew/bin/magpie");
  return out.filter((p) => existsSync(p));
}
function run(bin, args, timeout = 6e4) {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      { timeout, maxBuffer: 512 * 1024 * 1024, windowsHide: true, env: { ...process.env, NO_COLOR: "1" } },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(text(stderr).split("\n").slice(-2).join(" ") || error.message));
          return;
        }
        resolve(String(stdout));
      }
    );
  });
}
var working = "";
async function withMagpie(options, fn) {
  const bins = magpieCandidates(options);
  if (working && bins.includes(working)) bins.unshift(working);
  if (!bins.length) throw new Error("no magpie executable found");
  let last = null;
  for (const bin of [...new Set(bins)]) {
    try {
      const out = await fn(bin);
      working = bin;
      return out;
    } catch (e) {
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}
async function readFromCLI(days, options = {}) {
  return withMagpie(options, async (bin) => {
    const csv = await run(bin, ["usage", "--csv", "--days", String(days)], options.timeout);
    if (csv.trim() !== "" && !/^\uFEFF?time,/.test(csv)) throw new Error(`${bin} did not answer CSV`);
    const calls = [];
    for (const row of parseCSVObjects(csv)) {
      const c = callFromCSV(row);
      if (c) calls.push(c);
    }
    return { calls, source: { kind: "cli", detail: bin } };
  });
}
function configDirCandidates(options = {}) {
  const out = [];
  const push = (v) => {
    const p = text(v);
    if (p && !out.includes(p)) out.push(p);
  };
  push(options.dir);
  push(process.env.MAGPIE_KEY_USAGE_DIR);
  if (process.env.XDG_CONFIG_HOME) push(join(process.env.XDG_CONFIG_HOME, "magpie"));
  push(join(homedir(), ".config", "magpie"));
  if (process.platform === "win32" && process.env.APPDATA) push(join(process.env.APPDATA, "magpie"));
  return out;
}
function findLedger(options = {}) {
  for (const dir of configDirCandidates(options)) {
    const file = join(dir, "usage.jsonl");
    if (existsSync(file)) return file;
  }
  return "";
}
async function readFromLedger(since, options = {}) {
  const file = options.file || findLedger(options);
  if (!file) throw new Error("usage.jsonl not found");
  const calls = [];
  const lines = createInterface({ input: createReadStream(file, "utf8"), crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line || line.length < 10) continue;
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }
    const c = callFromRecord(rec);
    if (c && c.t.getTime() >= since) calls.push(c);
  }
  return { calls, source: { kind: "ledger", detail: file } };
}
async function loadCalls(since, options = {}) {
  const days = Math.max(1, Math.ceil((Date.now() - since) / 864e5) + 1);
  const errors = [];
  if (options.source !== "ledger") {
    try {
      const got = await readFromCLI(days, options);
      got.calls = got.calls.filter((c) => c.t.getTime() >= since);
      return got;
    } catch (e) {
      errors.push(`magpie CLI: ${e.message}`);
      if (options.source === "cli") throw e;
    }
  }
  try {
    const got = await readFromLedger(since, options);
    got.source.fallback = errors;
    return got;
  } catch (e) {
    errors.push(`ledger: ${e.message}`);
    throw new Error(errors.join("; "));
  }
}

// src/settings.ts
function fromList(list) {
  const out = {};
  if (!Array.isArray(list)) return out;
  for (const s of list) {
    if (!s || typeof s !== "object") continue;
    const { key, value } = s;
    if (key === "lang" && typeof value === "string") out.lang = value;
    if (key === "currency" && typeof value === "string") out.currency = value;
    if (key === "totalCurrency" && typeof value === "string") out.totalCurrency = value;
    if (key === "chineseUnits") out.chineseUnits = value === true || value === "on" || value === "true";
    if (key === "timeZone" && typeof value === "string") out.timeZone = value;
  }
  return out;
}
function fromFile(options) {
  for (const dir of configDirCandidates(options)) {
    try {
      const s = JSON.parse(readFileSync(join2(dir, "settings.json"), "utf8"));
      if (s && typeof s === "object") {
        return {
          lang: typeof s.lang === "string" ? s.lang : void 0,
          currency: typeof s.currency === "string" ? s.currency : void 0,
          totalCurrency: typeof s.totalCurrency === "string" ? s.totalCurrency : void 0,
          chineseUnits: s.chineseUnits === true,
          timeZone: typeof s.timeZone === "string" ? s.timeZone : void 0
        };
      }
    } catch {
    }
  }
  return {};
}
async function readMagpieSettings(options = {}) {
  try {
    const raw2 = await withMagpie(options, async (bin) => fromList(JSON.parse(await run(bin, ["settings", "list", "--json"], 15e3))));
    if (Object.keys(raw2).length) return { raw: raw2, from: "cli" };
  } catch {
  }
  const raw = fromFile(options);
  return { raw, from: Object.keys(raw).length ? "file" : "none" };
}
function fxRate() {
  try {
    const fx = JSON.parse(readFileSync(join2(homedir2(), ".cache", "magpie", "fxrate.json"), "utf8"));
    return Number(fx?.rate) > 0 ? Number(fx.rate) : 0;
  } catch {
    return 0;
  }
}
function systemZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
function resolveDisplay(raw, options, from) {
  const lang = raw.lang && raw.lang !== "system" ? raw.lang : "";
  const units = String(options.units || "auto").toLowerCase();
  const chineseUnits = units === "zh" ? true : units === "en" ? false : raw.chineseUnits === true;
  const asked = String(options.currency || "auto").toLowerCase();
  const magpieCur = (raw.totalCurrency || raw.currency || "usd").toLowerCase();
  let currency = (asked === "usd" || asked === "cny" ? asked : magpieCur) === "cny" ? "cny" : "usd";
  const rate = currency === "cny" ? Number(options.usdCny) || fxRate() : 1;
  if (currency === "cny" && !(rate > 0)) currency = "usd";
  const zAsked = String(options.timeZone || "auto");
  const timeZone = zAsked !== "auto" && validZone(zAsked) ? zAsked : validZone(raw.timeZone) ? raw.timeZone : systemZone();
  return {
    lang,
    currency,
    rate: currency === "cny" ? rate : 1,
    chineseUnits,
    timeZone,
    from: {
      units: units === "zh" || units === "en" ? "plugin" : from,
      currency: asked === "usd" || asked === "cny" ? "plugin" : from,
      timeZone: zAsked !== "auto" && validZone(zAsked) ? "plugin" : raw.timeZone && validZone(raw.timeZone) ? from : "system"
    }
  };
}

// src/shared/metrics.ts
function totalTokens(t) {
  return (t.input || 0) + (t.output || 0) + (t.cacheRead || 0) + (t.cacheWrite || 0);
}

// src/version.ts
var VERSION = "0.3.0";

// src/server.ts
var PLUGIN_NAME = "magpie-key-usage";
var CACHE_MS = 3e4;
function uiDir() {
  const here = dirname(fileURLToPath(import.meta.url));
  for (const p of [join3(here, "ui"), join3(here, "..", "dist", "ui")]) if (existsSync2(join3(p, "index.html"))) return p;
  return join3(here, "ui");
}
function prefsFile(options = {}) {
  return options.prefsFile || join3(homedir3(), ".cache", "magpie", "key-usage", "prefs.json");
}
var ok = {
  dim: (v) => DIMS.includes(v),
  metric: (v) => ["total", "io", "calls", "cost"].includes(v),
  sortWin: (v) => WINDOWS.includes(v),
  trendRange: (v) => ["24h", "7d", "30d", "month"].includes(v),
  trendBy: (v) => ["total", "parts", ...DIMS].includes(v),
  units: (v) => ["auto", "zh", "en"].includes(v)
};
function cleanPrefs(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  const r = raw;
  for (const [k, test] of Object.entries(ok)) if (k in r && test(r[k])) out[k] = r[k];
  if (r.budget && typeof r.budget === "object" && !Array.isArray(r.budget)) {
    const b = {};
    for (const m of ["tokens", "cost"]) {
      const n = Number(r.budget[m]);
      if (Number.isFinite(n) && n > 0) b[m] = n;
    }
    out.budget = b;
  }
  return out;
}
function tableCSV(data, dim) {
  const rows = data.dimensions[dim] || [];
  const head = ["window", "level", "id", "name", "parent", "calls", "errors", "total_tokens", "input", "output", "cache_read", "cache_write", "cost_usd", "unpriced"];
  const out = [head.join(",")];
  for (const w of WINDOWS) {
    for (const r of rows) {
      const line = (level, x, parent) => {
        const t = x.windows[w];
        if (!t.calls && !totalTokens(t)) return;
        out.push([w, level, x.id, x.label, parent, t.calls, t.errors, totalTokens(t), t.input, t.output, t.cacheRead, t.cacheWrite, t.cost.toFixed(6), t.unpriced].map(csvCell).join(","));
      };
      line(dim, r, "");
      for (const c of r.children || []) line("child", c, r.id);
    }
  }
  return "\uFEFF" + out.join("\n") + "\n";
}
function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(body);
}
function loopbackHost(host, port) {
  const v = host.toLowerCase();
  return v === `127.0.0.1:${port}` || v === `localhost:${port}`;
}
function hostOK(req, port, options) {
  const host = String(req.headers.host || "").toLowerCase();
  if (loopbackHost(host, port)) return true;
  const extra = String(options.allowHosts || "").toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (extra.includes("*") || extra.includes(host)) return true;
  const local = /^(127\.|::1$|::ffff:127\.)/.test(String(req.socket?.remoteAddress || ""));
  return local && options.trustProxy !== false && Boolean(req.headers["x-forwarded-for"]);
}
function publicOrigin(req) {
  const fwd = String(req.headers["x-forwarded-host"] || "").split(",")[0].trim();
  const host = fwd || String(req.headers.host || "");
  if (!/^[\w.\-[\]:]+$/.test(host)) return "";
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase() === "https" ? "https" : "http";
  return `${proto}://${host}`;
}
function originOK(req, port) {
  const origin = req.headers.origin;
  if (!origin || origin === "null") return true;
  if (origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`) return true;
  return origin === publicOrigin(req);
}
function cors(req, res) {
  if (req.headers.origin === "null") {
    res.setHeader("Access-Control-Allow-Origin", "null");
    res.setHeader("Access-Control-Allow-Methods", "GET, PUT, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "x-key-usage-token, content-type");
    res.setHeader("Access-Control-Max-Age", "600");
    res.setHeader("Vary", "Origin");
  }
}
function readBody(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on("data", (c) => {
      n += c.length;
      if (n > limit) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
var esc = (v) => v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
function parseTokens(raw) {
  if (!raw) return {};
  try {
    const value = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    const out = {};
    for (const [k, v] of Object.entries(value || {})) {
      if (/^[a-z0-9-]{1,40}$/i.test(k) && typeof v === "string" && v.length <= 160 && !/[;{}<>]/.test(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}
var TYPES = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".json": "application/json"
};
var BRIDGE = `(() => {
  const themed = [];
  addEventListener("message", (e) => {
    const m = e.data;
    if (!m || m.magpie !== 1 || e.source !== parent || m.event !== "theme") return;
    for (const fn of themed) { try { fn(m.data); } catch {} }
  });
  window.magpie = { onTheme(fn) { themed.push(fn); } };
  if (parent !== window) parent.postMessage({ magpie: 1, id: 1, method: "hello" }, "*");
})();`;
var cachedBuild = "";
function buildId(dir = uiDir()) {
  if (cachedBuild) return cachedBuild;
  try {
    const h = createHash("sha256");
    h.update(VERSION);
    for (const f of ["index.html", "assets/app.js", "assets/style.css"]) {
      const p = join3(dir, f);
      if (existsSync2(p)) h.update(readFileSync2(p));
    }
    cachedBuild = h.digest("hex").slice(0, 16);
  } catch {
    cachedBuild = `v${VERSION}`;
  }
  return cachedBuild;
}
async function probe(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/healthz`, { signal: AbortSignal.timeout(1200) });
    if (!res.ok) return null;
    const body = await res.json();
    return body?.name === PLUGIN_NAME ? body : null;
  } catch {
    return null;
  }
}
async function startServer(options = {}) {
  const wanted = Number(options.port);
  const requestedPort = Number.isInteger(wanted) && wanted >= 0 && wanted < 65536 ? wanted : 3517;
  const token = randomBytes(24).toString("base64url");
  const dir = options.uiDir || uiDir();
  const load = options.load || ((since) => loadCalls(since, options));
  const settings = options.settings || (() => readMagpieSettings(options));
  const clock = options.now || (() => Date.now());
  const prefsPath = prefsFile(options);
  let boundPort = requestedPort;
  let cache = { at: 0, data: null, pending: null, error: "" };
  async function refresh() {
    if (cache.pending) return cache.pending;
    const pending = (async () => {
      const s2 = await settings();
      const display = resolveDisplay(s2.raw, options, s2.from);
      const now = clock();
      const got = await load(earliestStart(now, display.timeZone));
      const data2 = aggregate(got.calls, { now, timeZone: display.timeZone });
      return { ...data2, source: got.source, display, version: VERSION };
    })().then((data2) => {
      cache = { at: Date.now(), data: data2, pending: null, error: "" };
      return data2;
    }).catch((e) => {
      cache = { ...cache, pending: null, error: e?.message || String(e) };
      if (cache.data) return cache.data;
      throw e;
    });
    cache.pending = pending;
    return pending;
  }
  async function data(fresh) {
    if (!fresh && cache.data) {
      const stale = Date.now() - cache.at >= CACHE_MS;
      if (stale) void refresh().catch(() => {
      });
      return { ...cache.data, stale, refreshError: cache.error };
    }
    const d = await refresh();
    return { ...d, stale: false, refreshError: cache.error };
  }
  async function readPrefs() {
    try {
      return cleanPrefs(JSON.parse(await readFile(prefsPath, "utf8")));
    } catch {
      return {};
    }
  }
  async function writePrefs(next) {
    const merged = cleanPrefs({ ...await readPrefs(), ...cleanPrefs(next) });
    await mkdir(dirname(prefsPath), { recursive: true });
    const tmp = `${prefsPath}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(merged, null, 2), { mode: 384 });
    await rename(tmp, prefsPath);
    return merged;
  }
  async function page(req, res, url) {
    const lang = String(url.searchParams.get("lang") || "en").slice(0, 12);
    const theme = url.searchParams.get("theme") === "dark" ? "dark" : "light";
    const vars = Object.entries(parseTokens(url.searchParams.get("tokens"))).map(([k, v]) => `--magpie-${k}:${v}`).join(";");
    let html = await readFile(join3(dir, "index.html"), "utf8");
    html = html.replace("<html", `<html data-theme="${theme}" class="${theme === "dark" ? "dark" : ""}" style="${esc(vars)}"`).replace("<head>", `<head>
<meta name="key-usage-token" content="${esc(token)}">
<meta name="key-usage-lang" content="${esc(lang)}">
<script src="./bridge.js"></script>`);
    const pub = publicOrigin(req);
    const own = `http://127.0.0.1:${boundPort} http://localhost:${boundPort}${pub && !pub.endsWith(`:${boundPort}`) ? ` ${pub}` : ""}`;
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `default-src 'self' ${own}; script-src 'self' ${own}; style-src 'self' 'unsafe-inline' ${own}; img-src 'self' data: ${own}; font-src 'self' data: ${own}; connect-src 'self' ${own}; base-uri 'none'; form-action 'none'`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer"
    });
    res.end(req.method === "HEAD" ? void 0 : html);
  }
  const handler = async (req, res) => {
    try {
      if (!hostOK(req, boundPort, options)) {
        console.error(`[key-usage] refused Host ${JSON.stringify(req.headers.host)}; add it to the plugin's "allowHosts" option if it is yours`);
        return json(res, 403, { error: `invalid host ${req.headers.host}: add it to this plugin's "allowHosts" option` });
      }
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const api = url.pathname.startsWith("/api/");
      if (api) cors(req, res);
      if (req.method === "OPTIONS" && api) {
        res.writeHead(204, { "Cache-Control": "no-store" });
        return res.end();
      }
      const writable = req.method === "PUT" && url.pathname === "/api/prefs";
      if (req.method !== "GET" && req.method !== "HEAD" && !writable) return json(res, 405, { error: "method not allowed" });
      if (url.pathname === "/healthz") return json(res, 200, { ok: true, name: PLUGIN_NAME, version: VERSION, build: buildId(dir) });
      if (url.pathname === "/" || url.pathname === "/index.html") {
        if (!originOK(req, boundPort)) return json(res, 403, { error: "invalid origin" });
        return await page(req, res, url);
      }
      if (url.pathname === "/bridge.js") {
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" });
        return res.end(req.method === "HEAD" ? void 0 : BRIDGE);
      }
      if (api) {
        if (!originOK(req, boundPort)) return json(res, 403, { error: "invalid origin" });
        const given = req.headers["x-key-usage-token"] || url.searchParams.get("token");
        if (given !== token) return json(res, 401, { error: "missing or invalid token" });
        if (url.pathname === "/api/usage") return json(res, 200, await data(url.searchParams.get("fresh") === "1"));
        if (url.pathname === "/api/prefs") {
          if (req.method === "PUT") {
            let body2;
            try {
              body2 = JSON.parse(await readBody(req));
            } catch {
              return json(res, 400, { error: "invalid JSON" });
            }
            return json(res, 200, await writePrefs(body2));
          }
          return json(res, 200, await readPrefs());
        }
        if (url.pathname === "/api/export.csv") {
          const q = url.searchParams.get("dim");
          const dim = DIMS.includes(q) ? q : "key";
          const body2 = tableCSV(await data(false), dim);
          res.writeHead(200, {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": `attachment; filename="magpie-key-usage-${dim}-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.csv"`,
            "Cache-Control": "no-store"
          });
          return res.end(body2);
        }
        return json(res, 404, { error: "not found" });
      }
      const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, "");
      const file = join3(dir, rel);
      if (!rel || rel.includes("..") || !file.startsWith(dir + sep) || !existsSync2(file)) return json(res, 404, { error: "not found" });
      const body = await readFile(file);
      if (req.headers.origin === "null") {
        res.setHeader("Access-Control-Allow-Origin", "null");
        res.setHeader("Vary", "Origin");
      }
      res.writeHead(200, {
        "Content-Type": TYPES[extname(file)] || "application/octet-stream",
        "Content-Length": body.length,
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff"
      });
      return res.end(req.method === "HEAD" ? void 0 : body);
    } catch (e) {
      return json(res, 500, { error: e?.message || "key usage failed" });
    }
  };
  const bind = () => new Promise((resolve, reject) => {
    const s2 = createServer(handler);
    s2.once("error", reject);
    s2.once("listening", () => {
      s2.off("error", reject);
      resolve(s2);
    });
    s2.listen(requestedPort, "127.0.0.1");
  });
  const stop = (s2) => new Promise((resolve) => {
    s2.close(() => resolve());
    s2.closeIdleConnections?.();
  });
  let server = null;
  for (let attempt = 0; attempt < 16 && !server; attempt += 1) {
    try {
      server = await bind();
    } catch (e) {
      if (e?.code !== "EADDRINUSE") throw e;
      const running = await probe(requestedPort);
      if (running && running.build === buildId(dir)) {
        let stopped = false;
        let taken = null;
        void (async () => {
          while (!stopped && !taken) {
            await new Promise((r) => setTimeout(r, 1e3));
            try {
              taken = await bind();
              if (stopped) await stop(taken);
            } catch (err) {
              if (err?.code !== "EADDRINUSE") return;
            }
          }
        })();
        return { port: requestedPort, token: "", reused: true, close: async () => {
          stopped = true;
          if (taken) await stop(taken);
        } };
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  if (!server) throw new Error(`port ${requestedPort} is in use by something else; set this plugin's "port" option`);
  const addr = server.address();
  boundPort = typeof addr === "object" && addr ? addr.port : requestedPort;
  if (!options.load) void refresh().catch(() => {
  });
  const s = server;
  return { port: boundPort, token, close: () => stop(s) };
}

// src/plugin.ts
var started = null;
var startedKey = "";
var str = (v, d = "") => typeof v === "string" ? v : d;
var plugin_default = {
  id: "magpie-key-usage",
  server: async (_input, options = {}) => {
    const opts = {
      port: Number(options?.port) || 3517,
      magpie: str(options?.magpie),
      dir: str(options?.dir),
      currency: str(options?.currency, "auto"),
      units: str(options?.units, "auto"),
      timeZone: str(options?.timeZone, "auto"),
      allowHosts: str(options?.allowHosts),
      trustProxy: options?.trustProxy !== false
    };
    const key = JSON.stringify(opts);
    if (!started || startedKey !== key) {
      startedKey = key;
      started = startServer(opts).catch((e) => {
        started = null;
        console.error(`[key-usage] ${e?.message || e}`);
        throw e;
      });
    }
    await Promise.race([started.catch(() => {
    }), new Promise((r) => setTimeout(r, 3e3))]);
    return {};
  }
};
export {
  plugin_default as default
};
