import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer, cleanPrefs } from "../lib/server.mjs";
import { call } from "../lib/source.mjs";

const load = async () => ({
  calls: [call({ t: new Date(Date.now() - 60_000), agent: "a", provider: "p", model: "m", callerKeyId: "k1", callerKeyName: "team", input: 10, output: 5, cost: 0.1 })],
  source: { kind: "cli", detail: "test" },
});

test("service serves the page with a token and guards the data", async () => {
  const prefsFile = join(mkdtempSync(join(tmpdir(), "ku-")), "prefs.json");
  const s = await startServer({ port: 0, load, currency: "usd", prefsFile });
  const base = `http://127.0.0.1:${s.port}`;
  try {
    const health = await (await fetch(`${base}/healthz`)).json();
    assert.equal(health.name, "magpie-key-usage");

    const html = await (await fetch(`${base}/?lang=zh&theme=dark`)).text();
    const token = html.match(/name="key-usage-token" content="([^"]+)"/)[1];
    assert.ok(token.length > 20);
    assert.match(html, /data-theme="dark"/);

    assert.equal((await fetch(`${base}/api/usage`)).status, 401);
    const res = await fetch(`${base}/api/usage`, { headers: { "x-key-usage-token": token } });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.totals.today.tokens, 15);
    assert.equal(body.dimensions.key[0].label, "team");
    assert.equal(body.currency.code, "usd");

    const bad = await fetch(`${base}/api/usage`, { headers: { "x-key-usage-token": token, Origin: "https://evil.example" } });
    assert.equal(bad.status, 403);
    assert.equal((await fetch(`${base}/app.js`)).status, 200);
    assert.equal((await fetch(`${base}/style.css`)).status, 200);
    assert.equal((await fetch(`${base}/chart.js`)).status, 200);
    assert.equal((await fetch(`${base}/nope`)).status, 404);

    // the sandboxed frame: Origin "null", preflighted for the token header
    const pre = await fetch(`${base}/api/usage`, { method: "OPTIONS", headers: { Origin: "null", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "x-key-usage-token" } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), "null");
    assert.match(pre.headers.get("access-control-allow-headers"), /x-key-usage-token/);
    const fromFrame = await fetch(`${base}/api/usage`, { headers: { Origin: "null", "x-key-usage-token": token } });
    assert.equal(fromFrame.status, 200);
    assert.equal(fromFrame.headers.get("access-control-allow-origin"), "null");

    // prefs are kept by the service, cleaned
    const h = { "x-key-usage-token": token, "content-type": "application/json" };
    assert.deepEqual(await (await fetch(`${base}/api/prefs`, { headers: h })).json(), {});
    const put = await fetch(`${base}/api/prefs`, { method: "PUT", headers: h, body: JSON.stringify({ metric: "cost", dim: "bogus", budget: { tokens: "5e7", cost: -1 }, evil: 1 }) });
    assert.deepEqual(await put.json(), { metric: "cost", budget: { tokens: 5e7 } });
    assert.deepEqual(JSON.parse(readFileSync(prefsFile, "utf8")), { metric: "cost", budget: { tokens: 5e7 } });
    assert.equal((await fetch(`${base}/api/prefs`, { method: "PUT", body: "{}" })).status, 401);
    assert.equal((await fetch(`${base}/api/usage`, { method: "POST", headers: h })).status, 405);

    // CSV export
    const csv = await (await fetch(`${base}/api/export.csv?dim=key&token=${encodeURIComponent(token)}`)).text();
    const lines = csv.replace(/^\uFEFF/, "").trim().split("\n");
    assert.equal(lines[0].split(",")[0], "window");
    assert.ok(lines.some((l) => l.startsWith("today,key,k1,team,")));
    assert.ok(lines.some((l) => l.startsWith("month,child,p/m,m,k1,")));
  } finally {
    await s.close();
  }
});

test("cleanPrefs keeps only known, valid choices", () => {
  assert.deepEqual(cleanPrefs({ trendRange: "month", trendBy: "model", trendCum: true, sortWin: "x" }), { trendRange: "month", trendBy: "model", trendCum: true });
  assert.deepEqual(cleanPrefs(null), {});
  assert.deepEqual(cleanPrefs({ budget: [] }), {});
});

import http from "node:http";

// fetch() can't set Host, so ask with node:http as Magpie's proxy would.
function ask(port, path, headers) {
  return new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path, headers }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on("error", reject);
  });
}

test("behind magpie web's proxy: a forwarded Host is served, a bare one is not", async () => {
  const prefsFile = join(mkdtempSync(join(tmpdir(), "ku-")), "prefs.json");
  const s = await startServer({ port: 0, load, prefsFile });
  try {
    const pub = { Host: "203.0.113.10:3430", "X-Forwarded-For": "203.0.113.9", "X-Forwarded-Host": "203.0.113.10:3430", "X-Forwarded-Proto": "http" };
    const page = await ask(s.port, "/_magpie/service/x/?lang=zh", pub);
    // the proxy strips its prefix, so "/" is what reaches us; a prefixed path is a 404
    assert.equal(page.status, 404);
    const root = await ask(s.port, "/?lang=zh", pub);
    assert.equal(root.status, 200);
    assert.match(root.headers["content-security-policy"], /http:\/\/203\.0\.113\.10:3430/);
    const token = root.body.match(/name="key-usage-token" content="([^"]+)"/)[1];
    const data = await ask(s.port, "/api/usage", { ...pub, Origin: "http://203.0.113.10:3430", "x-key-usage-token": token });
    assert.equal(data.status, 200);
    // DNS rebinding: a foreign Host with no proxy header is refused
    assert.equal((await ask(s.port, "/", { Host: "evil.example:3517" })).status, 403);
    // ...and a foreign Origin is refused even through the proxy
    assert.equal((await ask(s.port, "/api/usage", { ...pub, Origin: "https://evil.example", "x-key-usage-token": token })).status, 403);
  } finally {
    await s.close();
  }
  const strict = await startServer({ port: 0, load, prefsFile, trustProxy: false, allowHosts: "usage.example.com" });
  try {
    assert.equal((await ask(strict.port, "/", { Host: "x.example", "X-Forwarded-For": "1.2.3.4" })).status, 403);
    assert.equal((await ask(strict.port, "/", { Host: "usage.example.com" })).status, 200);
  } finally {
    await strict.close();
  }
});
