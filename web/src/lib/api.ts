// Talking to the plugin's own service: the data, the page's saved choices
// and the CSV export. The token was rendered into the page by the service;
// paths are relative, so they work at 127.0.0.1:<port>/ and behind magpie
// web's proxy prefix alike.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Prefs, Usage } from "@shared/types";

const meta = (n: string) => document.querySelector<HTMLMetaElement>(`meta[name="${n}"]`)?.content || "";
export const TOKEN = meta("key-usage-token");
export const BOOT_LANG = meta("key-usage-lang") || navigator.language || "en";

function call(path: string, init: RequestInit = {}) {
  return fetch(path, { ...init, cache: "no-store", headers: { "x-key-usage-token": TOKEN, ...(init.headers || {}) } });
}

export function useUsage() {
  const [data, setData] = useState<Usage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);

  const load = useCallback(async (fresh = false) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const res = await call(`api/usage${fresh ? "?fresh=1" : ""}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      setData(body as Usage);
      setError(body.refreshError || "");
      if (body.stale) setTimeout(() => void load(false), 1500);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
    const id = setInterval(() => {
      if (!document.hidden) void load(false);
    }, 60_000);
    return () => clearInterval(id);
  }, [load]);

  return { data, error, loading, reload: () => load(true) };
}

export async function getPrefs(): Promise<Prefs> {
  try {
    return (await (await call("api/prefs")).json()) as Prefs;
  } catch {
    return {};
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function savePrefs(p: Prefs): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    void call("api/prefs", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(p) }).catch(() => {});
  }, 400);
}

export async function exportCSV(dim: string): Promise<string> {
  const res = await call(`api/export.csv?dim=${encodeURIComponent(dim)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.text()).replace(/^\uFEFF/, "");
}
