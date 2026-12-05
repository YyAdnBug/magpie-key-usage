// What the plugin's service answers at /api/usage, shared by the host part
// (src/) and the page (web/).

// The three fixed windows the cards and the table always show.
export const WINDOWS = ["today", "week", "month"] as const;
export type Win = (typeof WINDOWS)[number];
// ...and the range the reader picked, which every other panel follows.
export type WinKey = Win | "range";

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

// The ranges the reader can pick; "custom" takes two calendar days.
export const RANGE_PRESETS = ["today", "yesterday", "7d", "30d", "90d", "month", "lastMonth", "all", "custom"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];
export interface RangeSpec {
  preset: RangePreset;
  from?: string; // YYYY-MM-DD, custom only
  to?: string;
}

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

export type Windows = Record<WinKey, Totals>;

export interface Row {
  id: string;
  label: string;
  sub: string;
  kind: "key" | "none" | "model" | "account" | "api-key" | "provider" | "agent";
  last: string;
  windows: Windows;
  prev: Totals; // the span before the picked range
  children?: Row[];
}

// One array per value, a point each.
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

export interface Bucket {
  start: string; // ISO instant
  label: string; // the tooltip's heading
  tick: string; // the axis label, "" for none
}

// The picked range: its days, the span before it, and its series.
export interface RangeInfo {
  preset: RangePreset;
  fromDay: string;
  toDay: string;
  days: number; // calendar days in it
  from: string; // ISO: its first midnight
  end: string; // ISO: the midnight after its last day
  until: string; // ISO: where its calls stop (end, or now)
  prev: { fromDay: string; toDay: string; from: string; until: string } | null;
  granularity: "hour" | "day" | "week";
  step: number; // hours a point is (granularity hour), else 1
  buckets: Bucket[];
  nowIndex: number; // the point now falls in; buckets.length when it is past
  total: Series;
  prevTotal: Series | null; // the span before, point for point
  by: Record<Dim, Record<string, Series>>;
  heat: Series; // weekday (0 = Sunday) × hour
  recent: RecentCall[];
}

export interface Usage {
  generatedAt: string;
  now: string;
  timeZone: string;
  starts: Record<Win, string>;
  startDays: Record<Win, string>;
  monthEnd: string;
  monthDays: number;
  calls: number;
  totals: Windows;
  prev: Windows; // each window against the same span before it
  dimensions: Record<Dim, Row[]>;
  // for the cards' sparklines
  cards: {
    hourly: { start: string; hours: number; todayIndex: number; total: Series };
    daily: { days: string[]; total: Series };
  };
  range: RangeInfo;
  firstDay?: string; // the ledger's first day, once known
  source: { kind: "cli" | "ledger"; detail: string; fallback?: string[] };
  display: Display;
  version: string;
  stale?: boolean;
  refreshError?: string;
}

export interface Prefs {
  dim?: Dim;
  metric?: Metric;
  sortWin?: WinKey;
  range?: RangePreset;
  rangeFrom?: string;
  rangeTo?: string;
  trendBy?: "total" | "parts" | Dim;
  trendCum?: boolean;
  budget?: { tokens?: number; cost?: number };
  units?: "auto" | "zh" | "en";
}
