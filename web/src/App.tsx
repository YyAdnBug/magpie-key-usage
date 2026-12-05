import { useEffect, useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AnomalyBanner } from "@/components/AnomalyBanner";
import { DetailTable } from "@/components/DetailTable";
import { FunFacts, HallOfFame } from "@/components/FunPanels";
import { LivePanel } from "@/components/LivePanel";
import { HeatPanel, InsightsPanel, MixPanel, SharePanel } from "@/components/Panels";
import { RangeBar } from "@/components/RangeBar";
import { RecentCalls } from "@/components/RecentCalls";
import { SummaryCards } from "@/components/SummaryCards";
import { Toolbar } from "@/components/Toolbar";
import { TrendPanel } from "@/components/TrendPanel";
import { Wrapped } from "@/components/Wrapped";
import { BadgesPanel, CalendarPanel } from "@/components/YearPanels";
import { BOOT_LANG, getPrefs, savePrefs, useUsage, useYear } from "@/lib/api";
import { fmtFor, rangeOf, useCtx, UsageCtx } from "@/lib/context";
import { words } from "@/lib/i18n";
import type { Kind } from "@/print/draw";
import { PrintDialog } from "@/print/PrintDialog";
import type { Prefs } from "@shared/types";

export function App() {
  const [prefs, setPrefsState] = useState<Prefs | null>(null);
  const range = useMemo(() => (prefs ? rangeOf(prefs) : null), [prefs]);
  const [live, setLive] = useState(false);
  const { data, error, loading, reload } = useUsage(range, live ? 15_000 : 60_000);
  const year = useYear();
  const [lang, setLang] = useState(BOOT_LANG);
  const [print, setPrint] = useState<Kind | null>(null);
  const [recap, setRecap] = useState(false);

  useEffect(() => {
    void getPrefs().then((p) => setPrefsState((cur) => ({ ...p, ...(cur ?? {}) })));
    // Magpie's window tells the frame when the theme or language changes
    window.magpie?.onTheme?.((t) => {
      if (t?.lang) setLang(t.lang);
      if (typeof t?.dark === "boolean") {
        document.documentElement.classList.toggle("dark", t.dark);
        document.documentElement.dataset.theme = t.dark ? "dark" : "light";
      }
      for (const [k, v] of Object.entries(t?.tokens ?? {})) if (typeof v === "string") document.documentElement.style.setProperty(`--magpie-${k}`, v);
    });
  }, []);

  const setPrefs = (p: Partial<Prefs>) => {
    setPrefsState((cur) => {
      const next = { ...(cur ?? {}), ...p };
      savePrefs(next);
      return next;
    });
  };

  // the window's language when Magpie has one set, else the launcher's
  const w = words(data?.display.lang || lang);
  useEffect(() => {
    document.title = w.title;
    document.documentElement.lang = w === words("zh") ? "zh-CN" : "en";
  }, [w]);

  const ctx = useMemo(
    () =>
      data && prefs && range
        ? { u: data, w, f: fmtFor(data, prefs.units), metric: prefs.metric ?? "total", prefs, setPrefs, range, loading, year, live, setLive, openPrint: setPrint, openRecap: () => setRecap(true) }
        : null,
    [data, w, prefs, range, loading, year, live],
  );

  return (
    <TooltipProvider delayDuration={150}>
      <main className="mx-auto flex max-w-[1320px] flex-col gap-3 p-4">
        {!ctx ? (
          <>
            <header>
              <h1 className="text-lg font-semibold">{w.title}</h1>
              <p className="text-xs text-muted-foreground">{error ? `${w.failed}: ${error}` : w.loading}</p>
            </header>
            {!error && (
              <div className="grid gap-3 md:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} className="h-56 rounded-xl" />
                ))}
              </div>
            )}
          </>
        ) : (
          <UsageCtx.Provider value={ctx}>
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h1 className="text-lg leading-6 font-semibold tracking-tight">{w.title}</h1>
                <p className="text-xs text-muted-foreground">{w.subtitle}</p>
              </div>
              <Toolbar onRefresh={reload} />
            </header>
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
                <AlertCircle className="size-3.5" />
                {w.failed}: {error}
              </div>
            )}
            <AnomalyBanner />
            {live && <LivePanel />}
            <SummaryCards />
            <RangeBar />
            <TrendPanel />
            <div className="grid gap-3 lg:grid-cols-2">
              <MixPanel />
              <SharePanel />
            </div>
            <InsightsPanel />
            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
              <FunFacts />
              <HallOfFame />
            </div>
            <DetailTable />
            <div className="grid gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <RecentCalls />
              <HeatPanel />
            </div>
            <div className="grid gap-3 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
              <CalendarPanel />
              <BadgesPanel />
            </div>
            <Footer />
            <PrintDialog open={print != null} onOpenChange={(o) => !o && setPrint(null)} initial={print ?? "receipt"} />
            <Wrapped open={recap} onOpenChange={setRecap} />
          </UsageCtx.Provider>
        )}
      </main>
    </TooltipProvider>
  );
}

function Footer() {
  const { u, w } = useCtx();
  const from = { cli: w.fromMagpie, file: w.fromMagpie, none: w.fromSystem, plugin: w.fromPlugin, system: w.fromSystem }[u.display.from.timeZone] ?? "";
  return (
    <footer className="flex flex-wrap justify-between gap-2 pb-2 text-[11px] text-muted-foreground">
      <span>
        {u.source.kind === "cli" ? w.sourceCli : w.sourceLedger} · {w.tz} {u.timeZone}（{from}）
      </span>
      <span>
        {w.updated} {new Date(u.generatedAt).toLocaleTimeString()}
        {u.stale ? ` · ${w.stale}` : ""} · v{u.version}
      </span>
    </footer>
  );
}
