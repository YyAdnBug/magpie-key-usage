// The printouts: a preview of the picked range — all of it, or one key
// and/or one model — and buttons to save it as a PNG or copy it. Inside
// Magpie the frame can't download or write the clipboard itself, so it asks
// Magpie (image.save puts it in Downloads, image.copy on the clipboard);
// opened on its own, the browser does it.
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fetchUsage } from "@/lib/api";
import { useCtx } from "@/lib/context";
import { rowLabel } from "@/lib/model";
import { cn } from "@/lib/utils";
import { totalTokens } from "@shared/metrics";
import type { Row, Usage } from "@shared/types";
import { printout } from "./data";
import { draw, type Kind } from "./draw";
import { KINDS } from "./kinds";

const ALL = "__all";

function blobOf(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("no PNG"))), "image/png"));
}

// rows with tokens in the range first, then the rest the page knows
const ranked = (rows: Row[]) => [...rows].sort((a, b) => totalTokens(b.windows.range) - totalTokens(a.windows.range));

export function PrintDialog({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (o: boolean) => void; initial: Kind }) {
  const { u, w, f, range } = useCtx();
  const [kind, setKind] = useState<Kind>(initial);
  const [key, setKey] = useState(ALL);
  const [model, setModel] = useState(ALL);
  const [narrow, setNarrow] = useState<Usage | null>(null);
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState("");
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (open) setKind(initial);
  }, [open, initial]);

  const keys = ranked(u.dimensions.key);
  const keyRow = keys.find((r) => r.id === key);
  const models = ranked(keyRow ? keyRow.children ?? [] : u.dimensions.model);
  // a model the new key never used is dropped
  const pickKey = (id: string) => {
    setKey(id);
    const row = keys.find((r) => r.id === id);
    if (model !== ALL && !(row ? row.children ?? [] : u.dimensions.model).some((m) => m.id === model)) setModel(ALL);
  };

  // a key or model asks the service for the range narrowed to it
  useEffect(() => {
    if (!open) return;
    if (key === ALL && model === ALL) {
      setNarrow(null);
      return;
    }
    let gone = false;
    setBusy(true);
    fetchUsage(range, { key: key === ALL ? undefined : key, model: model === ALL ? undefined : model })
      .then((d) => !gone && setNarrow(d))
      .catch((e: Error) => !gone && setMsg(`${w.failed}: ${e.message}`))
      .finally(() => !gone && setBusy(false));
    return () => {
      gone = true;
    };
  }, [open, key, model, range, w]);

  const only = [keyRow ? rowLabel(keyRow, w).name : "", model !== ALL ? models.find((m) => m.id === model)?.label ?? "" : ""].filter(Boolean).join(" · ");
  const src = key === ALL && model === ALL ? u : narrow;
  const data = useMemo(() => (src ? printout(src, w, f, only) : null), [src, w, f, only]);
  const dark = document.documentElement.classList.contains("dark");
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#4f46e5";

  useEffect(() => {
    if (!open || !data) return;
    setMsg("");
    // fonts first, or the canvas draws with fallbacks
    let gone = false;
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (gone) return;
      // a canvas can't read a CSS variable: pass a plain colour
      const probe = document.createElement("i");
      probe.style.color = accent;
      document.body.append(probe);
      const rgb = getComputedStyle(probe).color || "#4f46e5";
      probe.remove();
      const c = draw(kind, data, f, w, { accent: rgb, dark });
      setCanvas(c);
      setUrl(c.toDataURL("image/png"));
    });
    return () => {
      gone = true;
    };
  }, [open, kind, data, f, w, dark, accent]);

  const slug = only ? `-${only.replace(/[^\p{L}\p{N}]+/gu, "_").slice(0, 40)}` : "";
  const name = `magpie-${kind}-${u.range.fromDay}${u.range.toDay !== u.range.fromDay ? `_${u.range.toDay}` : ""}${slug}`;

  const save = async () => {
    if (!canvas) return;
    const png = await blobOf(canvas);
    try {
      if (window.magpie?.inFrame && window.magpie.image) {
        const r = await window.magpie.image.save(png, name);
        setMsg(r?.path ? `${w.savedTo}: ${r.path}` : w.savedTo);
        return;
      }
    } catch {
      // an older Magpie: fall back to the browser
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(png);
    a.download = `${name}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    setMsg(w.savedTo);
  };

  const copy = async () => {
    if (!canvas) return;
    const png = await blobOf(canvas);
    try {
      if (window.magpie?.inFrame && window.magpie.image) {
        await window.magpie.image.copy(png);
        setMsg(w.copied);
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      setMsg(w.copied);
    } catch (e) {
      setMsg(`${w.failed}: ${(e as Error).message}`);
    }
  };

  const k = KINDS.find((x) => x.kind === kind) ?? KINDS[0];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-[780px]">
        <DialogHeader>
          <DialogTitle>{w.print}</DialogTitle>
          <DialogDescription>{k.hint(w)}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1">
          {KINDS.map(({ kind: id, icon: Icon, label }) => (
            <Button key={id} variant={id === kind ? "default" : "outline"} size="sm" onClick={() => setKind(id)} aria-pressed={id === kind}>
              <Icon />
              {label(w)}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Select value={key} onValueChange={pickKey}>
            <SelectTrigger size="sm" className="w-[170px]" aria-label={w.key}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{w.allKeys}</SelectItem>
              {keys.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {rowLabel(r, w).name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={model} onValueChange={setModel}>
            <SelectTrigger size="sm" className="w-[170px]" aria-label={w.model}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{w.allModels}</SelectItem>
              {models.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Loader2 className={cn("size-3.5 animate-spin text-muted-foreground", !busy && "invisible")} />
          <div className="ml-auto flex items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={() => void copy()} disabled={!canvas || busy}>
              <Copy />
              {w.copyImage}
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={!canvas || busy}>
              <Download />
              {w.savePng}
            </Button>
          </div>
        </div>
        {msg && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Check className="size-3.5 text-down" />
            {msg}
          </div>
        )}
        <div className="-mx-5 min-h-0 flex-1 overflow-auto bg-muted/60 px-5 py-4">
          {url ? (
            <img src={url} alt={k.hint(w)} className={cn("mx-auto block rounded-md shadow-lg transition-opacity", busy && "opacity-50")} style={{ width: k.width }} />
          ) : (
            <div className="py-16 text-center text-xs text-muted-foreground">{w.printing}</div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
