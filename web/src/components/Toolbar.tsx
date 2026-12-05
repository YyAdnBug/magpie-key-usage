import { useState } from "react";
import { Check, Download, PartyPopper, Printer, RefreshCw, Settings2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { exportCSV } from "@/lib/api";
import { KINDS } from "@/print/kinds";
import { useCtx } from "@/lib/context";
import { cn } from "@/lib/utils";
import { parseAmount } from "@shared/format";
import { METRICS, type Metric, type Prefs } from "@shared/types";

export function Toolbar({ onRefresh }: { onRefresh: () => void }) {
  const { u, w, metric, prefs, setPrefs, range, loading, live, setLive, openPrint, openRecap } = useCtx();
  const [budget, setBudget] = useState(false);
  const [csv, setCsv] = useState<string | null>(null);
  const hints: Partial<Record<Metric, string>> = { total: w.m_total_hint, io: w.m_io_hint };
  const auto = u.display.chineseUnits ? w.unitsZh : w.unitsEn;

  const doExport = async () => {
    const text = await exportCSV(prefs.dim ?? "key", range);
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
      a.download = `magpie-key-usage-${prefs.dim ?? "key"}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.append(a);
      a.click();
      a.remove();
    } catch {
      // the sandbox may refuse downloads: the dialog shows the text
    }
    setCsv(text);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Tabs value={metric} onValueChange={(v) => setPrefs({ metric: v as Metric })}>
        <TabsList>
          {METRICS.map((m) => (
            <Tooltip key={m}>
              <TooltipTrigger asChild>
                <TabsTrigger value={m}>{w[`m_${m}` as const]}</TabsTrigger>
              </TooltipTrigger>
              {hints[m] && <TooltipContent className="max-w-xs">{hints[m]}</TooltipContent>}
            </Tooltip>
          ))}
        </TabsList>
      </Tabs>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant={live ? "default" : "outline"} size="sm" onClick={() => setLive(!live)} aria-pressed={live}>
            <span className="relative flex size-2">
              {live && <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-75" />}
              <span className={cn("relative inline-flex size-2 rounded-full", live ? "bg-current" : "bg-muted-foreground/50")} />
            </span>
            {w.live}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{w.liveHint}</TooltipContent>
      </Tooltip>
      <Button variant="outline" size="sm" onClick={openRecap}>
        <PartyPopper />
        {w.wrapped}
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm">
            <Printer />
            {w.print}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {KINDS.map(({ kind, icon: Icon, label }) => (
            <DropdownMenuItem key={kind} onSelect={() => openPrint(kind)}>
              <Icon />
              {label(w)}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void doExport()}>
            <Download />
            {w.export}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" aria-label={w.settings}>
            <Settings2 />
            {w.settings}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel>{w.units}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={prefs.units ?? "auto"} onValueChange={(v) => setPrefs({ units: v as Prefs["units"] })}>
            <DropdownMenuRadioItem value="auto">
              {w.unitsAuto}
              <span className="ml-auto text-xs text-muted-foreground">{auto}</span>
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="en">{w.unitsEn}</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="zh">{w.unitsZh}</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <Button variant="outline" size="sm" onClick={() => setBudget(true)}>
        <Wallet />
        {w.budget}
      </Button>
      <Button variant="outline" size="icon-sm" onClick={onRefresh} disabled={loading} title={w.refresh} aria-label={w.refresh}>
        <RefreshCw className={cn(loading && "animate-spin")} />
      </Button>

      <BudgetDialog open={budget} onOpenChange={setBudget} />
      <Dialog open={csv != null} onOpenChange={(o) => !o && setCsv(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{w.export}</DialogTitle>
            <DialogDescription>{w.exportHint}</DialogDescription>
          </DialogHeader>
          <textarea readOnly value={csv ?? ""} spellCheck={false} className="h-64 w-full resize-y rounded-md border bg-muted p-2 font-mono text-[11px]" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCsv(null)}>
              {w.close}
            </Button>
            <CopyButton text={csv ?? ""} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const { w } = useCtx();
  const [done, setDone] = useState(false);
  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const ta = document.querySelector<HTMLTextAreaElement>("textarea[readonly]");
      ta?.select();
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
    }
    setDone(ok);
  };
  return (
    <Button onClick={() => void copy()}>
      {done && <Check />}
      {done ? w.copied : w.copy}
    </Button>
  );
}

// No <form>: Magpie's frame is sandboxed without allow-forms, where a submit
// never fires. Save on the button, and on Enter in either field.
function BudgetDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { w, prefs, setPrefs } = useCtx();
  const [tokens, setTokens] = useState("");
  const [cost, setCost] = useState("");
  const [bad, setBad] = useState(false);
  const onOpen = (o: boolean) => {
    if (o) {
      setTokens(prefs.budget?.tokens ? String(prefs.budget.tokens) : "");
      setCost(prefs.budget?.cost ? String(prefs.budget.cost) : "");
      setBad(false);
    }
    onOpenChange(o);
  };
  const save = () => {
    const t = parseAmount(tokens);
    const c = parseAmount(cost);
    if (Number.isNaN(t) || Number.isNaN(c)) return setBad(true);
    setPrefs({ budget: { ...(t > 0 ? { tokens: t } : {}), ...(c > 0 ? { cost: c } : {}) } });
    onOpenChange(false);
  };
  const enter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save();
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpen}>
      <DialogContent className="sm:max-w-md" onOpenAutoFocus={() => onOpen(true)}>
        <DialogHeader>
          <DialogTitle>{w.budgetTitle}</DialogTitle>
          <DialogDescription>{w.budgetHint}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="b-tokens">{w.budgetTokens}</Label>
            <Input id="b-tokens" value={tokens} onChange={(e) => setTokens(e.target.value)} onKeyDown={enter} inputMode="decimal" autoComplete="off" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="b-cost">{w.budgetCost}</Label>
            <Input id="b-cost" value={cost} onChange={(e) => setCost(e.target.value)} onKeyDown={enter} inputMode="decimal" autoComplete="off" />
          </div>
          {bad && <p className="text-sm text-destructive">{w.budgetBad}</p>}
        </div>
        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={() => { setTokens(""); setCost(""); }}>
            {w.clear}
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {w.cancel}
            </Button>
            <Button id="b-save" onClick={save}>
              {w.save}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
