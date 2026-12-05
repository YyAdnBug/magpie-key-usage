// The range "for scale" — tokens as books, reading time and coffee — and
// the key leaderboard.
import { useState } from "react";
import { BookOpen, Clock, Coffee, Crown, Wallet, Globe, Keyboard, Library, MessageSquare, PenLine, Shuffle, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCtx } from "@/lib/context";
import { Spark } from "@/charts/Spark";
import { forScale, leaderboard, type BoardBy, type ScaleId, type Standing } from "@/lib/fun";
import { budgetUse } from "@/lib/tools";
import { delta, deltaText, prevName, rangeName, rowLabel } from "@/lib/model";
import { cn } from "@/lib/utils";
import { compact, full, money, pct } from "@shared/format";
import { totalTokens } from "@shared/metrics";

const Sub = ({ children }: { children: React.ReactNode }) => <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">· {children}</span>;

const ICONS: Record<ScaleId, LucideIcon> = { threeBody: BookOpen, reading: Clock, coffee: Coffee, theses: PenLine, redChamber: Library, wiki: Globe, typing: Keyboard, harry: BookOpen, posts: MessageSquare };
const SHOWN = 5;

export function FunFacts() {
  const { u, w, f } = useCtx();
  const [at, setAt] = useState(0);
  const all = forScale(u.totals.range, f, w).map(({ id, text }) => ({ text, Icon: ICONS[id] }));
  const n = all.length;
  const shown = n <= SHOWN ? all : Array.from({ length: SHOWN }, (_, i) => all[(at + i) % n]);
  return (
    <Card className="gap-2">
      <CardHeader className="flex items-center gap-2">
        <CardTitle className="mr-auto">
          {w.funFacts}
          <Sub>{rangeName(u, w)}</Sub>
        </CardTitle>
        {n > SHOWN && (
          <CardAction>
            <Button variant="ghost" size="sm" onClick={() => setAt((at + SHOWN) % n)}>
              <Shuffle />
              {w.shuffle}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="grid gap-2">
        {!n ? (
          <div className="py-6 text-center text-xs text-muted-foreground">{w.noCalls}</div>
        ) : (
          shown.map(({ text, Icon }) => (
            <div key={text} className="flex items-center gap-2.5 rounded-lg bg-muted/50 px-2.5 py-2 animate-in fade-in">
              <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                <Icon className="size-3.5" />
              </span>
              <span className="text-[12.5px] leading-snug">{text}</span>
            </div>
          ))
        )}
        <CardDescription className="text-[10.5px]">{w.funNote}</CardDescription>
      </CardContent>
    </Card>
  );
}

const MEDALS = ["bg-amber-400 text-amber-950", "bg-slate-300 text-slate-800", "bg-orange-300 text-orange-950"];

// The gateway keys ranked over the picked range: by tokens, calls or cost,
// each with its share, its change and its move against the span before.
export function KeyBoard() {
  const { u, w, f, color, prefs, setPrefs } = useCtx();
  const by: BoardBy = prefs.boardBy ?? "total";
  const setBy = (v: BoardBy) => setPrefs({ boardBy: v });
  const list = leaderboard(u, by);
  const show = (v: number) => (by === "cost" ? money(v, f) : by === "calls" || by === "errors" ? full(v) : compact(v, f));
  const name = (s: Standing) => rowLabel(s.row, w).name;
  const lead =
    by === "errors"
      ? list[0]?.value
        ? w.mostErrors(name(list[0]), list[0].value, pct(list[0].value / Math.max(1, list[0].row.windows.range.calls), 1))
        : list.length
          ? w.noErrors
          : ""
      : list.length >= 2 && list[1].value > 0
      ? w.leadBy(name(list[0]), list[0].value / list[1].value >= 1.95 ? `${(list[0].value / list[1].value).toFixed(1)}×` : pct((list[0].value - list[1].value) / list[1].value, 0))
      : list.length === 1
        ? w.onlyOne(name(list[0]))
        : "";
  return (
    <Card className="gap-2">
      <CardHeader className="flex flex-wrap items-center gap-2">
        <CardTitle className="mr-auto">
          {w.board}
          <Sub>{rangeName(u, w)}</Sub>
        </CardTitle>
        <CardAction>
          <ToggleGroup type="single" variant="outline" size="sm" value={by} onValueChange={(v) => v && setBy(v as BoardBy)}>
            <ToggleGroupItem value="total">{w.byTokens}</ToggleGroupItem>
            <ToggleGroupItem value="calls">{w.m_calls}</ToggleGroupItem>
            <ToggleGroupItem value="cost">{w.m_cost}</ToggleGroupItem>
            <ToggleGroupItem value="errors">{w.byErrors}</ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-1.5">
        {lead && (
          <div className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
            <Crown className="size-3.5 text-amber-500" />
            {lead}
          </div>
        )}
        {!list.length ? (
          <div className="py-6 text-center text-xs text-muted-foreground">{w.noCalls}</div>
        ) : (
          <ol className="max-h-[400px] overflow-auto pr-1">
            {list.map((s) => {
              const d = delta(s.value, s.prev);
              const move = s.prevRank == null ? null : s.prevRank - s.rank;
              const c = color("key", s.row.id);
              return (
                <li key={s.row.id} className="grid grid-cols-[26px_minmax(0,1fr)_92px] items-center gap-x-3 border-b py-2 last:border-0">
                  <span className={cn("grid size-6 place-items-center rounded-full text-[11px] font-bold", MEDALS[s.rank - 1] ?? "bg-muted text-muted-foreground")}>{s.rank}</span>
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <i className="size-2 shrink-0 rounded-full" style={{ background: c }} />
                      <span className="truncate text-[13px] font-semibold" title={s.row.id}>
                        {name(s)}
                      </span>
                      <span
                        title={s.prevRank == null ? w.rankNew : w.prevRank(s.prevRank)}
                        className={cn(
                          "shrink-0 rounded px-1 text-[10px] font-semibold tabular-nums",
                          move == null ? "bg-primary/15 text-primary" : move > 0 ? "bg-up/15 text-up" : move < 0 ? "bg-down/15 text-down" : "text-muted-foreground",
                        )}
                      >
                        {move == null ? w.rankNew : move > 0 ? `▲${move}` : move < 0 ? `▼${-move}` : "–"}
                      </span>
                      <b className="ml-auto shrink-0 text-[13px] font-semibold tabular-nums">{show(s.value)}</b>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                      <i className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(1.5, s.lead * 100)}%`, background: c }} />
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-2.5 text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        {w.ofAll} <b className="font-medium text-foreground">{pct(s.share, 1)}</b>
                      </span>
                      {by !== "calls" && <span>{w.calls(s.row.windows.range.calls)}</span>}
                      {by !== "errors" && (
                        <span className={cn(s.row.windows.range.errors > 0 && "text-destructive")}>
                          {w.errors(s.row.windows.range.errors)}
                          {s.row.windows.range.errors > 0 && s.row.windows.range.calls ? (w.lang === "zh" ? `（${pct(s.row.windows.range.errors / s.row.windows.range.calls, 1)}）` : ` (${pct(s.row.windows.range.errors / s.row.windows.range.calls, 1)})`) : ""}
                        </span>
                      )}
                      {by === "errors" && <span>{w.errorRateShort} {pct(s.row.windows.range.calls ? s.row.windows.range.errors / s.row.windows.range.calls : 0, 1)}</span>}
                      {by !== "cost" && <span>{money(s.row.windows.range.cost, f)}</span>}
                      {by !== "total" && <span>{compact(totalTokens(s.row.windows.range), f)} Token</span>}
                      <span>
                        {w.cacheHit} {pct(s.hit, 0)}
                      </span>
                      {s.topModel && (
                        <span className="min-w-0 truncate font-mono">
                          {s.topModel}
                          {s.models > 1 ? ` +${s.models - 1}` : ""}
                        </span>
                      )}
                    </div>
                    <BudgetLine row={s.row} />
                  </div>
                  <div className="grid justify-items-end gap-0.5">
                    <Spark values={s.series} color={by === "errors" ? "var(--destructive)" : c} className="w-full" height={24} />
                    <span className={cn("text-[10.5px] font-medium tabular-nums", d?.kind === "up" && "text-up", d?.kind === "down" && "text-down", d?.kind === "new" && "text-primary")} title={prevName(u, w)}>
                      {u.range.prev ? deltaText(d, w) || "—" : ""}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

// A key's month against its budget, when it has one.
function BudgetLine({ row }: { row: Standing["row"] }) {
  const { u, w, f, prefs } = useCtx();
  const b = prefs.keyBudgets?.[row.id];
  if (!b) return null;
  const { used, pace } = budgetUse(u, row, b);
  const t = row.windows.month;
  const parts = [b.tokens ? `${compact(totalTokens(t), f)} / ${compact(b.tokens, f)}` : "", b.cost ? `${money(t.cost, f)} / ${money(b.cost, f)}` : ""].filter(Boolean).join(" · ");
  return (
    <div className="mt-1 flex items-center gap-2 text-[10.5px] text-muted-foreground tabular-nums">
      <Wallet className="size-3 shrink-0" />
      <div className="h-1 w-24 shrink-0 overflow-hidden rounded-full bg-muted">
        <i className={cn("block h-full rounded-full", used >= 1 ? "bg-destructive" : used >= 0.8 || pace >= 1.1 ? "bg-up" : "bg-down")} style={{ width: `${Math.min(100, used * 100)}%` }} />
      </div>
      <span className={cn(used >= 1 && "font-semibold text-destructive", used >= 0.8 && used < 1 && "text-up")}>
        {w.budgetMonthUsed} {pct(used, 0)}
      </span>
      <span className="truncate">{parts}</span>
    </div>
  );
}
