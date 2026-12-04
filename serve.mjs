// Run the page's service by hand: node serve.mjs [--port 3517] [--source cli|ledger]
import { startServer } from "./lib/server.mjs";

function arg(name, fallback) {
  const at = process.argv.indexOf(name);
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback;
}

const info = await startServer({
  port: Number(arg("--port", process.env.MAGPIE_KEY_USAGE_PORT || 3517)),
  source: arg("--source", ""),
  magpie: arg("--magpie", ""),
  dir: arg("--dir", ""),
  currency: arg("--currency", "auto"),
});
console.log(`[key-usage] listening on http://127.0.0.1:${info.port}/`);
