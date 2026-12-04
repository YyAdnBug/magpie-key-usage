// Small SVG charts with no dependencies (the page has no network, and a
// chart library would be most of the plugin's size): a line chart with a
// hover crosshair, tooltip and a legend that hides series; a donut; a
// weekday × hour heatmap; and sparklines. Colours come from CSS variables,
// so the charts follow Magpie's light and dark themes.
(function (root) {
  const NS = "http://www.w3.org/2000/svg";
  const PALETTE = ["#6366f1", "#14b8a6", "#f59e0b", "#ef4444", "#3b82f6", "#ec4899", "#84cc16", "#a855f7"];
  const OTHER = "#9ca3af";

  function svg(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, String(v));
    if (parent) parent.append(e);
    return e;
  }

  function div(cls, text) {
    const e = document.createElement("div");
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function niceStep(max, count) {
    if (!(max > 0)) return 1;
    const raw = max / count;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }

  // Draw now, and again whenever the container's width changes.
  function observe(el, draw) {
    el._draw = draw;
    draw();
    el._w = el.clientWidth;
    if (!el._ro && typeof ResizeObserver !== "undefined") {
      el._ro = new ResizeObserver(() => {
        const w = el.clientWidth;
        if (Math.abs(w - (el._w || 0)) > 2) {
          el._w = w;
          el._draw && el._draw();
        }
      });
      el._ro.observe(el);
    }
  }

  // ---- line chart ------------------------------------------------------------
  // o.labels[i]: the tooltip's heading for point i
  // o.ticks: [{i, text}] x-axis labels
  // o.series: [{id, name, color, values: (number|null)[], dashed, area, total}]
  // o.guides: [{id, name, color, value}] horizontal lines (a budget)
  // o.markers: [{i, text}] vertical lines (now, today)
  // o.format(v, axis): number → text
  function line(el, o) {
    if (!el._hidden || o.resetHidden) el._hidden = new Set();
    observe(el, () => drawLine(el, o));
  }

  function drawLine(el, o) {
    const H = o.height || 230;
    const W = Math.max(300, el.clientWidth || 640);
    const pad = { l: 56, r: 16, t: 14, b: 26 };
    const n = o.labels.length;
    const hidden = el._hidden;
    const series = o.series.filter((s) => !hidden.has(s.id));
    const guides = (o.guides || []).filter((g) => !hidden.has(g.id));
    let max = 0;
    for (const s of series) for (const v of s.values) if (v != null && v > max) max = v;
    for (const g of guides) if (g.value > max) max = g.value;
    const step = niceStep(max, 4);
    const top = Math.max(step, Math.ceil(max / step - 1e-9) * step);
    const iw = W - pad.l - pad.r;
    const ih = H - pad.t - pad.b;
    const x = (i) => pad.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
    const y = (v) => pad.t + ih - (v / top) * ih;

    el.replaceChildren();
    const wrap = div("ku-chart");
    const s = svg("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: "ku-svg" });

    for (let k = 0; k * step <= top + step * 1e-6; k += 1) {
      const v = k * step;
      const yy = y(v);
      svg("line", { x1: pad.l, x2: W - pad.r, y1: yy, y2: yy, class: k ? "ku-grid" : "ku-base" }, s);
      svg("text", { x: pad.l - 8, y: yy + 4, class: "ku-axis", "text-anchor": "end" }, s).textContent = o.format(v, true);
    }
    // keep x labels from running into each other
    let lastX = -Infinity;
    for (const tk of o.ticks || []) {
      const xx = x(tk.i);
      if (xx - lastX < 38) continue;
      lastX = xx;
      svg("text", { x: xx, y: H - 8, class: "ku-axis", "text-anchor": "middle" }, s).textContent = tk.text;
    }
    for (const m of o.markers || []) {
      const xx = x(m.i);
      svg("line", { x1: xx, x2: xx, y1: pad.t, y2: pad.t + ih, class: "ku-marker" }, s);
      if (m.text) svg("text", { x: xx + 4, y: pad.t + 9, class: "ku-axis" }, s).textContent = m.text;
    }
    for (const g of guides) {
      const yy = y(g.value);
      svg("line", { x1: pad.l, x2: W - pad.r, y1: yy, y2: yy, class: "ku-guide", style: `stroke:${g.color}` }, s);
      svg("text", { x: W - pad.r, y: yy - 5, "text-anchor": "end", class: "ku-axis", style: `fill:${g.color}` }, s).textContent =
        `${g.name} ${o.format(g.value)}`;
    }
    for (const se of series) {
      const segs = [];
      let cur = null;
      se.values.forEach((v, i) => {
        if (v == null) {
          cur = null;
          return;
        }
        if (!cur) segs.push((cur = []));
        cur.push([x(i), y(v)]);
      });
      for (const seg of segs) {
        const d = seg.map((p, k) => `${k ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
        if (se.area && seg.length > 1) {
          svg("path", { d: `${d}L${seg.at(-1)[0].toFixed(1)},${y(0)}L${seg[0][0].toFixed(1)},${y(0)}Z`, class: "ku-area", style: `fill:${se.color}` }, s);
        }
        svg("path", { d, class: "ku-line" + (se.dashed ? " dashed" : ""), style: `stroke:${se.color}` }, s);
        if (seg.length === 1) svg("circle", { cx: seg[0][0], cy: seg[0][1], r: 2.5, style: `fill:${se.color}` }, s);
      }
    }

    const cross = svg("line", { y1: pad.t, y2: pad.t + ih, class: "ku-cross", visibility: "hidden" }, s);
    const dots = svg("g", {}, s);
    const hit = svg("rect", { x: pad.l - 6, y: 0, width: iw + 12, height: H, fill: "transparent" }, s);
    const tip = div("ku-tip");
    tip.hidden = true;
    const move = (ev) => {
      const r = s.getBoundingClientRect();
      const px = ev.clientX - r.left;
      let i = n <= 1 ? 0 : Math.round(((px - pad.l) / iw) * (n - 1));
      i = Math.max(0, Math.min(n - 1, i));
      const xx = x(i);
      cross.setAttribute("x1", xx);
      cross.setAttribute("x2", xx);
      cross.setAttribute("visibility", "visible");
      dots.replaceChildren();
      const rows = [];
      for (const se of series) {
        const v = se.values[i];
        if (v == null) continue;
        svg("circle", { cx: xx, cy: y(v), r: 3.5, class: "ku-dot", style: `fill:${se.color}` }, dots);
        rows.push([se, v]);
      }
      if (!o.keepOrder) rows.sort((a, b) => b[1] - a[1]);
      tip.replaceChildren(div("ku-tip-h", o.labels[i]));
      for (const [se, v] of rows) {
        const row = div("ku-tip-r");
        const sw = document.createElement("i");
        sw.style.background = se.color;
        const nm = document.createElement("span");
        nm.textContent = se.name;
        const val = document.createElement("b");
        val.textContent = o.format(v);
        row.append(sw, nm, val);
        tip.append(row);
      }
      if (!rows.length) tip.append(div("ku-tip-x", "—"));
      const extra = o.tipExtra && o.tipExtra(i);
      if (extra) tip.append(div("ku-tip-x", extra));
      tip.hidden = false;
      const tw = tip.offsetWidth;
      let left = xx + 14;
      if (left + tw > W) left = xx - tw - 14;
      tip.style.left = `${Math.max(0, left)}px`;
      tip.style.top = `${pad.t}px`;
    };
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerdown", move);
    hit.addEventListener("pointerleave", () => {
      cross.setAttribute("visibility", "hidden");
      dots.replaceChildren();
      tip.hidden = true;
    });
    wrap.append(s, tip);
    if (!max && o.empty) wrap.append(div("ku-nodata", o.empty));
    el.append(wrap);

    const items = [...o.series, ...(o.guides || []).map((g) => ({ ...g, guide: true }))];
    if (o.legend !== false && items.length > 1) {
      const lg = div("ku-legend");
      for (const it of items) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ku-leg" + (hidden.has(it.id) ? " off" : "");
        const sw = document.createElement("i");
        sw.style.background = it.color;
        if (it.dashed || it.guide) sw.className = "dash";
        const nm = document.createElement("span");
        nm.textContent = it.name;
        b.append(sw, nm);
        if (it.total != null) {
          const t = document.createElement("em");
          t.textContent = o.format(it.total);
          b.append(t);
        }
        b.title = it.name;
        b.addEventListener("click", () => {
          if (hidden.has(it.id)) hidden.delete(it.id);
          else hidden.add(it.id);
          drawLine(el, o);
        });
        lg.append(b);
      }
      el.append(lg);
    }
  }

  // ---- donut -----------------------------------------------------------------
  // o.items: [{name, value, color, sub}]; o.format; o.center: the label under the total
  function donut(el, o) {
    el.replaceChildren();
    const items = o.items.filter((it) => it.value > 0);
    const total = items.reduce((a, b) => a + b.value, 0);
    const size = 156;
    const r = 60;
    const w = 20;
    const c = size / 2;
    const s = svg("svg", { width: size, height: size, viewBox: `0 0 ${size} ${size}`, class: "ku-donut" });
    svg("circle", { cx: c, cy: c, r, fill: "none", "stroke-width": w, class: "ku-donut-bg" }, s);
    let a0 = -Math.PI / 2;
    for (const it of items) {
      const frac = it.value / total;
      const a1 = a0 + frac * 2 * Math.PI;
      let p;
      if (frac > 0.9999) {
        p = svg("circle", { cx: c, cy: c, r, fill: "none", "stroke-width": w, style: `stroke:${it.color}` }, s);
      } else {
        const gap = items.length > 1 ? Math.min(0.02, (a1 - a0) / 4) : 0;
        const b0 = a0 + gap;
        const b1 = a1 - gap;
        const large = b1 - b0 > Math.PI ? 1 : 0;
        const p0 = [c + r * Math.cos(b0), c + r * Math.sin(b0)];
        const p1 = [c + r * Math.cos(b1), c + r * Math.sin(b1)];
        p = svg("path", { d: `M${p0[0].toFixed(2)},${p0[1].toFixed(2)}A${r},${r} 0 ${large} 1 ${p1[0].toFixed(2)},${p1[1].toFixed(2)}`, fill: "none", "stroke-width": w, class: "ku-arc", style: `stroke:${it.color}` }, s);
      }
      svg("title", {}, p).textContent = `${it.name}: ${o.format(it.value)} (${(frac * 100).toFixed(1)}%)`;
      a0 = a1;
    }
    svg("text", { x: c, y: c + 2, "text-anchor": "middle", class: "ku-donut-v" }, s).textContent = total ? o.format(total) : "—";
    svg("text", { x: c, y: c + 20, "text-anchor": "middle", class: "ku-axis" }, s).textContent = o.center || "";
    const list = div("ku-donut-list");
    if (!items.length) list.append(div("ku-nodata-inline", o.empty || "—"));
    for (const it of items) {
      const row = div("ku-donut-row");
      const sw = document.createElement("i");
      sw.style.background = it.color;
      const nm = div("nm", it.name);
      nm.title = it.sub ? `${it.name}\n${it.sub}` : it.name;
      const pct = div("pct", `${((it.value / total) * 100).toFixed(1)}%`);
      const v = div("v", o.format(it.value));
      row.append(sw, nm, pct, v);
      list.append(row);
    }
    const box = div("ku-donut-box");
    box.append(s, list);
    el.append(box);
  }

  // ---- heatmap ---------------------------------------------------------------
  // o.values: 168 numbers, index weekday*24+hour with weekday 0 = Sunday;
  // o.days: 7 names Monday first; o.format; o.title(day, hour, value)
  function heat(el, o) {
    el.replaceChildren();
    const grid = div("ku-heat");
    const max = Math.max(0, ...o.values);
    grid.append(div("ku-heat-c"));
    for (let h = 0; h < 24; h += 1) grid.append(div("ku-heat-h", h % 3 === 0 ? String(h) : ""));
    for (let row = 0; row < 7; row += 1) {
      const wd = (row + 1) % 7; // Monday first
      grid.append(div("ku-heat-d", o.days[row]));
      for (let h = 0; h < 24; h += 1) {
        const v = o.values[wd * 24 + h] || 0;
        const cell = div("ku-heat-v");
        const fill = document.createElement("i");
        fill.style.opacity = v > 0 && max > 0 ? String(0.12 + 0.88 * Math.sqrt(v / max)) : "0";
        cell.append(fill);
        cell.title = o.title(row, h, v);
        grid.append(cell);
      }
    }
    el.append(grid);
  }

  // ---- sparkline -------------------------------------------------------------
  function spark(values, color, cls) {
    const n = values.length;
    const s = svg("svg", { viewBox: "0 0 100 30", preserveAspectRatio: "none", class: cls || "ku-spark" });
    const max = Math.max(0, ...values);
    if (n < 2 || !max) {
      svg("line", { x1: 0, x2: 100, y1: 29, y2: 29, class: "ku-spark-flat", "vector-effect": "non-scaling-stroke" }, s);
      return s;
    }
    const pts = values.map((v, i) => [(i / (n - 1)) * 100, 28 - (v / max) * 26]);
    const d = pts.map((p, k) => `${k ? "L" : "M"}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("");
    svg("path", { d: `${d}L100,30L0,30Z`, class: "ku-spark-area", style: `fill:${color}` }, s);
    svg("path", { d, class: "ku-spark-line", style: `stroke:${color}`, "vector-effect": "non-scaling-stroke" }, s);
    return s;
  }

  root.KUChart = { PALETTE, OTHER, line, donut, heat, spark, niceStep };
})(typeof globalThis !== "undefined" ? globalThis : this);
