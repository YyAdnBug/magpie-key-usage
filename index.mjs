// Magpie's plugin host (Bun) loads this as an OpenCode v1 plugin and calls
// `server` with the plugin's options; the page's local service runs inside
// that host, so it stops when Magpie stops the plugin.
import { startServer } from "./lib/server.mjs";

let started = null;
let startedKey = "";

export default {
  id: "magpie-key-usage",
  server: async (_input, options = {}) => {
    const opts = {
      port: Number(options?.port) || 3517,
      magpie: typeof options?.magpie === "string" ? options.magpie : "",
      dir: typeof options?.dir === "string" ? options.dir : "",
      currency: typeof options?.currency === "string" ? options.currency : "auto",
      allowHosts: typeof options?.allowHosts === "string" ? options.allowHosts : "",
      trustProxy: options?.trustProxy !== false,
    };
    const key = JSON.stringify(opts);
    if (!started || startedKey !== key) {
      startedKey = key;
      started = startServer(opts).catch((error) => {
        started = null;
        console.error(`[key-usage] ${error?.message || error}`);
        throw error;
      });
    }
    // Never hold up Magpie's plugin load for long: the launcher retries.
    await Promise.race([started.catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
    return {};
  },
};
