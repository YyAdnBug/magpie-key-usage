// The page's local service. Magpie's plugin page is a sandboxed frame with
// `connect-src 'none'`, so the launcher (page/boot.js) navigates the frame
// here, and this service serves the real page and its data. It listens on
// 127.0.0.1 only, checks Host and Origin, and hands its data only to a page
// carrying the token it rendered into that page.

import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { aggregate, earliestStart } from "./aggregate.mjs";
import { loadCalls, readCurrency } from "./source.mjs";

export const PLUGIN_NAME = "magpie-key-usage";
const UI_DIR = fileURLToPath(new URL("../ui/", import.meta.url));
const CACHE_MS = 30_000;

export function version() {
  try {
    return JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8")).version || "0";
  } catch {
    return "0";
  }
}

const BUILD_FILES = [
  "server.mjs", "aggregate.mjs", "source.mjs", "csv.mjs",
  "../index.mjs", "../package.json", "../page/index.html", "../page/boot.js",
  "../ui/app.html", "../ui/app.js", "../ui/view.js", "../ui/chart.js", "../ui/style.css",
];

// The page's own choices (tab, metric, budget…). A sandboxed frame may have
// no storage of its own, so the service keeps them, in Magpie's cache dir.
export function prefsFile(options = {}) {
  if (options.prefsFile) return options.prefsFile;
  return join(homedir(), ".cache", "magpie", "key-usage", "prefs.json");
}

const PREF_KEYS = {
  dim: (v) => ["key", "model", "upstream", "agent"].includes(v),
  metric: (v) => ["tokens", "calls", "cost", "cacheRead"].includes(v),
  sortWin: (v) => ["today", "week", "month"].includes(v),
  trendRange: (v) => ["24h", "7d", "30d", "month"].includes(v),
  trendBy: (v) => ["total", "key", "model", "upstream", "agent"].includes(v),
  trendCum: (v) => typeof v === "boolean",
  budget: (v) => v && typeof v === "object" && !Array.isArray(v),
};

export function cleanPrefs(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, ok] of Object.entries(PREF_KEYS)) if (k in raw && ok(raw[k])) out[k] = raw[k];
  if (out.budget) {
    const b = {};
    for (const m of ["tokens", "cost"]) {
      const n = Number(out.budget[m]);
      if (Number.isFinite(n) && n > 0) b[m] = n;
    }
    out.budget = b;
  }
  return out;
}

let cachedBuild = "";
export function buildId() {
  if (cachedBuild) return cachedBuild;
  try {
    const hash = createHash("sha256");
    for (const name of BUILD_FILES) {
      hash.update(name);
      hash.update(readFileSync(fileURLToPath(new URL(name, import.meta.url))));
    }
    cachedBuild = hash.digest("hex").slice(0, 16);
  } catch {
    cachedBuild = `version:${version()}`;
  }
  return cachedBuild;
}

// Theme changes keep reaching the page after the launcher navigated away:
// the parent window still posts them to this frame.
const BRIDGE_SHIM = `(() => {
  const themed = [];
  function paint(theme) {
    if (!theme) return;
    const root = document.documentElement;
    root.dataset.theme = theme.dark ? "dark" : "light";
    root.style.colorScheme = theme.dark ? "dark" : "light";
    for (const [key, value] of Object.entries(theme.tokens || {})) {
      if (typeof value === "string") root.style.setProperty("--magpie-" + key, value);
    }
  }
  addEventListener("message", (event) => {
    const m = event.data;
    if (!m || m.magpie !== 1 || event.source !== parent || m.event !== "theme") return;
    paint(m.data);
    for (const fn of themed) { try { fn(m.data); } catch {} }
  });
  window.magpie = { onTheme(fn) { themed.push(fn); }, paint };
  if (parent !== window) parent.postMessage({ magpie: 1, id: 1, method: "hello" }, "*");
})();`;

const STATIC = new Map([
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/view.js", ["view.js", "text/javascript; charset=utf-8"]],
  ["/chart.js", ["chart.js", "text/javascript; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/icon.svg", ["../page/icon.svg", "image/svg+xml"]],
]);

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
}

function allowedHost(host, port) {
  const v = String(host || "").toLowerCase();
  return v === `127.0.0.1:${port}` || v === `localhost:${port}`;
}

// Through `magpie web` the page reaches this service by way of Magpie's own
// proxy (package.json's magpie.page.service), which may hand on the
// browser's Host. Such a request came from Magpie on this computer and says
// so with X-Forwarded-For; `allowHosts` names more hosts outright ("*": any).
function hostOK(req, port, options) {
  const host = String(req.headers.host || "").toLowerCase();
  if (allowedHost(host, port)) return true;
  const extra = String(options.allowHosts || "").toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (extra.includes("*") || extra.includes(host)) return true;
  const local = /^(127\.|::1$|::ffff:127\.)/.test(String(req.socket?.remoteAddress || ""));
  return local && options.trustProxy !== false && Boolean(req.headers["x-forwarded-for"]);
}

// The origin the browser sees the page at, for its CSP.
function publicOrigin(req) {
  const fwdHost = String(req.headers["x-forwarded-host"] || "").split(",")[0].trim();
  const host = fwdHost || String(req.headers.host || "");
  if (!/^[\w.\-\[\]:]+$/.test(host)) return "";
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase() === "https" ? "https" : "http";
  return `${proto}://${host}`;
}

function allowedOrigin(origin, port, req) {
  if (!origin || origin === "null") return true;
  if (origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`) return true;
  return Boolean(req) && origin === publicOrigin(req);
}

// A plugin page is a sandboxed frame: its requests carry Origin "null",
// and the token header makes them preflighted. Let that frame (and only an
// opaque or own origin) read the answer; the token still guards the data.
function cors(req, res) {
  const origin = req.headers.origin;
  if (origin === "null") {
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

function csvCell(v) {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

// The page's table as CSV: one row per group and window.
export function tableCSV(data, dim) {
  const rows = data.dimensions?.[dim] || [];
  const head = ["window", "level", "id", "name", "parent", "calls", "errors", "input", "output", "tokens", "cache_read", "cache_write", "cost_usd", "unpriced"];
  const out = [head.join(",")];
  for (const w of ["today", "week", "month"]) {
    for (const r of rows) {
      const line = (level, x, parent) => {
        const t = x.windows[w];
        if (!t.calls && !t.tokens && !t.cacheRead) return;
        out.push([w, level, x.id, x.label, parent, t.calls, t.errors, t.input, t.output, t.tokens, t.cacheRead, t.cacheWrite, t.cost.toFixed(6), t.unpriced].map(csvCell).join(","));
      };
      line(dim, r, "");
      for (const c of r.children || []) line("child", c, r.id);
    }
  }
  return "\uFEFF" + out.join("\n") + "\n";
}

function esc(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function parseTokens(raw) {
  if (!raw) return {};
  try {
    const value = JSON.parse(Buffer.from(String(raw), "base64").toString("utf8"));
    const out = {};
    for (const [k, v] of Object.entries(value || {})) {
      if (/^[a-z0-9-]{1,40}$/i.test(k) && typeof v === "string" && v.length <= 160 && !/[;{}<>]/.test(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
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

export async function startServer(options = {}) {
  const wanted = Number(options.port);
  const requestedPort = Number.isInteger(wanted) && wanted >= 0 && wanted < 65536 ? wanted : 3517;
  const token = randomBytes(24).toString("base64url");
  const load = options.load || ((since) => loadCalls(since, options));
  let boundPort = requestedPort;
  let cache = { at: 0, data: null, pending: null, error: "" };
  const prefsPath = prefsFile(options);

  async function readPrefs() {
    try {
      return cleanPrefs(JSON.parse(await readFile(prefsPath, "utf8")));
    } catch {
      return {};
    }
  }

  async function writePrefs(next) {
    const merged = cleanPrefs({ ...(await readPrefs()), ...cleanPrefs(next) });
    await mkdir(dirname(prefsPath), { recursive: true });
    const tmp = `${prefsPath}.${process.pid}.tmp`;
    await writeFile(tmp, JSON.stringify(merged, null, 2), { mode: 0o600 });
    await rename(tmp, prefsPath);
    return merged;
  }

  async function refresh() {
    if (cache.pending) return cache.pending;
    const pending = (async () => {
      const now = new Date();
      const got = await load(earliestStart(now));
      const data = aggregate(got.calls, { now });
      data.source = got.source;
      data.currency = readCurrency(options);
      data.version = version();
      return data;
    })()
      .then((data) => {
        cache = { at: Date.now(), data, pending: null, error: "" };
        return data;
      })
      .catch((error) => {
        cache = { ...cache, pending: null, error: error?.message || String(error) };
        if (cache.data) return cache.data;
        throw error;
      });
    cache.pending = pending;
    return pending;
  }

  async function data(fresh) {
    if (!fresh && cache.data) {
      if (Date.now() - cache.at >= CACHE_MS) void refresh().catch(() => {});
      return { ...cache.data, stale: Date.now() - cache.at >= CACHE_MS, refreshError: cache.error };
    }
    const d = await refresh();
    return { ...d, stale: false, refreshError: cache.error };
  }

  const handler = async (req, res) => {
    try {
      const host = req.headers.host || "";
      if (!hostOK(req, boundPort, options)) {
        console.error(`[key-usage] refused Host ${JSON.stringify(host)}; add it to the plugin's "allowHosts" option if it is yours`);
        return json(res, 403, { error: `invalid host ${host}: add it to this plugin's "allowHosts" option` });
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

      if (url.pathname === "/healthz") {
        return json(res, 200, { ok: true, name: PLUGIN_NAME, version: version(), build: buildId() });
      }

      if (url.pathname === "/") {
        if (!allowedOrigin(req.headers.origin, boundPort, req)) return json(res, 403, { error: "invalid origin" });
        const lang = String(url.searchParams.get("lang") || "en").slice(0, 12);
        const theme = url.searchParams.get("theme") === "dark" ? "dark" : "light";
        const tokens = parseTokens(url.searchParams.get("tokens"));
        const vars = Object.entries(tokens).map(([k, v]) => `--magpie-${k}:${v}`).join(";");
        const html = (await readFile(join(UI_DIR, "app.html"), "utf8"))
          .replaceAll("__TOKEN__", esc(token))
          .replaceAll("__LANG__", esc(lang))
          .replaceAll("__THEME__", theme)
          .replaceAll("__VARS__", esc(vars));
        const pub = publicOrigin(req);
        const own = `http://127.0.0.1:${boundPort} http://localhost:${boundPort}${pub && !pub.endsWith(`:${boundPort}`) ? ` ${pub}` : ""}`;
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Content-Security-Policy": `default-src 'self' ${own}; script-src 'self' ${own}; style-src 'self' 'unsafe-inline' ${own}; img-src 'self' data: ${own}; connect-src 'self' ${own}; base-uri 'none'; form-action 'none'`,
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
        });
        return res.end(req.method === "HEAD" ? undefined : html);
      }

      if (url.pathname === "/bridge.js") {
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" });
        return res.end(req.method === "HEAD" ? undefined : BRIDGE_SHIM);
      }

      if (api) {
        if (!allowedOrigin(req.headers.origin, boundPort, req)) return json(res, 403, { error: "invalid origin" });
        const given = req.headers["x-key-usage-token"] || url.searchParams.get("token");
        if (given !== token) return json(res, 401, { error: "missing or invalid token" });
      }

      if (url.pathname === "/api/usage") {
        return json(res, 200, await data(url.searchParams.get("fresh") === "1"));
      }

      if (url.pathname === "/api/prefs") {
        if (req.method === "PUT") {
          let body;
          try {
            body = JSON.parse(await readBody(req));
          } catch {
            return json(res, 400, { error: "invalid JSON" });
          }
          return json(res, 200, await writePrefs(body));
        }
        return json(res, 200, await readPrefs());
      }

      if (url.pathname === "/api/export.csv") {
        const dim = ["key", "model", "upstream", "agent"].includes(url.searchParams.get("dim")) ? url.searchParams.get("dim") : "key";
        const body = tableCSV(await data(false), dim);
        const day = new Date().toISOString().slice(0, 10);
        res.writeHead(200, {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="magpie-key-usage-${dim}-${day}.csv"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        });
        return res.end(body);
      }

      const item = STATIC.get(url.pathname);
      if (item) {
        const body = await readFile(join(UI_DIR, item[0]));
        res.writeHead(200, { "Content-Type": item[1], "Content-Length": body.length, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
        return res.end(req.method === "HEAD" ? undefined : body);
      }
      return json(res, 404, { error: "not found" });
    } catch (error) {
      return json(res, 500, { error: error?.message || "key usage failed" });
    }
  };

  const bind = () =>
    new Promise((resolve, reject) => {
      const s = createServer(handler);
      s.once("error", reject);
      s.once("listening", () => {
        s.off("error", reject);
        resolve(s);
      });
      s.listen(requestedPort, "127.0.0.1");
    });

  // A host on its way out (Magpie's rolling update) can hold the port for a
  // moment. Wait for it; a live copy of this very build is good enough, but
  // keep trying to take the port over so the page survives that copy leaving.
  let server = null;
  for (let attempt = 0; attempt < 16 && !server; attempt += 1) {
    try {
      server = await bind();
    } catch (error) {
      if (error?.code !== "EADDRINUSE") throw error;
      const running = await probe(requestedPort);
      if (running && running.build === buildId()) {
        let stopped = false;
        let taken = null;
        void (async () => {
          while (!stopped && !taken) {
            await new Promise((r) => setTimeout(r, 1000));
            try {
              taken = await bind();
              if (stopped) taken.close();
            } catch (e) {
              if (e?.code !== "EADDRINUSE") return;
            }
          }
        })();
        return { port: requestedPort, reused: true, close: async () => { stopped = true; taken?.close(); } };
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  if (!server) throw new Error(`port ${requestedPort} is in use by something else; set this plugin's "port" option`);
  boundPort = server.address().port;
  if (!options.load) void refresh().catch(() => {});
  return {
    port: boundPort,
    token,
    server,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeIdleConnections?.();
      }),
  };
}
