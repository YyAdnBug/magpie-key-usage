// Talking to the plugin's own service: the data, the page's saved choices
// and the CSV export. The token was rendered into the page by the service;
// paths are relative, so they work at 127.0.0.1:<port>/ and behind magpie
// web's proxy prefix alike.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Prefs, RangeSpec, Usage } from "@shared/types";

const meta = (n: string) => document.querySelector<HTMLMetaElement>(`meta[name="${n}"]`)?.content || "";
export const TOKEN = meta("key-usage-token");
export const BOOT_LANG = meta("key-usage-lang") || navigator.language || "en";

function call(path: string, init: RequestInit = {}) {
  return fetch(path, { ...init, cache: "no-store", headers: { "x-key-usage-token": TOKEN, ...(init.headers || {}) } });
}

export function rangeQuery(r: RangeSpec | null): string {
  if (!r) return "";
  const q = new URLSearchParams({ range: r.preset });
  if (r.preset === "custom" && r.from && r.to) {
    q.set("from", r.from);
    q.set("to", r.to);
  }
  return q.toString();
}

// The data for a range; `null` waits (the saved choice is not read yet).
export function useUsage(range: RangeSpec | null) {
  const [data, setData] = useState<Usage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const q = rangeQuery(range);

  const load = useCallback(async (fresh = false) => {
    if (!q) return;
    const mine = ++seq.current;
    setLoading(true);
    try {
      const res = await call(`api/usage?${q}${fresh ? "&fresh=1" : ""}`);
      const body = await res.json();
      if (mine !== seq.current) return; // a newer range was asked meanwhile
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      setData(body as Usage);
      setError(body.refreshError || "");
      if (body.stale) setTimeout(() => void load(false), 1500);
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message);
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }, [q]);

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

export async function exportCSV(dim: string, range: RangeSpec): Promise<string> {
  const res = await call(`api/export.csv?dim=${encodeURIComponent(dim)}&${rangeQuery(range)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.text()).replace(/^\uFEFF/, "");
}
