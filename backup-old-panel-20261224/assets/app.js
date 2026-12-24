const $ = (id) => document.getElementById(id);

const FUNDS = [
  { code: "513100", name: "纳指ETF国泰", group: "纳指100", color: "#60a5fa" },
  { code: "513300", name: "纳斯达克ETF华夏", group: "纳指100", color: "#38bdf8" },
  { code: "159696", name: "纳指ETF易方达", group: "纳指100", color: "#22d3ee" },
  { code: "159660", name: "纳指ETF汇添富", group: "纳指100", color: "#34d399" },
  { code: "159941", name: "纳指ETF广发", group: "纳指100", color: "#4ade80" },
  { code: "159501", name: "纳指ETF嘉实", group: "纳指100", color: "#2dd4bf" },
  { code: "159513", name: "纳斯达克100ETF大成", group: "纳指100", color: "#14b8a6" },
  { code: "159632", name: "纳斯达克ETF华安", group: "纳指100", color: "#818cf8" },
  { code: "159659", name: "纳斯达克100ETF招商", group: "纳指100", color: "#a78bfa" },
  { code: "159509", name: "纳指科技ETF景顺", group: "纳指科技", color: "#f97316" },
  { code: "513500", name: "标普500ETF博时", group: "标普500", color: "#f472b6" },
  { code: "513650", name: "标普500ETF南方", group: "标普500", color: "#ec4899" },
  { code: "159612", name: "标普500ETF国泰", group: "标普500", color: "#c084fc" },
  { code: "159655", name: "标普500ETF华夏", group: "标普500", color: "#e879f9" },
  { code: "159577", name: "美国50ETF汇添富", group: "标普500", color: "#fb923c" },
];

const state = {
  quotes: new Map(),
  histories: {},
  navs: {},
  rsi: {},
  signals: {},
  group: "all",
};

function fmt(n, digits = 3) {
  if (n === null || n === undefined || Number.isNaN(n)) return "--";
  return Number(n).toFixed(digits);
}

function pct(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "--";
  return (n * 100).toFixed(2) + "%";
}

function cls(n) {
  if (n === null || n === undefined) return "";
  return n >= 0 ? "up" : "down";
}

function marketPrefix(code) {
  return /^(51|58|56|50)/.test(code) ? "sh" : "sz";
}

function toFloat(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function visibleFunds() {
  return FUNDS.filter(f => state.group === "all" || f.group === state.group);
}

async function fetchQuotes() {
  const symbols = FUNDS.map(f => marketPrefix(f.code) + f.code).join(",");
  const resp = await fetch(`https://qt.gtimg.cn/q=${symbols}`);
  if (!resp.ok) throw new Error("行情接口请求失败");
  const buf = await resp.arrayBuffer();
  const text = new TextDecoder("gbk").decode(buf);
  const quotes = new Map();

  text.trim().split(";").forEach(line => {
    if (!line.includes('="')) return;
    const symbol = line.split("=")[0].replace("v_", "");
    const a = line.split('="')[1].replace(/";\s*$/, "").split("~");
    if (a.length < 82) return;
    const last = toFloat(a[3]);
    const iopv = toFloat(a[78]);
    const nav = toFloat(a[81]);
    const code = symbol.slice(-6);
    quotes.set(code, {
      code,
      symbol,
      name: a[1],
      last,
      prev_close: toFloat(a[4]),
      open: toFloat(a[5]),
      high: toFloat(a[33]),
      low: toFloat(a[34]),
      change: toFloat(a[31]),
      change_pct: toFloat(a[32]),
      time: a[30] || "--",
      iopv,
      nav,
      premium_iopv: last && iopv ? last / iopv - 1 : null,
      premium_nav: last && nav ? last / nav - 1 : null,
      amount_wan: toFloat(a[57]),
    });
  });
  return quotes;
}

async function fetchHistory(code, days = 120) {
  const symbol = marketPrefix(code) + code;
  const resp = await fetch(`https://proxy.finance.qq.com/ifzqgtimg/appstock/app/newfqkline/get?param=${symbol},day,,,${days},qfq`);
  if (!resp.ok) throw new Error(`${code} 历史行情请求失败`);
  const payload = await resp.json();
  const data = (payload.data || {})[symbol] || {};
  const rows = data.day || data.qfqday || [];
  return rows.filter(row => row.length >= 6).map(row => ({
    date: row[0],
    open: toFloat(row[1]),
    close: toFloat(row[2]),
    high: toFloat(row[3]),
    low: toFloat(row[4]),
    volume: toFloat(row[5]),
  }));
}

function fetchNav(code) {
  return new Promise((resolve, reject) => {
    const old = document.getElementById("navScript");
    if (old) old.remove();
    const script = document.createElement("script");
    script.id = "navScript";
    script.src = `https://fund.eastmoney.com/pingzhongdata/${code}.js?r=${Date.now()}`;
    script.onload = () => {
      const arr = window.Data_netWorthTrend || [];
      resolve(arr.map(item => ({
        date: new Date(item.x).toISOString().slice(0, 10),
        nav: toFloat(item.y),
        change_pct: toFloat(item.equityReturn),
      })).slice(-120));
    };
    script.onerror = () => reject(new Error(`${code} 净值数据加载失败`));
    document.head.appendChild(script);
  });
}

function rsi(values, n = 14) {
  if (values.length <= n) return null;
  const gains = [], losses = [];
  for (let i = 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    gains.push(Math.max(diff, 0));
    losses.push(Math.max(-diff, 0));
  }
  const avgGain = gains.slice(-n).reduce((a, b) => a + b, 0) / n;
  const avgLoss = losses.slice(-n).reduce((a, b) => a + b, 0) / n;
  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

function latestMA(values, n) {
  if (values.length < n) return null;
  const slice = values.slice(-n);
  return slice.reduce((a, b) => a + b, 0) / n;
}

function evaluateFund(fund) {
  const quote = state.quotes.get(fund.code);
  const history = state.histories[fund.code] || [];
  const closes = history.map(x => x.close).filter(x => x !== null);
  const close = closes[closes.length - 1];
  const ma5 = latestMA(closes, 5);
  const ma10 = latestMA(closes, 10);
  const ma20 = latestMA(closes, 20);
  const rsiValue = state.rsi[fund.code];

  let score = 0;
  if (close && ma5) score += close > ma5 ? 10 : -8;
  if (close && ma10) score += close > ma10 ? 10 : -8;
  if (close && ma20) score += close > ma20 ? 10 : -8;
  if (ma5 && ma10) score += ma5 > ma10 ? 5 : -4;
  if (ma10 && ma20) score += ma10 > ma20 ? 5 : -4;

  if (rsiValue !== null) {
    if (rsiValue > 70) score -= 12;
    else if (rsiValue < 30) score -= 8;
    else if (rsiValue >= 50) score += 5;
  }

  const premium = quote?.premium_iopv;
  if (premium !== null && premium !== undefined) {
    const p = premium * 100;
    if (p > 25) score -= 35;
    else if (p > 15) score -= 22;
    else if (p > 10) score -= 10;
  }

  if (quote?.change_pct !== null && quote?.change_pct !== undefined) {
    score += quote.change_pct >= 0 ? 5 : -5;
  }

  score = Math.max(-100, Math.min(100, Math.round(score)));
  const signal = score >= 15 ? "bull" : score <= -15 ? "caution" : "neutral";
  const label = signal === "bull" ? "偏多观察" : signal === "caution" ? "偏谨慎" : "中性观望";
  return { score, signal, label, ma5, ma10, ma20, rsi: rsiValue };
}

function alignSeries(rows, dates, key) {
  const map = new Map(rows.map(r => [r.date, r[key]]));
  return dates.map(date => ({ date, value: map.has(date) ? map.get(date) : null }));
}

function normalizeSeries(series) {
  const base = series.find(x => x.value !== null)?.value;
  if (!base) return series;
  return series.map(x => ({ ...x, value: x.value === null ? null : x.value / base * 100 }));
}

function allDates(rowsList, key) {
  const dates = new Set();
  rowsList.forEach(rows => rows.forEach(r => dates.add(r.date)));
  return [...dates].sort();
}

async function load() {
  $("status").textContent = "正在加载公开行情与历史行情……";
  try {
    state.quotes = await fetchQuotes();
    await Promise.all(FUNDS.map(async f => {
      const history = await fetchHistory(f.code, 120);
      state.histories[f.code] = history;
      state.rsi[f.code] = rsi(history.map(x => x.close).filter(x => x !== null));
    }));
    FUNDS.forEach(f => { state.signals[f.code] = evaluateFund(f); });
    render();
    $("status").textContent = "行情与历史走势已加载，正在补充基金净值……";
    for (const f of FUNDS) {
      try {
        state.navs[f.code] = await fetchNav(f.code);
      } catch {
        state.navs[f.code] = [];
      }
      renderNavChart();
      renderTable();
    }
    $("status").textContent = `已加载 ${FUNDS.length} 只基金；行情时间以各基金最新场内报价为准。`;
  } catch (err) {
    $("status").textContent = err.message;
  }
}

function render() {
  renderSummary();
  renderPriceChart();
  renderPremiumChart();
  renderNavChart();
  renderTable();
}

function renderSummary() {
  const list = visibleFunds()
    .map(f => ({ fund: f, quote: state.quotes.get(f.code), signal: state.signals[f.code] }))
    .filter(x => x.quote && x.signal);
  const bull = list.filter(x => x.signal.signal === "bull");
  const neutral = list.filter(x => x.signal.signal === "neutral");
  const caution = list.filter(x => x.signal.signal === "caution");
  const avgScore = list.length ? list.reduce((sum, x) => sum + x.signal.score, 0) / list.length : null;
  const avgPremium = list.length ? list.reduce((sum, x) => sum + (x.quote.premium_iopv || 0), 0) / list.length : null;
  const strongest = [...list].sort((a, b) => b.signal.score - a.signal.score)[0];
  const cards = [
    { label: "偏多观察", value: String(bull.length), sub: strongest && strongest.signal.signal === "bull" ? strongest.fund.name : "趋势与均线相对占优" },
    { label: "中性观望", value: String(neutral.length), sub: "信号未形成明确方向" },
    { label: "偏谨慎", value: String(caution.length), sub: "趋势、RSI 或溢价风险扣分较多" },
    { label: "平均信号分", value: avgScore === null ? "--" : fmt(avgScore, 1), sub: `平均溢价 ${pct(avgPremium)}；分数仅作规则参考` },
  ];
  $("summary").innerHTML = cards.map(c => `
    <article class="card">
      <div class="label">${c.label}</div>
      <div class="value">${c.value}</div>
      <div class="sub">${c.sub}</div>
    </article>`).join("");
}

function setupSvg(svg) {
  const ns = "http://www.w3.org/2000/svg";
  const add = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    svg.appendChild(el);
    return el;
  };
  return { ns, add };
}

function renderLegend(el, funds) {
  el.innerHTML = funds.map(f => `
    <span class="legend-item"><span class="dot" style="background:${f.color}"></span>${f.code} ${f.name}</span>
  `).join("");
}

function renderPriceChart() {
  const svg = $("priceChart");
  svg.innerHTML = "";
  const funds = visibleFunds();
  renderLegend($("priceLegend"), funds);
  const dates = allDates(funds.map(f => state.histories[f.code] || []), "close");
  const seriesByFund = funds.map(f => ({
    fund: f,
    series: normalizeSeries(alignSeries(state.histories[f.code] || [], dates, "close")),
  }));
  const values = seriesByFund.flatMap(s => s.series.map(x => x.value)).filter(v => v !== null);
  if (!dates.length || !values.length) return;

  const W = 960, H = 380, pad = 46;
  const min = Math.min(...values), max = Math.max(...values);
  const x = i => pad + i * ((W - pad * 2) / Math.max(dates.length - 1, 1));
  const y = v => H - pad - ((v - min) / (max - min || 1)) * (H - pad * 2);
  const { add } = setupSvg(svg);

  for (let i = 0; i <= 4; i++) {
    const yy = pad + i * ((H - pad * 2) / 4);
    add("line", { x1: pad, y1: yy, x2: W - pad, y2: yy, stroke: "#2d3b55" });
    const text = add("text", { x: 8, y: yy + 4, fill: "#9fb0c7", "font-size": 11 });
    text.textContent = (min + (max - min) * i / 4).toFixed(1);
  }

  seriesByFund.forEach(({ fund, series }) => {
    let d = "", pen = false;
    series.forEach((p, i) => {
      if (p.value === null) { pen = false; return; }
      d += `${pen ? " L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`;
      pen = true;
    });
    add("path", { d, fill: "none", stroke: fund.color, "stroke-width": 2.2 });
  });

  [0, Math.floor(dates.length / 2), dates.length - 1].forEach(i => {
    const text = add("text", { x: x(i), y: H - 12, fill: "#9fb0c7", "font-size": 11, "text-anchor": "middle" });
    text.textContent = dates[i]?.slice(5) || "";
  });
}

function renderPremiumChart() {
  const svg = $("premiumChart");
  svg.innerHTML = "";
  const rows = visibleFunds()
    .map(f => ({ fund: f, quote: state.quotes.get(f.code) }))
    .filter(x => x.quote && x.quote.premium_iopv !== null)
    .sort((a, b) => b.quote.premium_iopv - a.quote.premium_iopv);
  if (!rows.length) return;

  const W = 460, rowH = 20, padTop = 12, labelW = 118, barW = 230;
  const max = Math.max(...rows.map(x => x.quote.premium_iopv * 100), 1);
  const { add } = setupSvg(svg);

  rows.forEach((row, i) => {
    const y = padTop + i * rowH;
    const premium = row.quote.premium_iopv * 100;
    const bar = Math.max(premium / max * barW, 2);
    const name = add("text", { x: 0, y: y + 13, fill: "#e5edf7", "font-size": 11 });
    name.textContent = row.fund.code;
    add("rect", { x: labelW, y: y + 4, width: bar, height: 10, rx: 5, fill: row.fund.color });
    const value = add("text", { x: labelW + bar + 6, y: y + 13, fill: "#9fb0c7", "font-size": 11 });
    value.textContent = premium.toFixed(1) + "%";
  });
}

function renderNavChart() {
  const svg = $("navChart");
  svg.innerHTML = "";
  const funds = visibleFunds();
  renderLegend($("navLegend"), funds);
  const rowsList = funds.map(f => state.navs[f.code] || []);
  const dates = allDates(rowsList, "nav");
  const seriesByFund = funds.map(f => ({
    fund: f,
    series: normalizeSeries(alignSeries(state.navs[f.code] || [], dates, "nav")),
  }));
  const values = seriesByFund.flatMap(s => s.series.map(x => x.value)).filter(v => v !== null);
  if (!dates.length || !values.length) return;

  const W = 460, H = 260, pad = 34;
  const min = Math.min(...values), max = Math.max(...values);
  const x = i => pad + i * ((W - pad * 2) / Math.max(dates.length - 1, 1));
  const y = v => H - pad - ((v - min) / (max - min || 1)) * (H - pad * 2);
  const { add } = setupSvg(svg);

  seriesByFund.forEach(({ fund, series }) => {
    let d = "", pen = false;
    series.forEach((p, i) => {
      if (p.value === null) { pen = false; return; }
      d += `${pen ? " L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`;
      pen = true;
    });
    add("path", { d, fill: "none", stroke: fund.color, "stroke-width": 1.8 });
  });
}

function renderTable() {
  const rows = visibleFunds()
    .map(f => ({ fund: f, quote: state.quotes.get(f.code), signal: state.signals[f.code] }))
    .filter(x => x.quote && x.signal);
  $("fundRows").innerHTML = rows.map(({ fund, quote, signal }) => {
    const navRows = state.navs[fund.code] || [];
    const navDate = navRows.length ? navRows[navRows.length - 1].date : "--";
    const rsiValue = state.rsi[fund.code];
    return `
      <tr>
        <td><span class="dot" style="background:${fund.color}"></span><span class="fund-name">${quote.name}</span><span class="fund-code">${fund.code}</span></td>
        <td><span class="group-tag">${fund.group}</span></td>
        <td>${fmt(quote.last)}</td>
        <td class="${cls(quote.change)}">${pct(quote.change_pct / 100)}</td>
        <td>${fmt(quote.iopv)}</td>
        <td>${fmt(quote.nav)}<div class="group-tag">${navDate}</div></td>
        <td class="${cls(quote.premium_iopv)}">${pct(quote.premium_iopv)}</td>
        <td><span class="badge ${signal.signal}">${signal.label} · ${signal.score}</span></td>
        <td>${rsiValue === null ? "--" : fmt(rsiValue, 1)}</td>
      </tr>`;
  }).join("");

  $("note").textContent = "信号由均线趋势、RSI、溢价率和当日涨跌按固定规则打分生成，仅用于观察强弱与风险，不等于买入、卖出或持有建议。QDII 净值通常滞后披露；IOPV 为盘中参考净值，底层海外市场休市时可能更新不及时。本看板仅整理公开信息，不构成投资建议。";
}

document.querySelectorAll(".chip").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach(x => x.classList.remove("active"));
    btn.classList.add("active");
    state.group = btn.dataset.group;
    render();
  });
});

$("refreshBtn").addEventListener("click", load);
load();
