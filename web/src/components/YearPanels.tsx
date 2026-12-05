// The year behind the range: a calendar of 53 weeks with the streaks, and
// the badges it has earned. Both read /api/year, not the picked range.
import { useState } from "react";
import { Banknote, CalendarCheck, CalendarHeart, Crown, Database, Fish, Flame, Gem, Layers, Lock, Moon, ShieldCheck, Sofa, Sparkle, Sunrise, Trophy, Users, Zap, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCtx } from "@/lib/context";
import { badges } from "@/lib/fun";
import { cn } from "@/lib/utils";
import { seriesOf } from "@shared/metrics";
import { md } from "@shared/zone";

const Sub = ({ children }: { children: React.ReactNode }) => <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">· {children}</span>;
const LEVELS = [0.22, 0.45, 0.7, 1];

export function CalendarPanel() {
  const { w, F, metric, year } = useCtx();
  const [on, setOn] = useState<number | null>(null);
  if (!year) return <Skeleton className="h-[230px] rounded-xl" />;
  const v = seriesOf(year.total, metric);
  const max = Math.max(0, ...v);
  const s = year.stats;
  const weeks = Math.ceil(year.days.length / 7);
  // a month's name over the column where it starts
  const months: string[] = [];
  for (let c = 0; c < weeks; c += 1) {
    const k = year.days[c * 7];
    const prev = c ? year.days[(c - 1) * 7] : "";
    months.push(!prev || k.slice(5, 7) !== prev.slice(5, 7) ? (w.lang === "zh" ? `${Number(k.slice(5, 7))}月` : new Date(`${k}T12:00:00Z`).toLocaleString("en", { month: "short", timeZone: "UTC" })) : "");
  }
  const stats = [
    { label: w.streakNow, value: w.nDays(s.current), hot: s.current >= 3 },
    { label: w.streakBest, value: w.nDays(s.streak) },
    { label: w.activeDays, value: `${s.activeDays} / ${year.days.length}` },
    { label: w.busiestDay, value: s.busiest ? `${md(s.busiest.day)} · ${F(v[year.days.indexOf(s.busiest.day)] ?? 0)}` : "—" },
  ];
  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle>
          {w.calendar}
          <Sub>{w.calendarSub}</Sub>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stats.map((x) => (
            <div key={x.label} className="rounded-lg border px-2.5 py-1.5">
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                {x.hot && <Flame className="size-3 text-up" />}
                {x.label}
              </div>
              <div className="truncate text-sm font-semibold tabular-nums">{x.value}</div>
            </div>
          ))}
        </div>
        <div className="overflow-x-auto pb-1">
          <div className="grid min-w-[560px] gap-[3px]" style={{ gridTemplateColumns: `22px repeat(${weeks}, minmax(0, 1fr))` }}>
            <div />
            {months.map((m, c) => (
              <div key={c} className="h-3 overflow-visible text-[9.5px] leading-3 whitespace-nowrap text-muted-foreground">
                {m}
              </div>
            ))}
            {Array.from({ length: 7 }, (_, row) => (
              <Row key={row} name={row % 2 === 0 ? w.heatDays[row] : ""}>
                {Array.from({ length: weeks }, (_, c) => {
                  const i = c * 7 + row;
                  if (i >= year.days.length) return <div key={c} />;
                  const x = v[i] || 0;
                  const lvl = x > 0 && max > 0 ? Math.min(3, Math.floor(Math.sqrt(x / max) * 4)) : -1;
                  return (
                    <div
                      key={c}
                      onPointerEnter={() => setOn(i)}
                      onPointerLeave={() => setOn(null)}
                      className={cn("aspect-square w-full overflow-hidden rounded-[3px] bg-muted hover:outline hover:outline-1 hover:outline-foreground", i === year.days.length - 1 && "outline outline-1 outline-primary/60")}
                    >
                      {lvl >= 0 && <i className="block size-full bg-primary" style={{ opacity: LEVELS[lvl] }} />}
                    </div>
                  );
                })}
              </Row>
            ))}
          </div>
        </div>
        <div className="flex h-4 items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span className="truncate tabular-nums">{on != null ? `${year.days[on]} · ${F(v[on] || 0)} · ${w.calls(year.total.calls[on] || 0)}` : `${w[`m_${metric}` as const]} ${F(v.reduce((a, b) => a + b, 0))}`}</span>
          <span className="flex shrink-0 items-center gap-1">
            {w.less}
            <i className="size-2.5 rounded-[2px] bg-muted" />
            {LEVELS.map((o) => (
              <i key={o} className="size-2.5 rounded-[2px] bg-primary" style={{ opacity: o }} />
            ))}
            {w.more2}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function Row({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <>
      <div className="self-center text-[9.5px] leading-none text-muted-foreground">{name}</div>
      {children}
    </>
  );
}

const ICONS: Record<string, LucideIcon> = {
  week: CalendarCheck,
  month: CalendarHeart,
  m1: Sparkle,
  m100: Trophy,
  b1: Crown,
  cache: Database,
  owl: Moon,
  bird: Sunrise,
  marathon: Zap,
  whale: Fish,
  collector: Layers,
  team: Users,
  weekend: Sofa,
  clean: ShieldCheck,
  spender: Banknote,
};
const TINTS = ["bg-amber-400/20 text-amber-600 dark:text-amber-300", "bg-violet-400/20 text-violet-600 dark:text-violet-300", "bg-emerald-400/20 text-emerald-600 dark:text-emerald-300", "bg-sky-400/20 text-sky-600 dark:text-sky-300", "bg-rose-400/20 text-rose-600 dark:text-rose-300"];

export function BadgesPanel() {
  const { w, f, year } = useCtx();
  if (!year) return <Skeleton className="h-[230px] rounded-xl" />;
  const list = badges(year.stats, w, f);
  const got = list.filter((b) => b.got).length;
  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle>
          {w.badges}
          <Sub>{w.badgesGot(got, list.length)}</Sub>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-5 gap-x-1 gap-y-2.5">
          {list.map((b, i) => {
            const Icon = ICONS[b.id] ?? Gem;
            return (
              <Tooltip key={b.id}>
                <TooltipTrigger asChild>
                  <div className="flex cursor-default flex-col items-center gap-1 text-center">
                    <div className={cn("relative grid size-10 place-items-center rounded-full transition-transform hover:scale-110", b.got ? TINTS[i % TINTS.length] : "bg-muted text-muted-foreground/50")}>
                      <Icon className="size-[18px]" />
                      {!b.got && (
                        <span className="absolute -right-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full border bg-background">
                          <Lock className="size-2.5" />
                        </span>
                      )}
                    </div>
                    <div className={cn("w-full truncate text-[10.5px] leading-tight", b.got ? "font-semibold" : "text-muted-foreground")}>{b.name}</div>
                    {!b.got && (
                      <div className="h-1 w-8 overflow-hidden rounded-full bg-muted">
                        <i className="block h-full bg-primary/60" style={{ width: `${b.progress * 100}%` }} />
                      </div>
                    )}
                  </div>
                </TooltipTrigger>
                <TooltipContent className="max-w-56">
                  <div className="font-semibold">
                    {b.name} · {b.got ? w.earned : w.locked}
                  </div>
                  <div>{b.desc}</div>
                  {!b.got && (
                    <div className="tabular-nums opacity-80">
                      {b.now} / {b.goal}
                    </div>
                  )}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
