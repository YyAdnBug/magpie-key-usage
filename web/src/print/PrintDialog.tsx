// The receipt, the bill and the share card: a preview of the picked range,
// and buttons to save it as a PNG or copy it. Inside Magpie the frame can't
// download or write the clipboard itself, so it asks Magpie (image.save puts
// it in Downloads, image.copy on the clipboard); opened on its own, the
// browser does it.
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, FileText, ReceiptText, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCtx } from "@/lib/context";
import { printout } from "./data";
import { draw, type Kind } from "./draw";

function blobOf(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("no PNG"))), "image/png"));
}

export function PrintDialog({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (o: boolean) => void; initial: Kind }) {
  const { u, w, f } = useCtx();
  const [kind, setKind] = useState<Kind>(initial);
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState("");
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (open) setKind(initial);
  }, [open, initial]);

  const data = useMemo(() => printout(u, w), [u, w]);
  const dark = document.documentElement.classList.contains("dark");
  const accent = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim() || "#4f46e5";

  useEffect(() => {
    if (!open) return;
    setMsg("");
    // fonts first, or the canvas draws with fallbacks
    let gone = false;
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (gone) return;
      // a canvas can't read a CSS variable or oklch(): pass a plain colour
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

  const name = `magpie-${kind}-${u.range.fromDay}${u.range.toDay !== u.range.fromDay ? `_${u.range.toDay}` : ""}`;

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

  const hint = { receipt: w.receiptHint, bill: w.billHint, card: w.cardHint }[kind];
  const width = kind === "receipt" ? 380 : kind === "bill" ? 600 : 420;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] flex-col sm:max-w-[680px]">
        <DialogHeader>
          <DialogTitle>{w.print}</DialogTitle>
          <DialogDescription>{hint}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs value={kind} onValueChange={(v) => setKind(v as Kind)}>
            <TabsList>
              <TabsTrigger value="receipt">
                <ReceiptText />
                {w.receipt}
              </TabsTrigger>
              <TabsTrigger value="bill">
                <FileText />
                {w.bill}
              </TabsTrigger>
              <TabsTrigger value="card">
                <Sparkles />
                {w.card}
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={() => void copy()} disabled={!canvas}>
              <Copy />
              {w.copyImage}
            </Button>
            <Button size="sm" onClick={() => void save()} disabled={!canvas}>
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
            <img src={url} alt={hint} className="mx-auto block rounded-md shadow-lg" style={{ width }} />
          ) : (
            <div className="py-16 text-center text-xs text-muted-foreground">{w.printing}</div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
