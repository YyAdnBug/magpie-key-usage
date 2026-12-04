// Words, number formatting and the page's derived numbers (comparisons,
// forecasts, insights, chart series), with no DOM, so the test can load it.
(function (root) {
  const DAY = 86_400_000;
  const TEXT = {
    en: {
      title: "Key usage",
      subtitle: "Tokens by gateway key and model: today, the last 7 days and this month",
      today: "Today",
      week: "Last 7 days",
      month: "This month",
      byKey: "Gateway keys",
      byModel: "Models",
      byUpstream: "Upstream accounts",
      byAgent: "Agents",
      total: "Total",
      tokens: "Tokens",
      calls: "Calls",
      cost: "Cost",
      cacheRead: "Cache read",
      errors: "Errors",
      search: "Filter…",
      name: "Name",
      trendCol: "14 days",
      noKey: "No gateway key (this computer's agents)",
      keyNote: "Calls without a gateway key are this computer's own agents; a shared gateway's clients show up by the key they call with.",
      apiKey: "API key",
      account: "Account",
      expand: "Expand all",
      collapse: "Collapse all",
      refresh: "Refresh",
      export: "Export CSV",
      budget: "Budget",
      budgetTitle: "Monthly budget",
      budgetHint: "Shown on the month card and the cumulative chart. Leave empty for none.",
      budgetTokens: "Tokens (e.g. 50000000 or 5000万 / 50M)",
      budgetCost: "Cost in USD",
      save: "Save",
      cancel: "Cancel",
      clear: "Clear",
      empty: "No calls in this month or the last 7 days.",
      noMatch: "Nothing matches the filter.",
      calls1: (n) => `${n} call${n === 1 ? "" : "s"}`,
      errors1: (n) => `${n} error${n === 1 ? "" : "s"}`,
      unpriced: (n) => `${n} unpriced`,
      inOut: (i, o) => `in ${i} · out ${o}`,
      cacheRW: (r, w) => `cache read ${r} · write ${w}`,
      updated: (t) => `Updated ${t}`,
      stale: "refreshing…",
      source: { cli: "Source: magpie usage --csv (Magpie's own accounting and prices)", ledger: "Source: usage.jsonl read directly (gateway calls have no price here)" },
      failed: "Could not read usage",
      keys: (n) => `${n} key${n === 1 ? "" : "s"}`,
      models: (n) => `${n} model${n === 1 ? "" : "s"}`,
      tz: (z) => `Days are counted in ${z}`,
      vsToday: "vs yesterday by now",
      vsWeek: "vs the 7 days before",
      vsMonth: "vs last month by now",
      newly: "new",
      flat: "no change",
      forecast: (v) => `On pace for ${v} this month`,
      forecastThin: "(little data yet)",
      budgetUsed: (p) => `${p} of budget`,
      budgetPace: (p) => `pace ${p}`,
      trend: "Trend",
      r24h: "Today",
      r7d: "7 days",
      r30d: "30 days",
      rMonth: "Month, cumulative",
      splitBy: "Split by",
      yesterday: "Yesterday",
      lastMonth: "Last month",
      thisMonth: "This month",
      forecastLine: "Forecast",
      budgetLine: "Budget",
      other: "Other",
      now: "now",
      share: "Share",
      shareKey: "By gateway key",
      shareModel: "By model",
      heat: "When calls happen (last 30 days)",
      heatDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
      recent: "Recent calls",
      allKeys: "All keys",
      more: "Show more",
      time: "Time",
      key: "Key",
      model: "Model",
      agent: "Agent",
      upstream: "Upstream",
      status: "Status",
      ok: "OK",
      fail: "Error",
      handed: "Handed on",
      insights: "Insights",
      topKeyToday: "Busiest key today",
      topModelToday: "Top model today",
      fastest: "Fastest-growing key (7d vs 7d before)",
      cacheHit: "Cache hit rate (month)",
      errorRate: "Error rate (7 days)",
      perCall: "Per call (7 days)",
      peak: "Busiest hour (30 days)",
      dailyAvg: "Daily average (month)",
      noData: "No data",
      copyHint: "Downloads may be blocked in Magpie's window: copy the CSV below instead.",
      copy: "Copy",
      copied: "Copied",
      close: "Close",
    },
    zh: {
      title: "Key 用量",
      subtitle: "按网关 Key 与模型统计 Token：今天、近 7 天、本月",
      today: "今天",
      week: "近 7 天",
      month: "本月",
      byKey: "网关 Key",
      byModel: "模型",
      byUpstream: "上游账号",
      byAgent: "Agent",
      total: "合计",
      tokens: "Token",
      calls: "调用",
      cost: "费用",
      cacheRead: "缓存读",
      errors: "错误",
      search: "筛选…",
      name: "名称",
      trendCol: "近 14 天",
      noKey: "无网关 Key（本机 Agent 直连）",
      keyNote: "没带网关 Key 的调用是本机自己的 Agent；共享网关的客户端按它们调用时用的 Key 分开统计。",
      apiKey: "API Key",
      account: "账号",
      expand: "全部展开",
      collapse: "全部收起",
      refresh: "刷新",
      export: "导出 CSV",
      budget: "预算",
      budgetTitle: "每月预算",
      budgetHint: "显示在「本月」卡片和累计曲线上，留空表示不设。",
      budgetTokens: "Token（如 50000000、5000万 或 50M）",
      budgetCost: "费用（美元）",
      save: "保存",
      cancel: "取消",
      clear: "清除",
      empty: "本月和近 7 天都没有调用记录。",
      noMatch: "没有符合筛选的项。",
      calls1: (n) => `${n} 次调用`,
      errors1: (n) => `${n} 次错误`,
      unpriced: (n) => `${n} 次无价格`,
      inOut: (i, o) => `输入 ${i} · 输出 ${o}`,
      cacheRW: (r, w) => `缓存读 ${r} · 写 ${w}`,
      updated: (t) => `更新于 ${t}`,
      stale: "正在刷新…",
      source: { cli: "数据来源：magpie usage --csv（Magpie 自己的计数与价格）", ledger: "数据来源：直接读取 usage.jsonl（网关调用在此没有价格）" },
      failed: "读取用量失败",
      keys: (n) => `${n} 个 Key`,
      models: (n) => `${n} 个模型`,
      tz: (z) => `按 ${z} 时区计算日期`,
      vsToday: "较昨天同一时刻",
      vsWeek: "较前 7 天",
      vsMonth: "较上月同期",
      newly: "新增",
      flat: "持平",
      forecast: (v) => `按当前节奏，本月预计 ${v}`,
      forecastThin: "（数据还少，仅供参考）",
      budgetUsed: (p) => `已用预算 ${p}`,
      budgetPace: (p) => `预计 ${p}`,
      trend: "用量趋势",
      r24h: "今天",
      r7d: "近 7 天",
      r30d: "近 30 天",
      rMonth: "本月累计",
      splitBy: "拆分",
      yesterday: "昨天",
      lastMonth: "上月",
      thisMonth: "本月",
      forecastLine: "预测",
      budgetLine: "预算",
      other: "其他",
      now: "现在",
      share: "占比",
      shareKey: "按网关 Key",
      shareModel: "按模型",
      heat: "调用时段分布（近 30 天）",
      heatDays: ["周一", "周二", "周三", "周四", "周五", "周六", "周日"],
      recent: "最近调用",
      allKeys: "全部 Key",
      more: "显示更多",
      time: "时间",
      key: "Key",
      model: "模型",
      agent: "Agent",
      upstream: "上游",
      status: "状态",
      ok: "成功",
      fail: "错误",
      handed: "已转交",
      insights: "洞察",
      topKeyToday: "今天用得最多的 Key",
      topModelToday: "今天用得最多的模型",
      fastest: "增长最快的 Key（近 7 天对比前 7 天）",
      cacheHit: "缓存命中率（本月）",
      errorRate: "错误率（近 7 天）",
      perCall: "平均每次调用（近 7 天）",
      peak: "最忙的时段（近 30 天）",
      dailyAvg: "日均用量（本月）",
      noData: "暂无数据",
      copyHint: "Magpie 窗口里可能无法直接下载文件，可以复制下面的 CSV。",
      copy: "复制",
      copied: "已复制",
      close: "关闭",
    },
  };

  const METRICS = ["tokens", "calls", "cost", "cacheRead"];

  function langOf(lang) {
    return String(lang || "").toLowerCase().startsWith("zh") ? "zh" : "en";
  }

  function text(lang) {
    return TEXT[langOf(lang)];
  }

  function trim(x) {
    const a = Math.abs(x);
    const s = a >= 100 ? x.toFixed(0) : a >= 10 ? x.toFixed(1) : x.toFixed(2);
    return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
  }

  function tokens(n, lang) {
    n = Number(n) || 0;
    const abs = Math.abs(n);
    if (langOf(lang) === "zh") {
      if (abs >= 1e8) return `${trim(n / 1e8)}亿`;
      if (abs >= 1e4) return `${trim(n / 1e4)}万`;
      return String(Math.round(n));
    }
    if (abs >= 1e9) return `${trim(n / 1e9)}B`;
    if (abs >= 1e6) return `${trim(n / 1e6)}M`;
    if (abs >= 1e3) return `${trim(n / 1e3)}K`;
    return String(Math.round(n));
  }

  function money(usd, currency, axis) {
    const c = currency || { code: "usd", rate: 1 };
    const v = (Number(usd) || 0) * (c.code === "cny" ? c.rate : 1);
    const sign = c.code === "cny" ? "¥" : "$";
    if (v === 0) return `${sign}0`;
    if (!axis && Math.abs(v) < 0.01) return `<${sign}0.01`;
    if (Math.abs(v) >= 1000) return `${sign}${Math.round(v).toLocaleString("en-US")}`;
    if (axis && Math.abs(v) >= 10) return `${sign}${trim(v)}`;
    return `${sign}${v.toFixed(2)}`;
  }

  function count(n) {
    return (Number(n) || 0).toLocaleString("en-US");
  }

  function pct(x, digits = 1) {
    if (!Number.isFinite(x)) return "—";
    return `${(x * 100).toFixed(digits).replace(/\.0+$/, "")}%`;
  }

  // "5000万", "50M", "1.2亿", "50,000,000" → a number
  function parseAmount(raw) {
    const s = String(raw == null ? "" : raw).trim().replace(/[,\s_]/g, "").replace(/^[$¥]/, "");
    if (!s) return 0;
    const m = s.match(/^(\d+(?:\.\d+)?)(k|m|b|万|亿)?$/i);
    if (!m) return NaN;
    const mult = { k: 1e3, m: 1e6, b: 1e9, 万: 1e4, 亿: 1e8 }[String(m[2] || "").toLowerCase()] || 1;
    return Number(m[1]) * mult;
  }

  // The one number a metric means, of a totals object.
  function metricValue(t, metric) {
    if (!t) return 0;
    switch (metric) {
      case "calls": return t.calls || 0;
      case "cost": return t.cost || 0;
      case "cacheRead": return t.cacheRead || 0;
      case "errors": return t.errors || 0;
      default: return t.tokens || 0;
    }
  }

  // A number of a metric as text; `axis` is for chart axes.
  function fmt(v, metric, lang, currency, axis) {
    switch (metric) {
      case "calls":
      case "errors":
        return axis ? tokens(v, "en") : count(Math.round(v));
      case "cost": return money(v, currency, axis);
      default: return tokens(v, lang);
    }
  }

  function metricText(t, metric, lang, currency) {
    const s = fmt(metricValue(t, metric), metric, lang, currency);
    return metric === "cost" && t.unpriced ? `${s}*` : s;
  }

  // The small second line under a number.
  function metricDetail(t, metric, lang, currency) {
    const w = text(lang);
    if (!t.calls && !t.tokens && !t.cacheRead) return "—";
    switch (metric) {
      case "calls": return `${tokens(t.tokens, lang)} · ${money(t.cost, currency)}`;
      case "cost": return `${tokens(t.tokens, lang)} · ${w.calls1(t.calls)}`;
      case "cacheRead": return `${w.tokens} ${tokens(t.tokens, lang)} · ${w.calls1(t.calls)}`;
      default: return `${w.calls1(t.calls)} · ${money(t.cost, currency)}`;
    }
  }

  function tooltip(t, lang, currency) {
    const w = text(lang);
    return [
      `${w.tokens}: ${count(t.tokens)} (${w.inOut(count(t.input), count(t.output))})`,
      w.cacheRW(count(t.cacheRead), count(t.cacheWrite)),
      `${w.calls1(t.calls)}${t.errors ? ` · ${w.errors1(t.errors)}` : ""}`,
      `${w.cost}: ${money(t.cost, currency)}${t.unpriced ? ` (${w.unpriced(t.unpriced)})` : ""}`,
    ].join("\n");
  }

  // ---- comparisons and the month's pace ------------------------------------

  // How a window compares with the same span before it.
  function delta(cur, prev) {
    cur = Number(cur) || 0;
    prev = Number(prev) || 0;
    if (!cur && !prev) return null;
    if (!prev) return { kind: "new", ratio: Infinity };
    const ratio = (cur - prev) / prev;
    if (Math.abs(ratio) < 0.005) return { kind: "flat", ratio: 0 };
    return { kind: ratio > 0 ? "up" : "down", ratio };
  }

  function deltaText(d, lang) {
    const w = text(lang);
    if (!d) return "";
    if (d.kind === "new") return w.newly;
    if (d.kind === "flat") return w.flat;
    const r = Math.abs(d.ratio);
    const p = r >= 10 ? `${Math.round(r)}×` : pct(r, r >= 1 ? 0 : 1);
    return `${d.kind === "up" ? "↑" : "↓"} ${p}`;
  }

  // The month at the pace so far: what it comes to by its end.
  function monthForecast(data, metric) {
    const start = new Date(data.starts.month).getTime();
    const end = new Date(data.monthEnd).getTime();
    const now = new Date(data.now).getTime();
    const elapsed = Math.max(0, now - start);
    const span = end - start;
    const sofar = metricValue(data.totals.month, metric);
    if (elapsed < 3_600_000 || !sofar) return { sofar, value: sofar, thin: true, frac: elapsed / span };
    return { sofar, value: (sofar * span) / elapsed, thin: elapsed < 3 * DAY, frac: elapsed / span };
  }

  // ---- labels ----------------------------------------------------------------

  function rowLabel(row, dim, lang) {
    const w = text(lang);
    if (row.kind === "none") return { name: w.noKey, sub: "" };
    if (row.kind === "key") return { name: row.label, sub: row.label !== row.id ? row.id : "" };
    if (row.kind === "model") return { name: row.label, sub: row.sub };
    if (row.kind === "account") return { name: row.label, sub: `${row.sub} · ${w.account}` };
    if (row.kind === "api-key") return { name: row.label, sub: `${row.sub} · ${w.apiKey}` };
    return { name: row.label, sub: row.sub || "" };
  }

  // A series id's name, from the table's rows, or from the id itself (a key
  // or model that was used last month only has no row).
  function labelOf(data, dim, id, lang) {
    const row = (data.dimensions[dim] || []).find((r) => r.id === id);
    if (row) return rowLabel(row, dim, lang).name;
    if (dim === "key") return id === "none" ? text(lang).noKey : id;
    if (dim === "model") return id.includes("/") ? id.slice(id.indexOf("/") + 1) : id;
    if (dim === "upstream") {
      const [p, who] = id.split("\u001f");
      return who || p;
    }
    return id;
  }

  function matches(row, q) {
    return `${row.label} ${row.id} ${row.sub || ""}`.toLowerCase().includes(q);
  }

  // Rows filtered by a query: a parent stays when it or a child matches.
  function filterRows(rows, query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return rows;
    const out = [];
    for (const r of rows) {
      if (matches(r, q)) {
        out.push(r);
        continue;
      }
      const kids = (r.children || []).filter((c) => matches(c, q));
      if (kids.length) out.push({ ...r, children: kids, forcedOpen: true });
    }
    return out;
  }

  function sortRows(rows, metric, win) {
    return [...rows].sort(
      (a, b) =>
        metricValue(b.windows[win], metric) - metricValue(a.windows[win], metric) ||
        metricValue(b.windows.month, metric) - metricValue(a.windows.month, metric) ||
        String(a.label).localeCompare(String(b.label)),
    );
  }

  // ---- chart series ----------------------------------------------------------

  function sum(a, from = 0, to = a.length) {
    let s = 0;
    for (let i = Math.max(0, from); i < Math.min(a.length, to); i += 1) s += a[i] || 0;
    return s;
  }

  // The `top` biggest series of a map over [from, to), and the rest summed
  // as one, with names. Each is {id, name, values, total}.
  function topSeries(data, map, dim, metric, from, to, top, lang) {
    const all = Object.entries(map || {}).map(([id, s]) => ({ id, values: s[metric].slice(from, to) }));
    for (const s of all) s.total = sum(s.values);
    const live = all.filter((s) => s.total > 0).sort((a, b) => b.total - a.total);
    const head = live.slice(0, top);
    const rest = live.slice(top);
    const out = head.map((s) => ({ ...s, name: labelOf(data, dim, s.id, lang) }));
    if (rest.length) {
      const values = new Array(to - from).fill(0);
      for (const s of rest) s.values.forEach((v, i) => { values[i] += v; });
      out.push({ id: "__other", name: `${text(lang).other} (${rest.length})`, values, total: sum(values), other: true });
    }
    return out;
  }

  function cumulative(values, upto) {
    let acc = 0;
    return values.map((v, i) => {
      if (upto != null && i > upto) return null;
      acc += v || 0;
      return acc;
    });
  }

  function md(dayKey) {
    const [, m, d] = dayKey.split("-");
    return `${Number(m)}/${Number(d)}`;
  }

  // A chart model with every `b` points summed into one (null stays null
  // when the whole step is in the future).
  function bucket(m, b) {
    const n = Math.ceil(m.labels.length / b);
    const out = { ...m, labels: [], ticks: [], markers: [] };
    for (let i = 0; i < n; i += 1) {
      const a = m.labels[i * b];
      const z = m.labels[Math.min(m.labels.length, (i + 1) * b) - 1];
      out.labels.push(`${a.split("–")[0]} – ${z.slice(z.lastIndexOf(" ") + 1).split("–")[0].replace(":00", ":59")}`);
    }
    out.ticks = m.ticks.map((t) => ({ i: Math.floor(t.i / b), text: t.text }));
    out.markers = m.markers.map((k) => ({ ...k, i: Math.floor(k.i / b) }));
    out.series = m.series.map((s) => {
      const values = [];
      for (let i = 0; i < n; i += 1) {
        const part = s.values.slice(i * b, (i + 1) * b);
        values.push(part.every((v) => v == null) ? null : part.reduce((x, v) => x + (v || 0), 0));
      }
      return { ...s, values };
    });
    return out;
  }

  // What the trend chart draws for a range, a split and a metric.
  //   range: 24h | 7d | 30d | month;  by: total | key | model | upstream | agent
  function trendModel(data, o) {
    const { range, by, metric, lang } = o;
    const w = text(lang);
    const top = o.top || 6;
    const nowMs = new Date(data.now).getTime();
    const out = { labels: [], ticks: [], series: [], guides: [], markers: [], keepOrder: false };

    if (range === "24h" || range === "7d") {
      const H = data.hourly;
      const start = new Date(H.start).getTime();
      const nowIdx = Math.floor((nowMs - start) / 3_600_000);
      const from = range === "24h" ? H.todayIndex : 0;
      const to = range === "24h" ? H.todayIndex + 24 : H.hours;
      for (let i = from; i < to; i += 1) {
        const d = new Date(start + i * 3_600_000);
        const hh = String(d.getHours()).padStart(2, "0");
        out.labels.push(range === "24h" ? `${hh}:00–${hh}:59` : `${d.getMonth() + 1}/${d.getDate()} ${hh}:00`);
        if (range === "24h" ? d.getHours() % 3 === 0 : d.getHours() === 0) {
          out.ticks.push({ i: i - from, text: range === "24h" ? `${hh}:00` : `${d.getMonth() + 1}/${d.getDate()}` });
        }
      }
      const cut = (vals) => vals.map((v, i) => (from + i > nowIdx ? null : v));
      if (by === "total") {
        const vals = H.total[metric].slice(from, to);
        out.series.push({ id: "total", name: range === "24h" ? w.today : w.total, values: cut(vals), area: true, total: sum(vals) });
        if (range === "24h" && from >= 24) {
          const y = H.total[metric].slice(from - 24, from);
          out.series.push({ id: "yesterday", name: w.yesterday, values: y, dashed: true, total: sum(y) });
        }
      } else {
        for (const s of topSeries(data, H[by], by, metric, from, to, top, lang)) {
          out.series.push({ ...s, values: cut(s.values) });
        }
      }
      if (range === "7d" && nowIdx >= 0 && nowIdx < H.hours) out.markers.push({ i: H.todayIndex, text: w.today });
      // Several series over 168 hours are a tangle: 3-hour steps read better.
      if (range === "7d" && by !== "total") return bucket(out, 3);
      return out;
    }

    const D = data.daily;
    const todayIdx = D.days.length - 1;
    if (range === "30d") {
      const from = Math.max(0, D.days.indexOf(data.startDays.days30));
      const to = D.days.length;
      for (let i = from; i < to; i += 1) {
        out.labels.push(D.days[i]);
        out.ticks.push({ i: i - from, text: md(D.days[i]) });
      }
      if (by === "total") {
        const vals = D.total[metric].slice(from, to);
        out.series.push({ id: "total", name: w.total, values: vals, area: true, total: sum(vals) });
        // a 7-day moving average beside the days
        const avg = vals.map((_, i) => {
          const a = Math.max(0, i - 6);
          return sum(vals, a, i + 1) / (i + 1 - a);
        });
        out.series.push({ id: "avg7", name: langOf(lang) === "zh" ? "7 日均线" : "7-day average", values: avg, dashed: true });
      } else {
        out.series = topSeries(data, D[by], by, metric, from, to, top, lang);
      }
      const mi = D.days.indexOf(data.startDays.month) - from;
      if (mi > 0) out.markers.push({ i: mi, text: md(data.startDays.month) });
      return out;
    }

    // month, cumulative, by day of month
    const mStart = new Date(data.starts.month);
    const len = Math.round((new Date(data.monthEnd) - mStart) / DAY);
    const from = D.days.indexOf(data.startDays.month);
    const upto = todayIdx - from; // today's day-of-month index
    for (let i = 0; i < len; i += 1) {
      const d = new Date(mStart.getFullYear(), mStart.getMonth(), i + 1);
      out.labels.push(`${d.getMonth() + 1}/${d.getDate()}`);
      if (i === 0 || (i + 1) % 5 === 0 || i === len - 1) out.ticks.push({ i, text: `${d.getMonth() + 1}/${d.getDate()}` });
    }
    const pad = (a) => a.concat(new Array(Math.max(0, len - a.length)).fill(0)).slice(0, len);
    if (by === "total") {
      const vals = pad(D.total[metric].slice(from, from + len));
      const cum = cumulative(vals, upto);
      out.series.push({ id: "total", name: w.thisMonth, values: cum, area: true, total: cum[upto] });
      const pFrom = D.days.indexOf(data.startDays.prevMonth);
      if (pFrom >= 0) {
        const pv = D.total[metric].slice(pFrom, from);
        const pc = cumulative(pv).slice(0, len);
        out.series.push({ id: "last", name: w.lastMonth, values: pad(pc).map((v, i) => (i < pc.length ? v : null)), dashed: true, total: pc.at(-1) });
      }
      const f = monthForecast(data, metric);
      if (f.value > 0 && upto < len - 1) {
        const fc = new Array(len).fill(null);
        const base = cum[upto] || 0;
        const perDay = (f.value - base) / (len - 1 - upto);
        for (let i = upto; i < len; i += 1) fc[i] = base + perDay * (i - upto);
        out.series.push({ id: "forecast", name: w.forecastLine, values: fc, dashed: true, forecast: true, total: f.value });
      }
      const b = o.budget && (metric === "tokens" ? o.budget.tokens : metric === "cost" ? o.budget.cost : 0);
      if (b > 0) out.guides.push({ id: "budget", name: w.budgetLine, value: b });
    } else {
      for (const s of topSeries(data, D[by], by, metric, from, Math.min(D.days.length, from + len), top, lang)) {
        const cum = cumulative(pad(s.values), upto);
        out.series.push({ ...s, values: cum, total: cum[upto] });
      }
    }
    out.markers.push({ i: upto, text: w.now });
    out.keepOrder = by === "total";
    return out;
  }

  // The last `n` days of one row's metric, for a table sparkline.
  function sparkValues(data, dim, id, metric, n = 14) {
    const s = data.daily[dim] && data.daily[dim][id];
    if (!s) return new Array(n).fill(0);
    return s[metric].slice(-n);
  }

  // The donut's slices: the top few of a dimension in a window, and the rest.
  function shareItems(data, dim, win, metric, lang, top = 6) {
    const rows = (data.dimensions[dim] || [])
      .map((r) => ({ r, v: metricValue(r.windows[win], metric) }))
      .filter((x) => x.v > 0)
      .sort((a, b) => b.v - a.v);
    const out = rows.slice(0, top).map(({ r, v }) => {
      const l = rowLabel(r, dim, lang);
      return { id: r.id, name: l.name, sub: l.sub, value: v };
    });
    const rest = rows.slice(top);
    if (rest.length) out.push({ id: "__other", name: `${text(lang).other} (${rest.length})`, value: rest.reduce((a, b) => a + b.v, 0), other: true });
    return out;
  }

  // ---- insights --------------------------------------------------------------

  function insights(data, metric, lang, currency) {
    const w = text(lang);
    const f = (v, m = metric) => fmt(v, m, lang, currency);
    const out = [];
    const topOf = (dim, win) => {
      const rows = (data.dimensions[dim] || []).filter((r) => metricValue(r.windows[win], metric) > 0);
      rows.sort((a, b) => metricValue(b.windows[win], metric) - metricValue(a.windows[win], metric));
      return rows[0];
    };
    const tk = topOf("key", "today");
    const totToday = metricValue(data.totals.today, metric);
    out.push(tk
      ? { id: "topKey", label: w.topKeyToday, value: rowLabel(tk, "key", lang).name, sub: `${f(metricValue(tk.windows.today, metric))} · ${pct(metricValue(tk.windows.today, metric) / (totToday || 1), 0)}` }
      : { id: "topKey", label: w.topKeyToday, value: w.noData, sub: "" });
    const tm = topOf("model", "today");
    out.push(tm
      ? { id: "topModel", label: w.topModelToday, value: tm.label, sub: `${tm.sub} · ${f(metricValue(tm.windows.today, metric))}` }
      : { id: "topModel", label: w.topModelToday, value: w.noData, sub: "" });

    // growth: the last 7 days against the 7 before, per key
    let best = null;
    for (const [id, s] of Object.entries(data.daily.key || {})) {
      const v = s[metric];
      const n = v.length;
      const cur = sum(v, n - 7, n);
      const before = sum(v, n - 14, n - 7);
      if (!cur) continue;
      const g = before ? (cur - before) / before : Infinity;
      const score = before ? g : Number.MAX_SAFE_INTEGER - 1 / cur;
      if (!best || score > best.score) best = { id, cur, before, g, score };
    }
    if (best) {
      const d = delta(best.cur, best.before);
      out.push({ id: "growth", label: w.fastest, value: labelOf(data, "key", best.id, lang), sub: `${f(best.cur)} · ${deltaText(d, lang)}`, tone: d && d.kind === "up" ? "up" : d && d.kind === "down" ? "down" : "" });
    }

    const m = data.totals.month;
    const prompt = m.input + m.cacheRead + m.cacheWrite;
    out.push({ id: "cache", label: w.cacheHit, value: prompt ? pct(m.cacheRead / prompt) : "—", sub: w.cacheRW(tokens(m.cacheRead, lang), tokens(m.cacheWrite, lang)) });

    const wk = data.totals.week;
    out.push({ id: "errors", label: w.errorRate, value: wk.calls ? pct(wk.errors / wk.calls) : "—", sub: `${w.errors1(wk.errors)} / ${w.calls1(wk.calls)}`, tone: wk.calls && wk.errors / wk.calls > 0.05 ? "down" : "" });
    out.push({ id: "perCall", label: w.perCall, value: wk.calls ? `${tokens(wk.tokens / wk.calls, lang)} ${w.tokens}` : "—", sub: wk.calls ? money(wk.cost / wk.calls, currency) : "" });

    const byHour = new Array(24).fill(0);
    (data.heat[metric] || []).forEach((v, i) => { byHour[i % 24] += v; });
    const peak = byHour.indexOf(Math.max(...byHour));
    const peakTotal = sum(byHour);
    out.push({ id: "peak", label: w.peak, value: peakTotal ? `${String(peak).padStart(2, "0")}:00–${String(peak).padStart(2, "0")}:59` : "—", sub: peakTotal ? `${pct(byHour[peak] / peakTotal, 0)} · ${f(byHour[peak])}` : "" });

    const days = Math.max(1, Math.round((new Date(data.starts.today) - new Date(data.starts.month)) / DAY) + 1);
    out.push({ id: "avg", label: w.dailyAvg, value: f(metricValue(m, metric) / days), sub: langOf(lang) === "zh" ? `本月已过 ${days} 天` : `${days} day${days === 1 ? "" : "s"} so far` });
    return out;
  }

  const api = {
    TEXT, METRICS, langOf, text, tokens, money, count, pct, parseAmount,
    metricValue, fmt, metricText, metricDetail, tooltip,
    delta, deltaText, monthForecast,
    rowLabel, labelOf, filterRows, sortRows,
    trendModel, sparkValues, shareItems, insights, topSeries, cumulative,
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.KeyUsageView = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
