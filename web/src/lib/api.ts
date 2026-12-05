// Talking to the plugin's own service: the data, the page's saved choices
// and the CSV export. The token was rendered into the page by the service;
// paths are relative, so they work at 127.0.0.1:<port>/ and behind magpie
// web's proxy prefix alike.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Filter, LiveInfo, Prefs, RangeSpec, Usage, YearInfo } from "@shared/types";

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
// Live, it is read again every 15 seconds instead of every minute.
export function useUsage(range: RangeSpec | null, every = 60_000) {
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
    }, every);
    return () => clearInterval(id);
  }, [load, every]);

  return { data, error, loading, reload: () => load(true) };
}

// The range is not kept: every visit opens on today.
const unranged = ({ range: _r, rangeFrom: _f, rangeTo: _t, ...rest }: Prefs): Prefs => rest;

export async function getPrefs(): Promise<Prefs> {
  try {
    return unranged((await (await call("api/prefs")).json()) as Prefs);
  } catch {
    return {};
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function savePrefs(p: Prefs): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    void call("api/prefs", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(unranged(p)) }).catch(() => {});
  }, 400);
}

export async function exportCSV(dim: string, range: RangeSpec): Promise<string> {
  const res = await call(`api/export.csv?dim=${encodeURIComponent(dim)}&${rangeQuery(range)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.text()).replace(/^\uFEFF/, "");
}

// One range narrowed to a key and/or a model, for a printout.
export async function fetchUsage(range: RangeSpec, filter: Filter): Promise<Usage> {
  const q = new URLSearchParams(rangeQuery(range));
  if (filter.key) q.set("key", filter.key);
  if (filter.model) q.set("model", filter.model);
  const res = await call(`api/usage?${q}`);
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
  return body as Usage;
}

// A year of days, for the calendar and the badges; read again every 10 minutes.
export function useYear(): YearInfo | null {
  const [data, setData] = useState<YearInfo | null>(null);
  useEffect(() => {
    let gone = false;
    const get = async () => {
      try {
        const res = await call("api/year");
        if (res.ok && !gone) setData((await res.json()) as YearInfo);
      } catch {
        // the panels wait
      }
    };
    void get();
    const id = setInterval(() => !document.hidden && void get(), 600_000);
    return () => {
      gone = true;
      clearInterval(id);
    };
  }, []);
  return data;
}

// Today as it happens, every 5 seconds while on and seen.
export function useLive(on: boolean): LiveInfo | null {
  const [data, setData] = useState<LiveInfo | null>(null);
  useEffect(() => {
    if (!on) return;
    let gone = false;
    const get = async () => {
      try {
        const res = await call("api/live");
        if (res.ok && !gone) setData((await res.json()) as LiveInfo);
      } catch {
        // try again on the next tick
      }
    };
    void get();
    const id = setInterval(() => !document.hidden && void get(), 5_000);
    return () => {
      gone = true;
      clearInterval(id);
    };
  }, [on]);
  return on ? data : null;
}
