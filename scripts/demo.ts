// A demo service with made-up calls, for screenshots and trying the page:
//   npx tsx scripts/demo.ts   (or: node --experimental-strip-types)
import { startServer } from "../src/server";
import { call, type Call } from "../src/source";

const keys: [string, string, number][] = [["gk_a1", "前端团队", 1], ["gk_b2", "CI 机器人", 0.7], ["gk_c3", "张三的笔记本", 0.45], ["gk_d4", "数据组", 0.3], ["", "", 0.5]];
const models: [string, string, number][] = [["anthropic", "claude-opus-5", 15], ["openai", "gpt-6.1", 8], ["deepseek", "deepseek-v4", 1], ["cursor", "grok-bot-default", 3]];
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const now = Date.now();
const start = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1).getTime();
const calls: Call[] = [];
for (let t = start; t < now; t += 60_000 * 7) {
  const d = new Date(t);
  const h = d.getHours();
  const wd = d.getDay();
  const work = (h >= 9 && h <= 19 ? 1 : h >= 20 && h <= 23 ? 0.45 : 0.08) * (wd === 0 || wd === 6 ? 0.35 : 1);
  const growth = 0.6 + (0.8 * (t - start)) / (now - start);
  for (const [kid, kname, w] of keys) {
    if (rnd() > work * w * growth * (kid === "gk_b2" ? 1.6 - work : 1) * 0.55) continue;
    const [prov, m, price] = models[Math.floor(rnd() ** (kid === "gk_d4" ? 0.5 : 1.3) * models.length)];
    const input = Math.round(300 + rnd() * 4000);
    const output = Math.round(150 + rnd() * 2500);
    const cacheRead = Math.round(20_000 + rnd() * 140_000);
    const cacheWrite = rnd() < 0.2 ? Math.round(rnd() * 20_000) : 0;
    calls.push(
      call({
        t: new Date(t + rnd() * 400_000),
        agent: kid ? (kid === "gk_b2" ? "ci-runner" : "claude-code") : "codex",
        provider: prov,
        model: m,
        callerKeyId: kid,
        callerKeyName: kname,
        account: prov === "anthropic" ? (rnd() < 0.6 ? "team@example.com" : "backup@example.com") : prov === "cursor" ? "me@example.com" : "",
        providerKeyName: prov === "openai" ? "prod-key" : prov === "deepseek" ? "ds-key" : "",
        input,
        output,
        cacheRead,
        cacheWrite,
        cost: (input * price + cacheRead * price * 0.1 + cacheWrite * price * 1.25 + output * price * 5) / 1e6,
        failed: rnd() < 0.015,
        handedOn: rnd() < 0.005,
      }),
    );
  }
}
const port = Number(process.argv[2] || 3518);
const lang = process.argv[3] || "zh";
const units = process.argv[4] === "zh";
await startServer({
  port,
  load: async () => ({ calls, source: { kind: "cli", detail: "demo" } }),
  settings: async () => ({ raw: { lang, chineseUnits: units, timeZone: "Asia/Tokyo", currency: "usd" }, from: "cli" }),
  prefsFile: `/tmp/ku-demo-prefs-${port}.json`,
  uiDir: new URL("../dist/ui", import.meta.url).pathname,
});
console.log(`demo (${calls.length} calls) on http://127.0.0.1:${port}/`);
