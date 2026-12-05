// The range "for scale" — tokens as books, reading time and coffee — and
// its hall of fame: the dearest and the biggest calls.
import { useState } from "react";
import { BookOpen, Clock, Coffee, Globe, Keyboard, Library, MessageSquare, PenLine, Shuffle, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCtx } from "@/lib/context";
import { forScale, type ScaleId } from "@/lib/fun";
import { labelOf, rangeName } from "@/lib/model";
import { cn } from "@/lib/utils";
import { compact, money } from "@shared/format";
import type { RecentCall } from "@shared/types";
import { md } from "@shared/zone";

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

export function HallOfFame() {
  const { u, w, f, color } = useCtx();
  const [by, setBy] = useState<"cost" | "tokens">("cost");
  const h = u.range.highlights;
  const list: RecentCall[] = (by === "cost" ? h?.topCost : h?.topTokens) ?? [];
  const zone = u.timeZone;
  const when = (iso: string) => {
    const d = new Date(iso);
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(d);
    return `${md(day)} ${new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit" }).format(d)}`;
  };
  return (
    <Card className="gap-2">
      <CardHeader className="flex flex-wrap items-center gap-2">
        <CardTitle className="mr-auto">
          {w.topCalls}
          <Sub>{rangeName(u, w)}</Sub>
        </CardTitle>
        <CardAction>
          <ToggleGroup type="single" variant="outline" size="sm" value={by} onValueChange={(v) => v && setBy(v as "cost" | "tokens")}>
            <ToggleGroupItem value="cost">{w.topByCost}</ToggleGroupItem>
            <ToggleGroupItem value="tokens">{w.topByTokens}</ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent>
        {!list.length ? (
          <div className="py-6 text-center text-xs text-muted-foreground">{w.noCalls}</div>
        ) : (
          <Table className="table-fixed text-[11.5px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[34px]">#</TableHead>
                <TableHead className="w-[86px]">{w.time}</TableHead>
                <TableHead>{w.key}</TableHead>
                <TableHead className="hidden w-[30%] sm:table-cell">{w.model}</TableHead>
                <TableHead className="w-[64px] text-right">{w.tokens}</TableHead>
                <TableHead className="w-[64px] text-right">{w.cost}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((c, i) => (
                <TableRow key={`${c.t}${i}`}>
                  <TableCell>
                    <span className={cn("grid size-5 place-items-center rounded-full text-[10px] font-bold", MEDALS[i] ?? "bg-muted text-muted-foreground")}>{i + 1}</span>
                  </TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">{when(c.t)}</TableCell>
                  <TableCell className="truncate">
                    <i className="mr-1.5 inline-block size-2 rounded-full align-middle" style={{ background: color("key", c.key) }} />
                    {c.key === "none" ? w.noKey : c.keyName || c.key}
                  </TableCell>
                  <TableCell className="hidden truncate font-mono text-muted-foreground sm:table-cell">{labelOf(u, "model", c.model, w)}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", by === "tokens" && "font-semibold")}>{compact(c.input + c.output + c.cacheRead + c.cacheWrite, f)}</TableCell>
                  <TableCell className={cn("text-right tabular-nums", by === "cost" && "font-semibold")}>{c.cost == null ? "—" : money(c.cost, f)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
