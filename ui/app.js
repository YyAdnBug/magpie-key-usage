// The page the local service serves: reads /api/usage with the token the
// service rendered into this page, and draws the cards, the trend chart,
// the share donut, the time-of-day heatmap, the insights, the table and the
// recent calls. Its choices are kept by the service (/api/prefs), as a
// sandboxed frame may have no storage of its own.
(() => {
  const V = globalThis.KeyUsageView;
  const C = globalThis.KUChart;
  const $ = (id) => document.getElementById(id);
  const meta = (n) => document.querySelector(`meta[name="${n}"]`)?.content || "";
  const token = meta("key-usage-token");
  let lang = meta("key-usage-lang") || navigator.language || "en";
  const WINS = ["today", "week", "month"];

  const state = {
    data: null,
    dim: "key",
    metric: "tokens",
    sortWin: "month",
    trendRange: "7d",
    trendBy: "key",
    shareDim: "key",
    shareWin: "month",
    budget: {},
    open: new Set(),
    allOpen: false,
    query: "",
    recentKey: "",
    recentShown: 15,
  };

  const api = (path, init = {}) =>
    fetch(path, { ...init, cache: "no-store", headers: { "x-key-usage-token": token, ...(init.headers || {}) } });

  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const body = { dim: state.dim, metric: state.metric, sortWin: state.sortWin, trendRange: state.trendRange, trendBy: state.trendBy, budget: state.budget };
      api("api/prefs", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => {});
    }, 400);
  }

  function el(tag, cls, textContent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (textContent != null) e.textContent = textContent;
    return e;
  }

  // Each series' colour stays the same wherever it is drawn: by its place in
  // the month's ranking of its dimension.
  function colorOf(dim, id) {
    if (id === "__other") return C.OTHER;
    const rows = state.data?.dimensions?.[dim] || [];
    const at = rows.findIndex((r) => r.id === id);
    if (at >= 0) return C.PALETTE[at % C.PALETTE.length];
    let h = 0;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return C.PALETTE[h % C.PALETTE.length];
  }

  const f = (v, axis) => V.fmt(v, state.metric, lang, state.data?.currency, axis);

  function words() {
    const w = V.text(lang);
    document.documentElement.lang = V.langOf(lang) === "zh" ? "zh-CN" : "en";
    document.title = w.title;
    document.querySelectorAll("[data-t]").forEach((e) => {
      const v = w[e.dataset.t];
      if (typeof v === "string") e.textContent = v;
    });
    $("search").placeholder = w.search;
  }

  function select(group, attr, value) {
    $(group).querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset[attr] === value)));
  }

  function fmtDay(iso) {
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  // ---- cards -----------------------------------------------------------------

  function paintTiles() {
    const d = state.data;
    const w = V.text(lang);
    const m = state.metric;
    const vs = { today: w.vsToday, week: w.vsWeek, month: w.vsMonth };
    const tiles = WINS.map((win) => {
      const t = d.totals[win];
      const tile = el("div", "tile");
      tile.title = V.tooltip(t, lang, d.currency);
      const head = el("div", "k");
      head.append(el("span", "", w[win]), el("span", "since", win === "today" ? fmtDay(d.starts.today) : `${fmtDay(d.starts[win])} – ${fmtDay(d.starts.today)}`));
      tile.append(head);

      const row = el("div", "vrow");
      row.append(el("div", "v", V.metricText(t, m, lang, d.currency)));
      const dl = V.delta(V.metricValue(t, m), V.metricValue(d.prev[win], m));
      if (dl) {
        const chip = el("span", `delta ${dl.kind}`, V.deltaText(dl, lang));
        chip.title = `${vs[win]}: ${f(V.metricValue(d.prev[win], m))}`;
        row.append(chip);
      }
      tile.append(row);
      tile.append(el("div", "s", `${vs[win]} ${f(V.metricValue(d.prev[win], m))}`));
      tile.append(el("div", "s", V.metricDetail(t, m, lang, d.currency)));
      const keys = d.dimensions.key.filter((r) => r.kind === "key" && (r.windows[win].calls > 0 || r.windows[win].tokens > 0)).length;
      const models = d.dimensions.model.filter((r) => r.windows[win].calls > 0 || r.windows[win].tokens > 0).length;
      tile.append(el("div", "s", `${w.keys(keys)} · ${w.models(models)}${t.errors ? ` · ${w.errors1(t.errors)}` : ""}`));

      // a sparkline: today by the hour, the others by the day
      let sv = [];
      if (win === "today") {
        const H = d.hourly;
        const nowIdx = Math.floor((new Date(d.now) - new Date(H.start)) / 3_600_000);
        sv = H.total[m === "cacheRead" ? "cacheRead" : m].slice(H.todayIndex, nowIdx + 1);
      } else {
        const from = d.daily.days.indexOf(d.startDays[win]);
        sv = d.daily.total[m].slice(from);
      }
      tile.append(C.spark(sv, "var(--accent)", "ku-spark tile-spark"));

      if (win === "month") {
        const fc = V.monthForecast(d, m);
        if (fc.value > 0) tile.append(el("div", "s fc", `${w.forecast(f(fc.value))}${fc.thin ? ` ${w.forecastThin}` : ""}`));
        const b = m === "tokens" ? state.budget.tokens : m === "cost" ? state.budget.cost : 0;
        if (b > 0) {
          const used = fc.sofar / b;
          const pace = fc.value / b;
          const bar = el("div", "budget" + (pace > 1 ? " over" : pace > 0.85 ? " warn" : ""));
          const fill = el("i");
          fill.style.width = `${Math.min(100, used * 100)}%`;
          const mark = el("b");
          mark.style.left = `${Math.min(100, pace * 100)}%`;
          bar.append(fill, mark);
          tile.append(bar);
          tile.append(el("div", "s", `${w.budgetUsed(V.pct(used, 0))} · ${w.budgetPace(V.pct(pace, 0))} / ${f(b)}`));
        }
      }
      return tile;
    });
    $("tiles").replaceChildren(...tiles);
  }

  // ---- trend -----------------------------------------------------------------

  function paintTrend() {
    const d = state.data;
    const w = V.text(lang);
    select("range", "range", state.trendRange);
    $("trend-by").value = state.trendBy;
    const model = V.trendModel(d, { range: state.trendRange, by: state.trendBy, metric: state.metric, lang, budget: state.budget });
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || C.PALETTE[0];
    for (const s of model.series) {
      if (state.trendBy === "total") {
        s.color = s.id === "total" ? accent : s.id === "forecast" ? "#f59e0b" : "var(--faint)";
      } else {
        s.color = s.other ? C.OTHER : colorOf(state.trendBy, s.id);
      }
    }
    for (const g of model.guides) g.color = "#ef4444";
    C.line($("trend"), {
      ...model,
      height: 240,
      format: (v, axis) => f(v, axis),
      empty: w.noData,
      resetHidden: true,
    });
  }

  // ---- share & heatmap -------------------------------------------------------

  function paintShare() {
    const d = state.data;
    const w = V.text(lang);
    select("share-dim", "sdim", state.shareDim);
    select("share-win", "swin", state.shareWin);
    const items = V.shareItems(d, state.shareDim, state.shareWin, state.metric, lang).map((it) => ({ ...it, color: it.other ? C.OTHER : colorOf(state.shareDim, it.id) }));
    C.donut($("donut"), { items, format: (v) => f(v), center: `${w[state.shareWin]} · ${w[state.metric]}`, empty: w.noData });
  }

  function paintHeat() {
    const d = state.data;
    const w = V.text(lang);
    const m = state.metric;
    C.heat($("heat"), {
      values: d.heat[m],
      days: w.heatDays,
      title: (row, h, v) => `${w.heatDays[row]} ${String(h).padStart(2, "0")}:00–${String(h).padStart(2, "0")}:59\n${w[m]}: ${f(v)}`,
    });
  }

  function paintInsights() {
    const d = state.data;
    const cards = V.insights(d, state.metric, lang, d.currency).map((it) => {
      const c = el("div", "insight" + (it.tone ? ` ${it.tone}` : ""));
      c.append(el("div", "k", it.label));
      const v = el("div", "v", it.value);
      v.title = it.value;
      c.append(v);
      if (it.sub) c.append(el("div", "s", it.sub));
      return c;
    });
    $("insights").replaceChildren(...cards);
  }

  // ---- table -----------------------------------------------------------------

  function cell(t, max, isChild) {
    const d = state.data;
    const c = el("div", "cell");
    c.title = V.tooltip(t, lang, d.currency);
    const v = V.metricValue(t, state.metric);
    c.append(el("div", "num", v ? V.metricText(t, state.metric, lang, d.currency) : "—"));
    if (!isChild) c.append(el("div", "sub", v ? V.metricDetail(t, state.metric, lang, d.currency) : ""));
    const bar = el("div", "bar");
    const fill = el("i");
    fill.style.width = v && max ? `${Math.max(2, Math.round((v / max) * 100))}%` : "0";
    bar.append(fill);
    c.append(bar);
    return c;
  }

  function headRow() {
    const w = V.text(lang);
    const r = el("div", "row head-row");
    r.append(el("div", "name", w.name));
    for (const win of WINS) {
      const h = el("button", "cell sortable", w[win]);
      h.type = "button";
      h.dataset.win = win;
      if (state.sortWin === win) h.classList.add("on");
      h.append(el("span", "arrow", state.sortWin === win ? " ↓" : ""));
      r.append(h);
    }
    r.append(el("div", "trendcol", w.trendCol));
    return r;
  }

  function paintTable() {
    const d = state.data;
    const w = V.text(lang);
    const childDim = state.dim === "model" ? "key" : "model";
    const rows = V.sortRows(V.filterRows(d.dimensions[state.dim], state.query), state.metric, state.sortWin);
    const max = {};
    for (const win of WINS) max[win] = Math.max(0, ...rows.map((r) => V.metricValue(r.windows[win], state.metric)));
    const out = [headRow()];
    for (const r of rows) {
      const open = state.allOpen || state.open.has(r.id) || r.forcedOpen;
      const row = el("div", "row parent" + (open ? " open" : ""));
      row.dataset.id = r.id;
      const name = el("div", "name");
      const kids = r.children || [];
      const dot = el("span", "dot");
      dot.style.background = colorOf(state.dim, r.id);
      const twist = el("span", "twist", kids.length ? "›" : "");
      const label = V.rowLabel(r, state.dim, lang);
      const nm = el("div", "label");
      nm.append(el("span", "main", label.name));
      if (label.sub) nm.append(el("span", "subname", label.sub));
      nm.title = `${label.name}${label.sub ? `\n${label.sub}` : ""}`;
      name.append(twist, dot, nm);
      if (kids.length) name.append(el("span", "badge", String(kids.length)));
      row.append(name);
      for (const win of WINS) row.append(cell(r.windows[win], max[win], false));
      const sp = el("div", "trendcol");
      sp.append(C.spark(V.sparkValues(d, state.dim, r.id, state.metric), colorOf(state.dim, r.id)));
      row.append(sp);
      out.push(row);
      if (open) {
        const sorted = V.sortRows(kids, state.metric, state.sortWin);
        const cmax = {};
        for (const win of WINS) cmax[win] = Math.max(0, ...sorted.map((c) => V.metricValue(c.windows[win], state.metric)));
        for (const c of sorted) {
          const cr = el("div", "row child");
          const cn = el("div", "name");
          const cl = V.rowLabel(c, childDim, lang);
          const lab = el("div", "label");
          lab.append(el("span", "main", cl.name));
          if (cl.sub) lab.append(el("span", "subname", cl.sub));
          lab.title = `${cl.name}${cl.sub ? `\n${cl.sub}` : ""}`;
          cn.append(el("span", "twist"), lab);
          cr.append(cn);
          for (const win of WINS) cr.append(cell(c.windows[win], cmax[win], true));
          cr.append(el("div", "trendcol"));
          out.push(cr);
        }
      }
    }
    $("table").replaceChildren(...out);
    const none = !d.dimensions[state.dim].length;
    $("empty").hidden = rows.length > 0;
    $("empty").textContent = none ? w.empty : w.noMatch;
    $("note").textContent = state.dim === "key" ? w.keyNote : "";
    $("note").hidden = state.dim !== "key";
    $("expand").textContent = state.allOpen ? w.collapse : w.expand;
  }

  // ---- recent calls ----------------------------------------------------------

  function paintRecent() {
    const d = state.data;
    const w = V.text(lang);
    const sel = $("recent-key");
    const opts = [["", w.allKeys], ...d.dimensions.key.map((r) => [r.id, V.rowLabel(r, "key", lang).name])];
    if (!opts.some(([id]) => id === state.recentKey)) state.recentKey = "";
    sel.replaceChildren(...opts.map(([id, name]) => {
      const o = el("option", "", name);
      o.value = id;
      o.selected = id === state.recentKey;
      return o;
    }));
    sel.hidden = d.dimensions.key.length <= 1;

    const list = (d.recent || []).filter((c) => !state.recentKey || c.key === state.recentKey);
    const shown = list.slice(0, state.recentShown);
    const head = el("div", "rrow rhead");
    for (const h of [w.time, w.key, w.model, w.upstream, w.tokens, w.cost, w.status]) head.append(el("span", "", h));
    const rows = shown.map((c) => {
      const r = el("div", "rrow");
      const t = new Date(c.t);
      const sameDay = t.toDateString() === new Date(d.now).toDateString();
      r.append(el("span", "t", sameDay ? t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : `${t.getMonth() + 1}/${t.getDate()} ${t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`));
      const k = el("span", "k");
      const dot = el("span", "dot");
      dot.style.background = colorOf("key", c.key);
      k.append(dot, document.createTextNode(c.key === "none" ? "—" : c.keyName || c.key));
      k.title = c.key === "none" ? w.noKey : c.key;
      r.append(k);
      const mm = el("span", "m", c.model.includes("/") ? c.model.slice(c.model.indexOf("/") + 1) : c.model);
      mm.title = c.model;
      r.append(mm);
      const up = el("span", "u", c.upstreamName || "");
      up.title = c.upstreamName || "";
      r.append(up);
      const tk = el("span", "n", V.tokens(c.input + c.output, lang));
      tk.title = `${w.inOut(V.count(c.input), V.count(c.output))}\n${w.cacheRead}: ${V.count(c.cacheRead)}`;
      r.append(tk);
      r.append(el("span", "n", c.cost == null ? "—" : V.money(c.cost, d.currency)));
      r.append(el("span", "st " + (c.failed ? "bad" : c.handedOn ? "warn" : "ok"), c.failed ? w.fail : c.handedOn ? w.handed : w.ok));
      return r;
    });
    $("recent").replaceChildren(head, ...rows);
    if (!rows.length) $("recent").append(el("p", "empty muted", w.noData));
    $("recent-more").hidden = list.length <= state.recentShown;
  }

  function paintFoot() {
    const d = state.data;
    const w = V.text(lang);
    const src = d.source?.kind === "cli" ? w.source.cli : w.source.ledger;
    $("source").textContent = `${src} · ${w.tz(d.timeZone)}`;
    $("updated").textContent = `${w.updated(new Date(d.generatedAt).toLocaleTimeString())}${d.stale ? ` · ${w.stale}` : ""}`;
    $("error").hidden = !d.refreshError;
    if (d.refreshError) $("error").textContent = `${w.failed}: ${d.refreshError}`;
  }

  function paint() {
    select("dims", "dim", state.dim);
    select("metric", "metric", state.metric);
    if (!state.data) return;
    paintTiles();
    paintTrend();
    paintShare();
    paintHeat();
    paintInsights();
    paintTable();
    paintRecent();
    paintFoot();
  }

  // ---- loading ---------------------------------------------------------------

  let loading = false;
  async function load(fresh) {
    if (loading) return;
    loading = true;
    document.body.classList.add("loading");
    try {
      const res = await api(`api/usage${fresh ? "?fresh=1" : ""}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
      state.data = body;
      paint();
      if (body.stale) setTimeout(() => load(false), 1500);
    } catch (e) {
      $("error").hidden = false;
      $("error").textContent = `${V.text(lang).failed}: ${e.message}`;
    } finally {
      loading = false;
      document.body.classList.remove("loading");
    }
  }

  async function loadPrefs() {
    try {
      const p = await (await api("api/prefs")).json();
      if (p.dim) state.dim = p.dim;
      if (p.metric) state.metric = p.metric;
      if (p.sortWin) state.sortWin = p.sortWin;
      if (p.trendRange) state.trendRange = p.trendRange;
      if (p.trendBy) state.trendBy = p.trendBy;
      if (p.budget) state.budget = p.budget;
    } catch {}
  }

  // ---- events ----------------------------------------------------------------

  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  const pick = (attr) => (e) => e.target.closest("button")?.dataset[attr];

  on("dims", "click", (e) => {
    const v = pick("dim")(e);
    if (!v || v === state.dim) return;
    state.dim = v;
    state.open.clear();
    save();
    paint();
  });
  on("metric", "click", (e) => {
    const v = pick("metric")(e);
    if (!v || v === state.metric) return;
    state.metric = v;
    save();
    paint();
  });
  on("range", "click", (e) => {
    const v = pick("range")(e);
    if (!v || v === state.trendRange) return;
    state.trendRange = v;
    save();
    paintTrend();
  });
  on("trend-by", "change", (e) => {
    state.trendBy = e.target.value;
    save();
    paintTrend();
  });
  on("share-dim", "click", (e) => {
    const v = pick("sdim")(e);
    if (v) { state.shareDim = v; paintShare(); }
  });
  on("share-win", "click", (e) => {
    const v = pick("swin")(e);
    if (v) { state.shareWin = v; paintShare(); }
  });
  on("table", "click", (e) => {
    const sort = e.target.closest("button.sortable");
    if (sort) {
      state.sortWin = sort.dataset.win;
      save();
      paintTable();
      return;
    }
    const row = e.target.closest(".row.parent");
    if (!row) return;
    const id = row.dataset.id;
    if (state.allOpen) {
      state.allOpen = false;
      for (const r of state.data.dimensions[state.dim]) state.open.add(r.id);
    }
    if (state.open.has(id)) state.open.delete(id);
    else state.open.add(id);
    paintTable();
  });
  on("expand", "click", () => {
    state.allOpen = !state.allOpen;
    state.open.clear();
    paintTable();
  });
  on("search", "input", (e) => {
    state.query = e.target.value;
    paintTable();
  });
  on("recent-key", "change", (e) => {
    state.recentKey = e.target.value;
    state.recentShown = 15;
    paintRecent();
  });
  on("recent-more", "click", () => {
    state.recentShown += 30;
    paintRecent();
  });
  on("refresh", "click", () => load(true));

  // budget
  const showBudget = (open) => {
    $("budget-modal").hidden = !open;
    $("budget-error").hidden = true;
    if (open) {
      $("budget-tokens").value = state.budget.tokens ? String(state.budget.tokens) : "";
      $("budget-cost").value = state.budget.cost ? String(state.budget.cost) : "";
      $("budget-tokens").focus();
    }
  };
  on("budget-btn", "click", () => showBudget(true));
  on("budget-cancel", "click", () => showBudget(false));
  on("budget-clear", "click", () => {
    $("budget-tokens").value = "";
    $("budget-cost").value = "";
  });
  // Magpie's frame is sandboxed without allow-forms, where a form's submit
  // never fires: save on the button, and on Enter in either field.
  const saveBudget = () => {
    const t = V.parseAmount($("budget-tokens").value);
    const c = V.parseAmount($("budget-cost").value);
    if (Number.isNaN(t) || Number.isNaN(c)) {
      $("budget-error").hidden = false;
      $("budget-error").textContent = V.langOf(lang) === "zh" ? "请输入数字，可带 万 / 亿 / K / M / B" : "Enter a number, optionally with K / M / B";
      return;
    }
    state.budget = {};
    if (t > 0) state.budget.tokens = t;
    if (c > 0) state.budget.cost = c;
    save();
    showBudget(false);
    paint();
  };
  on("budget-save", "click", saveBudget);
  on("budget-form", "keydown", (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") {
      e.preventDefault();
      saveBudget();
    }
  });

  // export: try a download; the sandbox may refuse, so show the text too
  on("export-btn", "click", async () => {
    try {
      const res = await api(`api/export.csv?dim=${state.dim}`);
      const csv = await res.text();
      try {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        a.download = `magpie-key-usage-${state.dim}-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.append(a);
        a.click();
        a.remove();
      } catch {}
      $("export-text").value = csv.replace(/^\uFEFF/, "");
      $("export-modal").hidden = false;
      $("export-copy").textContent = V.text(lang).copy;
    } catch (e) {
      $("error").hidden = false;
      $("error").textContent = `${V.text(lang).failed}: ${e.message}`;
    }
  });
  on("export-close", "click", () => { $("export-modal").hidden = true; });
  on("export-copy", "click", async () => {
    const ta = $("export-text");
    ta.select();
    let ok = false;
    try {
      await navigator.clipboard.writeText(ta.value);
      ok = true;
    } catch {
      try { ok = document.execCommand("copy"); } catch {}
    }
    if (ok) $("export-copy").textContent = V.text(lang).copied;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      $("budget-modal").hidden = true;
      $("export-modal").hidden = true;
    }
  });

  window.magpie?.onTheme?.((t) => {
    if (t?.lang && t.lang !== lang) {
      lang = t.lang;
      words();
    }
    if (state.data) paint();
  });

  words();
  paint();
  loadPrefs().then(() => {
    paint();
    load(false);
  });
  setInterval(() => { if (!document.hidden) load(false); }, 60_000);
})();
