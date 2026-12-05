import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LineChart } from "@/charts/LineChart";
import { OTHER } from "@/charts/common";
import { PART_COLORS, useCtx } from "@/lib/context";
import { trendModel, type Range, type SplitBy } from "@/lib/model";
import { isTokenMetric } from "@shared/metrics";

export function TrendPanel() {
  const { u, w, metric, prefs, setPrefs, F, color } = useCtx();
  const range: Range = prefs.trendRange ?? "7d";
  let by: SplitBy = prefs.trendBy ?? "total";
  if (by === "parts" && !isTokenMetric(metric)) by = "total";
  const m = trendModel(u, { range, by, metric, w, budget: prefs.budget });

  const series = m.series.map((s) => ({
    ...s,
    color:
      s.role === "part"
        ? PART_COLORS[s.id as keyof typeof PART_COLORS]
        : by === "total" || by === "parts"
          ? s.role === "total"
            ? "var(--primary)"
            : s.role === "forecast"
              ? "var(--chart-3)"
              : "var(--chart-other)"
          : s.other
            ? OTHER
            : color(by, s.id),
  }));

  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-wrap items-center gap-2">
        <CardTitle className="mr-auto">{w.trend}</CardTitle>
        <CardAction className="flex flex-wrap items-center gap-2">
          <ToggleGroup type="single" variant="outline" size="sm" value={range} onValueChange={(v) => v && setPrefs({ trendRange: v as Range })}>
            <ToggleGroupItem value="24h">{w.r24h}</ToggleGroupItem>
            <ToggleGroupItem value="7d">{w.r7d}</ToggleGroupItem>
            <ToggleGroupItem value="30d">{w.r30d}</ToggleGroupItem>
            <ToggleGroupItem value="month">{w.rMonth}</ToggleGroupItem>
          </ToggleGroup>
          <span className="text-xs text-muted-foreground">{w.splitBy}</span>
          <Select value={by} onValueChange={(v) => setPrefs({ trendBy: v as SplitBy })}>
            <SelectTrigger size="sm" className="w-[132px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="total">{w.total}</SelectItem>
              {isTokenMetric(metric) && <SelectItem value="parts">{w.byParts}</SelectItem>}
              <SelectItem value="key">{w.byKey}</SelectItem>
              <SelectItem value="model">{w.byModel}</SelectItem>
              <SelectItem value="upstream">{w.byUpstream}</SelectItem>
              <SelectItem value="agent">{w.byAgent}</SelectItem>
            </SelectContent>
          </Select>
        </CardAction>
      </CardHeader>
      <CardContent>
        <LineChart
          {...m}
          series={series}
          guides={m.guides.map((g) => ({ ...g, color: "var(--destructive)" }))}
          format={F}
          height={250}
          totalName={w.total}
          empty={w.noData}
          resetKey={`${range}|${by}|${metric}`}
        />
      </CardContent>
    </Card>
  );
}
