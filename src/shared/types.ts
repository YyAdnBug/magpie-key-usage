// What the plugin's service answers at /api/usage, shared by the host part
// (src/) and the page (web/).

export const WINDOWS = ["today", "week", "month"] as const;
export type Win = (typeof WINDOWS)[number];

export const DIMS = ["key", "model", "upstream", "agent"] as const;
export type Dim = (typeof DIMS)[number];

// What a chart or a table cell can show.
//   total   every token the model read or wrote: input + output + cache
//           read + cache write. Each is billed (cache reads cheaper); usage
//           tools such as ccusage total tokens this way.
//   io      input + output, no cache: the number Magpie's own Usage page
//           and `magpie usage` lead with ("5.1M tokens")
export const METRICS = ["total", "io", "calls", "cost"] as const;
export type Metric = (typeof METRICS)[number];

// The four parts every token count is made of.
export const PARTS = ["input", "output", "cacheRead", "cacheWrite"] as const;
export type Part = (typeof PARTS)[number];

export interface Totals {
  calls: number;
  errors: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning: number;
  cost: number;
  unpriced: number;
}

export type Windows = Record<Win, Totals>;

export interface Row {
  id: string;
  label: string;
  sub: string;
  kind: "key" | "none" | "model" | "account" | "api-key" | "provider" | "agent";
  last: string;
  windows: Windows;
  children?: Row[];
}

// One array per series value, a point each.
export interface Series {
  calls: number[];
  errors: number[];
  input: number[];
  output: number[];
  cacheRead: number[];
  cacheWrite: number[];
  cost: number[];
}

export interface RecentCall {
  t: string;
  key: string;
  keyName: string;
  model: string;
  upstreamName: string;
  agent: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  cost: number | null;
  failed: boolean;
  handedOn: boolean;
}

// How Magpie itself is set to show numbers (Settings › General).
export interface Display {
  lang: string; // "zh", "en", "zh-TW", "ja", "de"
  currency: "usd" | "cny";
  rate: number; // CNY per USD when currency is cny, else 1
  chineseUnits: boolean; // 万 / 亿 instead of K / M / B
  timeZone: string; // IANA zone the days are counted in
  from: { units: string; currency: string; timeZone: string }; // where each came from
}

export interface Usage {
  generatedAt: string;
  now: string;
  timeZone: string;
  // the start of each window, and the span before each it is compared with
  starts: Record<Win, string>;
  startDays: Record<Win | "prevMonth" | "days30", string>;
  monthEnd: string;
  monthDays: number;
  prevRanges: Record<Win, [string, string]>;
  calls: number;
  totals: Windows;
  prev: Windows;
  dimensions: Record<Dim, Row[]>;
  daily: { days: string[]; total: Series } & Record<Dim, Record<string, Series>>;
  hourly: { start: string; hours: number; todayIndex: number; total: Series } & Record<Dim, Record<string, Series>>;
  heat: Series & { from: string };
  recent: RecentCall[];
  source: { kind: "cli" | "ledger"; detail: string; fallback?: string[] };
  display: Display;
  version: string;
  stale?: boolean;
  refreshError?: string;
}

export interface Prefs {
  dim?: Dim;
  metric?: Metric;
  sortWin?: Win;
  trendRange?: "24h" | "7d" | "30d" | "month";
  trendBy?: "total" | Dim | "parts";
  budget?: { tokens?: number; cost?: number };
  units?: "auto" | "zh" | "en";
}
