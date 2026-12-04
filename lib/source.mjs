// Where the calls come from. First choice is Magpie's own export,
// `magpie usage --csv --days N`: the CLI reads the ledger with Magpie's
// accounting and prices (cost_usd), and names the gateway key of every call
// (caller_key_id, caller_key_name). When no magpie executable can be run, the
// ledger file itself (usage.jsonl) is read; its gateway calls then carry no
// price, so their cost is counted as unpriced rather than as zero.
//
// Both answers are turned into the same flat call objects (see `call()`).

import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { homedir } from "node:os";
import { join, delimiter } from "node:path";
import { parseCSVObjects } from "./csv.mjs";

function text(value) {
  return value == null ? "" : String(value).trim();
}

function int(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function num(value) {
  if (value === "" || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function bool(value) {
  return value === true || value === "true" || value === "1";
}

// One call, whichever source it came from.
//   t           Date of the call
//   agent, provider, model
//   callerKeyId, callerKeyName     the gateway key that made it ("" for none)
//   providerKeyId, providerKeyName the upstream API key it went out on
//   account     the subscription account that answered it
//   input, output, cacheRead, cacheWrite, reasoning
//   cost        USD, or null when no price was known
//   failed      the agent got an error
//   handedOn    a try handed on to another account: tokens count, the call does not
export function call(fields) {
  return {
    t: fields.t,
    agent: text(fields.agent),
    provider: text(fields.provider),
    model: text(fields.model),
    callerKeyId: text(fields.callerKeyId),
    callerKeyName: text(fields.callerKeyName),
    providerKeyId: text(fields.providerKeyId),
    providerKeyName: text(fields.providerKeyName),
    account: text(fields.account),
    input: int(fields.input),
    output: int(fields.output),
    cacheRead: int(fields.cacheRead),
    cacheWrite: int(fields.cacheWrite),
    reasoning: int(fields.reasoning),
    cost: fields.cost == null ? null : Number(fields.cost),
    failed: Boolean(fields.failed),
    handedOn: Boolean(fields.handedOn),
  };
}

// A row of `magpie usage --csv`.
export function callFromCSV(row) {
  if (bool(row.rejected)) return null; // turned away by the gateway itself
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
    input: row.input_tokens,
    output: row.output_tokens,
    cacheRead: row.cache_read_tokens,
    cacheWrite: row.cache_write_tokens,
    reasoning: row.reasoning_tokens,
    cost: num(row.cost_usd),
    failed: bool(row.error) || (status >= 400 && status !== 499),
    handedOn: bool(row.handed_on),
  });
}

// A line of usage.jsonl.
export function callFromRecord(rec) {
  if (!rec || typeof rec !== "object" || rec.rejected) return null;
  const t = new Date(rec.t);
  if (Number.isNaN(t.getTime())) return null;
  const status = int(rec.status);
  let account = text(rec.providerAccount);
  if (!account) {
    const host = text(rec.host);
    const at = host.lastIndexOf(" as ");
    if (at >= 0) account = host.slice(at + 4);
  }
  return call({
    t,
    agent: rec.agent,
    provider: rec.provider,
    model: rec.model,
    callerKeyId: rec.callerKeyId,
    callerKeyName: rec.callerKeyName,
    providerKeyId: rec.providerKeyId,
    providerKeyName: rec.providerKeyName,
    account,
    input: rec.in,
    output: rec.out,
    cacheRead: rec.cache_read,
    cacheWrite: rec.cache_write,
    reasoning: rec.reasoning,
    cost: typeof rec.cost === "number" ? rec.cost : null,
    failed: Boolean(rec.err) || (status >= 400 && status !== 499),
    handedOn: Boolean(rec.handed_on),
  });
}

// ---- finding magpie ---------------------------------------------------------

export function magpieCandidates(options = {}) {
  const out = [];
  const push = (value) => {
    const p = text(value);
    if (p && !out.includes(p)) out.push(p);
  };
  push(options.magpie);
  push(process.env.MAGPIE_KEY_USAGE_BIN);
  push(process.env.MAGPIE_BIN);
  if (process.platform === "darwin") {
    push("/Applications/magpie.app/Contents/MacOS/magpie");
    push(join(homedir(), "Applications/magpie.app/Contents/MacOS/magpie"));
  }
  if (process.platform === "win32") {
    const local = process.env.LOCALAPPDATA;
    if (local) {
      push(join(local, "Programs", "magpie", "magpie.exe"));
      push(join(local, "magpie", "magpie.exe"));
    }
  }
  for (const dir of String(process.env.PATH || "").split(delimiter)) {
    if (!dir) continue;
    push(join(dir, process.platform === "win32" ? "magpie.exe" : "magpie"));
  }
  push(join(homedir(), ".local", "bin", "magpie"));
  push("/usr/local/bin/magpie");
  push("/opt/homebrew/bin/magpie");
  return out.filter((p) => existsSync(p));
}

function run(bin, args, timeout) {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      {
        timeout,
        maxBuffer: 512 * 1024 * 1024,
        windowsHide: true,
        env: { ...process.env, NO_COLOR: "1" },
      },
      (error, stdout, stderr) => {
        if (error) {
          const said = text(stderr).split("\n").slice(-2).join(" ");
          reject(new Error(said || error.message));
          return;
        }
        resolve(stdout);
      },
    );
  });
}

export async function readFromCLI(days, options = {}) {
  const bins = magpieCandidates(options);
  if (!bins.length) throw new Error("no magpie executable found");
  let last = null;
  for (const bin of bins) {
    try {
      const csv = await run(bin, ["usage", "--csv", "--days", String(days)], options.timeout || 60_000);
      if (!/^\uFEFF?time,/.test(csv) && csv.trim() !== "") {
        throw new Error(`${bin} did not answer CSV`);
      }
      const calls = [];
      for (const row of parseCSVObjects(csv)) {
        const c = callFromCSV(row);
        if (c) calls.push(c);
      }
      return { calls, source: { kind: "cli", detail: bin } };
    } catch (error) {
      last = error;
    }
  }
  throw last || new Error("magpie usage --csv failed");
}

// ---- reading the ledger directly ------------------------------------------

export function configDirCandidates(options = {}) {
  const out = [];
  const push = (value) => {
    const p = text(value);
    if (p && !out.includes(p)) out.push(p);
  };
  push(options.dir);
  push(process.env.MAGPIE_KEY_USAGE_DIR);
  if (process.env.XDG_CONFIG_HOME) push(join(process.env.XDG_CONFIG_HOME, "magpie"));
  push(join(homedir(), ".config", "magpie"));
  if (process.platform === "win32" && process.env.APPDATA) push(join(process.env.APPDATA, "magpie"));
  return out;
}

export function findLedger(options = {}) {
  for (const dir of configDirCandidates(options)) {
    const file = join(dir, "usage.jsonl");
    if (existsSync(file)) return file;
  }
  return "";
}

export async function readFromLedger(since, options = {}) {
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
    if (c && c.t >= since) calls.push(c);
  }
  return { calls, source: { kind: "ledger", detail: file } };
}

// ---- display currency -----------------------------------------------------

// Magpie's own Settings › currency and its exchange rate, when "auto".
export function readCurrency(options = {}) {
  const asked = text(options.currency).toLowerCase();
  if (asked === "usd") return { code: "usd", rate: 1 };
  let code = asked === "cny" ? "cny" : "";
  if (!code) {
    for (const dir of configDirCandidates(options)) {
      try {
        const s = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8"));
        if (s && typeof s.currency === "string") {
          code = s.currency.toLowerCase();
          break;
        }
      } catch {
        // next
      }
    }
  }
  if (code !== "cny") return { code: "usd", rate: 1 };
  let rate = Number(options.usdCny) || 0;
  if (!(rate > 0)) {
    try {
      const fx = JSON.parse(readFileSync(join(homedir(), ".cache", "magpie", "fxrate.json"), "utf8"));
      if (Number(fx?.rate) > 0) rate = Number(fx.rate);
    } catch {
      // none
    }
  }
  return rate > 0 ? { code: "cny", rate } : { code: "usd", rate: 1 };
}

// The calls since `since`, from the CLI when it can be run, else the ledger.
export async function loadCalls(since, options = {}) {
  const days = Math.max(1, Math.ceil((Date.now() - since.getTime()) / 86_400_000) + 1);
  const errors = [];
  if (options.source !== "ledger") {
    try {
      const got = await readFromCLI(days, options);
      got.calls = got.calls.filter((c) => c.t >= since);
      return got;
    } catch (error) {
      errors.push(`magpie CLI: ${error.message}`);
      if (options.source === "cli") throw error;
    }
  }
  try {
    const got = await readFromLedger(since, options);
    got.source.fallback = errors;
    return got;
  } catch (error) {
    errors.push(`ledger: ${error.message}`);
    throw new Error(errors.join("; "));
  }
}
