// A key or model far busier today than it usually is by now, at the top of
// the page until dismissed.
import { useState } from "react";
import { TrendingUp, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCtx } from "@/lib/context";
import { rowLabel } from "@/lib/model";
import { compact } from "@shared/format";

export function AnomalyBanner() {
  const { u, w, f } = useCtx();
  const [gone, setGone] = useState<Set<string>>(new Set());
  const list = (u.anomalies ?? []).filter((a) => !gone.has(`${a.dim}:${a.id}`));
  if (!list.length) return null;
  return (
    <div className="grid gap-1.5">
      {list.map((a) => {
        const name = rowLabel(a, w).name;
        const ratio = a.usual ? `${(a.today / a.usual).toFixed(a.today / a.usual >= 10 ? 0 : 1)}×` : "";
        return (
          <div key={`${a.dim}:${a.id}`} className="flex items-center gap-2 rounded-lg border border-up/30 bg-up/10 px-3 py-1.5 text-xs animate-in fade-in slide-in-from-top-1">
            <TrendingUp className="size-3.5 shrink-0 text-up" />
            <Badge variant="outline" className="shrink-0 border-up/40 text-up">
              {a.dim === "key" ? w.key : w.model}
            </Badge>
            <span className="min-w-0 flex-1 truncate">{a.usual ? w.anomaly(name, compact(a.today, f), ratio) : w.anomalyNew(name, compact(a.today, f))}</span>
            <Button variant="ghost" size="icon-sm" className="size-6" onClick={() => setGone(new Set([...gone, `${a.dim}:${a.id}`]))} aria-label={w.dismiss} title={w.dismiss}>
              <X />
            </Button>
          </div>
        );
      })}
    </div>
  );
}
