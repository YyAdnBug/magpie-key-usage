// The share donut, the token mix, the time-of-day heatmap and the insights.
import { useState } from "react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Donut } from "@/charts/Donut";
import { Heatmap } from "@/charts/Heatmap";
import { OTHER } from "@/charts/common";
import { PART_COLORS, useCtx } from "@/lib/context";
import { insights, shareItems } from "@/lib/model";
import { cn } from "@/lib/utils";
import { compact, full, pct } from "@shared/format";
import { cacheHitRate, seriesOf, totalTokens } from "@shared/metrics";
import type { Win } from "@shared/types";

export function SharePanel() {
  const { u, w, metric, F, color } = useCtx();
  const [dim, setDim] = useState<"key" | "model">("key");
  const [win, setWin] = useState<Win>("month");
  const items = shareItems(u, dim, win, metric, w).map((s) => ({ ...s, color: s.other ? OTHER : color(dim, s.id) }));
  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-wrap items-center gap-2">
        <CardTitle className="mr-auto">{w.share}</CardTitle>
        <CardAction className="flex flex-wrap gap-2">
          <ToggleGroup type="single" variant="outline" size="sm" value={dim} onValueChange={(v) => v && setDim(v as "key" | "model")}>
            <ToggleGroupItem value="key">{w.shareKey}</ToggleGroupItem>
            <ToggleGroupItem value="model">{w.shareModel}</ToggleGroupItem>
          </ToggleGroup>
          <ToggleGroup type="single" variant="outline" size="sm" value={win} onValueChange={(v) => v && setWin(v as Win)}>
            <ToggleGroupItem value="today">{w.today}</ToggleGroupItem>
            <ToggleGroupItem value="week">{w.week}</ToggleGroupItem>
            <ToggleGroupItem value="month">{w.month}</ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent>
        <Donut items={items} format={(v) => F(v)} center={`${w[win]} · ${w[`m_${metric}` as const]}`} empty={w.noData} />
      </CardContent>
    </Card>
  );
}

// The four parts of the total, for one window: big numbers and shares.
export function MixPanel() {
  const { u, w, f } = useCtx();
  const [win, setWin] = useState<Win>("month");
  const t = u.totals[win];
  const total = totalTokens(t);
  const parts = [
    { id: "cacheRead", name: w.cacheRead, value: t.cacheRead, color: PART_COLORS.cacheRead },
    { id: "input", name: w.input, value: t.input, color: PART_COLORS.input },
    { id: "output", name: w.output, value: t.output, color: PART_COLORS.output },
    { id: "cacheWrite", name: w.cacheWrite, value: t.cacheWrite, color: PART_COLORS.cacheWrite },
  ];
  const hit = cacheHitRate(t);
  // the last 14 days, each day's mix as stacked columns
  const D = u.daily;
  const n = Math.min(14, D.days.length);
  const cols = D.days.slice(-n).map((day, k) => {
    const i = D.days.length - n + k;
    return { day, parts: parts.map((p) => ({ ...p, value: seriesOf(D.total, p.id as "input")[i] })) };
  });
  const colMax = Math.max(1, ...cols.map((c) => c.parts.reduce((a, p) => a + p.value, 0)));

  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <CardTitle>{w.mix}</CardTitle>
          <CardDescription className="mt-1 text-xs">{w.mixHint}</CardDescription>
        </div>
        <CardAction>
          <ToggleGroup type="single" variant="outline" size="sm" value={win} onValueChange={(v) => v && setWin(v as Win)}>
            <ToggleGroupItem value="today">{w.today}</ToggleGroupItem>
            <ToggleGroupItem value="week">{w.week}</ToggleGroupItem>
            <ToggleGroupItem value="month">{w.month}</ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {parts.map((p) => (
            <div key={p.id} className="rounded-lg border p-2.5" title={`${full(p.value)} Token`}>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <i className="h-2 w-2 rounded-[2px]" style={{ background: p.color }} />
                {p.name}
              </div>
              <div className="mt-0.5 text-lg font-semibold tabular-nums">{compact(p.value, f)}</div>
              <div className="text-xs text-muted-foreground tabular-nums">{total ? pct(p.value / total) : "—"}</div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {w.total} <b className="text-foreground tabular-nums">{compact(total, f)}</b> · {w.m_io} <b className="text-foreground tabular-nums">{compact(t.input + t.output, f)}</b>
          </span>
          <span>
            {w.cacheHit} <b className="text-foreground tabular-nums">{pct(hit)}</b>
          </span>
        </div>
        <div>
          <div className="flex h-24 items-end gap-1">
            {cols.map((c) => {
              const sum = c.parts.reduce((a, p) => a + p.value, 0);
              return (
                <div key={c.day} className="flex h-full flex-1 flex-col justify-end" title={`${c.day}\n${c.parts.map((p) => `${p.name}: ${compact(p.value, f)}`).join("\n")}`}>
                  <div className="flex w-full flex-col-reverse overflow-hidden rounded-t-[3px]" style={{ height: `${(sum / colMax) * 100}%`, minHeight: sum ? 2 : 0 }}>
                    {c.parts.map((p) => (
                      <i key={p.id} className="block w-full" style={{ height: `${sum ? (p.value / sum) * 100 : 0}%`, background: p.color }} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex justify-between text-[10.5px] text-muted-foreground">
            <span>{cols[0]?.day.slice(5)}</span>
            <span>{cols.at(-1)?.day.slice(5)}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function HeatPanel() {
  const { u, w, metric, F } = useCtx();
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>
          {w.heat} <span className="text-xs font-normal text-muted-foreground">· {w.heatSub}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Heatmap values={seriesOf(u.heat, metric)} days={w.heatDays} format={(v) => F(v)} label={(row, h) => `${w.heatDays[row]} ${String(h).padStart(2, "0")}:00`} />
      </CardContent>
    </Card>
  );
}

export function InsightsPanel() {
  const { u, w, metric, f } = useCtx();
  const list = insights(u, metric, f, w);
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold">{w.insights}</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {list.map((it) => (
          <Card key={it.id} className="gap-0 py-0">
            <CardContent className="p-3">
              <div className="truncate text-xs text-muted-foreground">{it.label}</div>
              <div className={cn("mt-0.5 truncate text-[15px] font-semibold", it.tone === "up" && "text-up", it.tone === "down" && "text-destructive")} title={it.value}>
                {it.value}
              </div>
              {it.sub && <div className="truncate text-xs text-muted-foreground tabular-nums">{it.sub}</div>}
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
