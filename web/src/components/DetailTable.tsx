import { Fragment, useState } from "react";
import { ChevronRight, ArrowDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Spark } from "@/charts/Spark";
import { useCtx } from "@/lib/context";
import { filterRows, rowLabel, sortRows, sparkValues } from "@/lib/model";
import { cn } from "@/lib/utils";
import { compact, full, money } from "@shared/format";
import { metricOf, totalTokens } from "@shared/metrics";
import { DIMS, WINDOWS, type Dim, type Row, type Totals, type Win } from "@shared/types";

export function DetailTable() {
  const { u, w, metric, prefs, setPrefs, color } = useCtx();
  const dim: Dim = prefs.dim ?? "key";
  const sortWin: Win = prefs.sortWin ?? "month";
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const rows = sortRows(filterRows(u.dimensions[dim], q), metric, sortWin);
  const max = Object.fromEntries(WINDOWS.map((win) => [win, Math.max(0, ...rows.map((r) => metricOf(r.windows[win], metric)))])) as Record<Win, number>;
  const tabs: Record<Dim, string> = { key: w.byKey, model: w.byModel, upstream: w.byUpstream, agent: w.byAgent };

  const toggle = (id: string) => {
    const next = new Set(all ? rows.map((r) => r.id) : open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setAll(false);
    setOpen(next);
  };

  return (
    <Card className="gap-3">
      <CardHeader className="flex flex-wrap items-center gap-2">
        <Tabs value={dim} onValueChange={(v) => { setOpen(new Set()); setAll(false); setPrefs({ dim: v as Dim }); }} className="mr-auto">
          <TabsList>
            {DIMS.map((d) => (
              <TabsTrigger key={d} value={d}>
                {tabs[d]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={w.search} className="h-8 w-44" />
        <Button variant="ghost" size="sm" onClick={() => { setAll(!all); setOpen(new Set()); }}>
          {all ? w.collapse : w.expand}
        </Button>
      </CardHeader>
      <CardContent>
        {dim === "key" && <p className="mb-2 text-xs text-muted-foreground">{w.keyNote}</p>}
        <Table className="table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead className="w-[30%]">{w.name}</TableHead>
              {WINDOWS.map((win) => (
                <TableHead key={win}>
                  <button type="button" onClick={() => setPrefs({ sortWin: win })} className={cn("inline-flex items-center gap-1", sortWin === win && "font-semibold text-foreground")}>
                    {w[win]}
                    {sortWin === win && <ArrowDown className="size-3" />}
                  </button>
                </TableHead>
              ))}
              <TableHead className="hidden w-[104px] md:table-cell">{w.last14}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const isOpen = all || open.has(r.id) || Boolean(r.forcedOpen);
              const kids = sortRows(r.children ?? [], metric, sortWin);
              const kmax = Object.fromEntries(WINDOWS.map((win) => [win, Math.max(0, ...kids.map((c) => metricOf(c.windows[win], metric)))])) as Record<Win, number>;
              const l = rowLabel(r, w);
              return (
                <Fragment key={r.id}>
                  <TableRow className="cursor-pointer" onClick={() => kids.length && toggle(r.id)}>
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-1.5">
                        <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90", !kids.length && "invisible")} />
                        <i className="h-2 w-2 shrink-0 rounded-full" style={{ background: color(dim, r.id) }} />
                        <div className="min-w-0" title={`${l.name}${l.sub ? `\n${l.sub}` : ""}`}>
                          <div className="truncate">{l.name}</div>
                          {l.sub && <div className="truncate text-[11px] text-muted-foreground">{l.sub}</div>}
                        </div>
                        {kids.length > 0 && (
                          <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                            {kids.length}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    {WINDOWS.map((win) => (
                      <TableCell key={win}>
                        <Cell t={r.windows[win]} max={max[win]} />
                      </TableCell>
                    ))}
                    <TableCell className="hidden md:table-cell">
                      <Spark values={sparkValues(u, dim, r.id, metric)} color={color(dim, r.id)} className="w-full" height={26} />
                    </TableCell>
                  </TableRow>
                  {isOpen &&
                    kids.map((c) => {
                      const cl = rowLabel(c as Row, w);
                      return (
                        <TableRow key={`${r.id}/${c.id}`} className="bg-muted/40 hover:bg-muted/60">
                          <TableCell className="pl-9">
                            <div className="min-w-0" title={`${cl.name}${cl.sub ? `\n${cl.sub}` : ""}`}>
                              <div className="truncate font-mono text-xs">{cl.name}</div>
                              {cl.sub && <div className="truncate text-[11px] text-muted-foreground">{cl.sub}</div>}
                            </div>
                          </TableCell>
                          {WINDOWS.map((win) => (
                            <TableCell key={win}>
                              <Cell t={c.windows[win]} max={kmax[win]} small />
                            </TableCell>
                          ))}
                          <TableCell className="hidden md:table-cell" />
                        </TableRow>
                      );
                    })}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
        {!rows.length && <p className="py-6 text-center text-sm text-muted-foreground">{u.dimensions[dim].length ? w.noMatch : w.empty}</p>}
      </CardContent>
    </Card>
  );
}

function Cell({ t, max, small }: { t: Totals; max: number; small?: boolean }) {
  const { w, f, metric, F } = useCtx();
  const v = metricOf(t, metric);
  if (!v && !t.calls) return <span className="text-muted-foreground">—</span>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="min-w-0">
          <div className={cn("tabular-nums", small ? "text-xs" : "font-medium")}>{F(v)}</div>
          {!small && (
            <div className="truncate text-[11px] text-muted-foreground tabular-nums">
              {metric === "calls" ? `${compact(totalTokens(t), f)} · ${money(t.cost, f)}` : metric === "cost" ? `${compact(totalTokens(t), f)} · ${w.calls(t.calls)}` : `${w.calls(t.calls)} · ${money(t.cost, f)}`}
            </div>
          )}
          <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-primary/15">
            <i className="block h-full rounded-full bg-primary" style={{ width: `${v && max ? Math.max(2, (v / max) * 100) : 0}%` }} />
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent className="grid gap-0.5 text-xs tabular-nums">
        <div className="font-medium">
          {w.m_total}: {full(totalTokens(t))}
        </div>
        <div>
          {w.input} {full(t.input)} · {w.output} {full(t.output)}
        </div>
        <div>
          {w.cacheRead} {full(t.cacheRead)} · {w.cacheWrite} {full(t.cacheWrite)}
        </div>
        <div>
          {w.calls(t.calls)}
          {t.errors ? ` · ${w.errors(t.errors)}` : ""} · {money(t.cost, f)}
          {t.unpriced ? ` (${w.unpriced(t.unpriced)})` : ""}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
