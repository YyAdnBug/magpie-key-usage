// Ways to save over the picked range, and how the upstream accounts and
// models are holding up: their errors, and the calls that failed.
import { Cpu, Database, PiggyBank } from "lucide-react";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Spark } from "@/charts/Spark";
import { useCtx } from "@/lib/context";
import { labelOf, rangeName, rowLabel } from "@/lib/model";
import { savings } from "@/lib/tools";
import { cn } from "@/lib/utils";
import { money, pct } from "@shared/format";
import { md } from "@shared/zone";

const Sub = ({ children }: { children: React.ReactNode }) => <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">· {children}</span>;

export function SavingsPanel() {
  const { u, w, f } = useCtx();
  const list = savings(u, f, w);
  const total = list.reduce((a, s) => a + s.save, 0);
  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle>
          {w.savings}
          <Sub>{rangeName(u, w)}</Sub>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-2">
        {!list.length ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center text-xs text-muted-foreground">
            <PiggyBank className="size-6 opacity-60" />
            {w.savingsNone}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 rounded-lg bg-down/10 px-3 py-2 text-down">
              <PiggyBank className="size-4" />
              <span className="text-sm font-semibold">{w.savingsUpTo(money(total, f))}</span>
            </div>
            <ul className="grid max-h-[300px] gap-1.5 overflow-auto">
              {list.map((s) => {
                const Icon = s.kind === "model" ? Cpu : Database;
                return (
                  <li key={s.id} className="flex items-start gap-2.5 rounded-lg border px-2.5 py-2">
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                      <Icon className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 text-[12px] leading-snug">{s.text}</span>
                    <b className="shrink-0 text-[12px] font-semibold text-down tabular-nums">−{money(s.save, f)}</b>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <CardDescription className="text-[10.5px]">{w.savingsNote}</CardDescription>
      </CardContent>
    </Card>
  );
}

const rateTone = (r: number) => (r >= 0.1 ? "text-destructive" : r >= 0.02 ? "text-up" : "text-down");
const dotTone = (r: number) => (r >= 0.1 ? "bg-destructive" : r >= 0.02 ? "bg-up" : "bg-down");

export function HealthPanel() {
  const { u, w, prefs, setPrefs } = useCtx();
  const dim = prefs.healthBy ?? "upstream";
  const rows = u.dimensions[dim]
    .filter((r) => r.windows.range.calls > 0)
    .map((r) => ({ r, rate: r.windows.range.errors / r.windows.range.calls }))
    .sort((a, b) => b.rate - a.rate || b.r.windows.range.calls - a.r.windows.range.calls);
  const upto = Math.min(u.range.buckets.length, u.range.nowIndex + 1);
  const failed = u.range.highlights?.failed ?? [];
  const zone = u.timeZone;
  const today = u.startDays.today;
  const when = (iso: string) => {
    const d = new Date(iso);
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(d);
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(d);
    return day === today ? time : `${md(day)} ${time}`;
  };
  return (
    <Card className="gap-2">
      <CardHeader className="flex flex-wrap items-center gap-2">
        <CardTitle className="mr-auto">
          {w.healthPanel}
          <Sub>{rangeName(u, w)}</Sub>
        </CardTitle>
        <CardAction>
          <ToggleGroup type="single" variant="outline" size="sm" value={dim} onValueChange={(v) => v && setPrefs({ healthBy: v as "upstream" | "model" })}>
            <ToggleGroupItem value="upstream">{w.byUpstream}</ToggleGroupItem>
            <ToggleGroupItem value="model">{w.byModel}</ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="max-h-[300px] overflow-auto">
          <div className="sticky top-0 grid grid-cols-[minmax(0,1fr)_52px_44px_56px_64px] gap-2 border-b bg-card pb-1 text-[11px] text-muted-foreground">
            <span>{w.name}</span>
            <span className="text-right">{w.m_calls}</span>
            <span className="text-right">{w.fail}</span>
            <span className="text-right">{w.errorRateShort}</span>
            <span />
          </div>
          {!rows.length && <div className="py-6 text-center text-xs text-muted-foreground">{w.noCalls}</div>}
          {rows.map(({ r, rate }) => {
            const s = u.range.by[dim][r.id];
            const errs = (s?.errors ?? []).slice(0, upto);
            const label = rowLabel(r, w);
            return (
              <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_52px_44px_56px_64px] items-center gap-2 border-b py-1.5 text-[11.5px] last:border-0">
                <span className="flex min-w-0 items-center gap-1.5">
                  <i className={cn("size-2 shrink-0 rounded-full", dotTone(rate))} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{label.name}</span>
                    {label.sub && <span className="block truncate text-[10.5px] text-muted-foreground">{label.sub}</span>}
                  </span>
                </span>
                <span className="text-right tabular-nums">{r.windows.range.calls.toLocaleString("en-US")}</span>
                <span className="text-right tabular-nums">{r.windows.range.errors}</span>
                <b className={cn("text-right font-semibold tabular-nums", rateTone(rate))}>{pct(rate, rate && rate < 0.01 ? 2 : 1)}</b>
                <Spark values={errs} color="var(--destructive)" className="w-full" height={18} />
              </div>
            );
          })}
        </div>
        <div className="min-w-0">
          <div className="mb-1 text-[11px] font-semibold text-muted-foreground">{w.failedCalls}</div>
          {!failed.length ? (
            <div className="py-6 text-center text-xs text-muted-foreground">{w.noFailures}</div>
          ) : (
            <ul className="grid max-h-[276px] gap-px overflow-auto text-[11.5px]">
              {failed.map((c, i) => (
                <li key={`${c.t}${i}`} className="grid grid-cols-[64px_minmax(0,1fr)] gap-2 rounded px-1 py-1 hover:bg-muted/60">
                  <span className="text-muted-foreground tabular-nums">{when(c.t)}</span>
                  <span className="min-w-0">
                    <span className="block truncate">
                      <span className="font-medium">{c.key === "none" ? w.noKey : c.keyName || c.key}</span>
                      <span className="text-muted-foreground"> · {labelOf(u, "model", c.model, w)}</span>
                    </span>
                    <span className="block truncate text-[10.5px] text-muted-foreground">{c.upstreamName}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
