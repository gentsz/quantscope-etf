const $ = (id) => document.getElementById(id);

const FUNDS = [
  { code: "513100", name: "纳指ETF国泰", group: "纳指100", color: "#8dbfe8", fee: "0.80%" },
  { code: "513300", name: "纳斯达克ETF华夏", group: "纳指100", color: "#7ecfc0", fee: "0.80%" },
  { code: "159696", name: "纳指ETF易方达", group: "纳指100", color: "#9fd6e8", fee: "0.60%" },
  { code: "159660", name: "纳指ETF汇添富", group: "纳指100", color: "#a7e0cf", fee: "0.65%" },
  { code: "159941", name: "纳指ETF广发", group: "纳指100", color: "#b8d98f", fee: "1.00%" },
  { code: "159501", name: "纳指ETF嘉实", group: "纳指100", color: "#86c7e0", fee: "0.60%" },
  { code: "159513", name: "纳斯达克100ETF大成", group: "纳指100", color: "#6fc4b4", fee: "1.00%" },
  { code: "159632", name: "纳斯达克ETF华安", group: "纳指100", color: "#a9b0e8", fee: "0.80%" },
  { code: "159659", name: "纳斯达克100ETF招商", group: "纳指100", color: "#c0a6e8", fee: "0.65%" },
  { code: "159509", name: "纳指科技ETF景顺", group: "纳指科技", color: "#f0947c", fee: "1.00%" },
  { code: "513500", name: "标普500ETF博时", group: "标普500", color: "#f2a0b8", fee: "0.80%" },
  { code: "513650", name: "标普500ETF南方", group: "标普500", color: "#e8a7c8", fee: "0.75%" },
  { code: "159612", name: "标普500ETF国泰", group: "标普500", color: "#c3aeee", fee: "0.75%" },
  { code: "159655", name: "标普500ETF华夏", group: "标普500", color: "#e0b0d8", fee: "0.75%" },
  { code: "159577", name: "美国50ETF汇添富", group: "标普500", color: "#f5c88a", fee: "0.65%" },
];

const RANGES = [
  { key: "day", label: "1日", days: 1, mode: "minute" },
  { key: "week", label: "1周", days: 5 },
  { key: "month", label: "1月", days: 20 },
  { key: "quarter", label: "1季度", days: 60 },
  { key: "year", label: "1年", days: 250 },
  { key: "two-year", label: "2年", days: 500 },
  { key: "three-year", label: "3年", days: 750 },
];

const PERIODS = [
  { key: "week", label: "1周", days: 5 },
  { key: "month", label: "1月", days: 20 },
  { key: "quarter", label: "1季度", days: 60 },
  { key: "year", label: "1年", days: 250 },
  { key: "two-year", label: "2年", days: 500 },
  { key: "three-year", label: "3年", days: 750 },
];

const INDICES = [
  { symbol: "usNDX", label: "纳斯达克100", short: "NDX" },
  { symbol: "usINX", label: "标普500", short: "S&P 500" },
];

const state = {
  quotes: new Map(),
  indices: new Map(),
  histories: {},
  intraday: {},
  navs: {},
  rsi: {},
  signals: {},
  group: "all",
  rangeKey: "month",
  days: 20,
  activeCode: null,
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

function currentRange() {
  return RANGES.find(r => r.key === state.rangeKey) || RANGES[2];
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
    const symbol = line.split("=")[0].replace("v_", "").trim();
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
      size_yi: toFloat(a[44]),
      amount_wan: toFloat(a[57]),
    });
  });
  return quotes;
}

async function fetchIndices() {
  const symbols = INDICES.map(x => x.symbol).join(",");
  const resp = await fetch(`https://qt.gtimg.cn/q=${symbols}`);
  if (!resp.ok) throw new Error("指数行情接口请求失败");
  const buf = await resp.arrayBuffer();
  const text = new TextDecoder("gbk").decode(buf);
  const indices = new Map();

  text.trim().split(";").forEach(line => {
    if (!line.includes('="')) return;
    const symbol = line.split("=")[0].replace("v_", "").trim();
    const meta = INDICES.find(x => x.symbol === symbol);
    const a = line.split('="')[1].replace(/";\s*$/, "").split("~");
    if (!meta || a.length < 35) return;
    indices.set(symbol, {
      symbol,
      name: a[1] || meta.label,
      last: toFloat(a[3]),
      prev_close: toFloat(a[4]),
      open: toFloat(a[5]),
      high: toFloat(a[33]),
      low: toFloat(a[34]),
      change: toFloat(a[31]),
      change_pct: toFloat(a[32]),
      time: a[30] || "--",
    });
  });
  return indices;
}

async function fetchHistory(code, days = 750) {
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

async function fetchIntraday(code) {
  const symbol = marketPrefix(code) + code;
  try {
    const resp = await fetch(`https://proxy.finance.qq.com/ifzqgtimg/appstock/app/kline/mkline?param=${symbol},m1,,320`);
    if (!resp.ok) throw new Error(`${code} 分钟线请求失败`);
    const payload = await resp.json();
    const data = (payload.data || {})[symbol] || {};
    const allRows = (data.m1 || []).filter(row => row.length >= 3);
    const lastDay = String(allRows.at(-1)?.[0] || "").slice(0, 8);
    const rows = allRows.filter(row => String(row[0]).startsWith(lastDay));
    if (rows.length >= 2) {
      return rows.map(row => ({
        date: `${row[0].slice(8, 10)}:${row[0].slice(10, 12)}`,
        close: toFloat(row[2]),
      }));
    }
  } catch {
    // 分钟线不可用时退回最近两个日线点，保证 1 日区间仍有走势。
  }
  return (state.histories[code] || []).slice(-2).map(row => ({ date: row.date, close: row.close }));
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

function slicedRows(code) {
  const range = currentRange();
  if (range.mode === "minute") return state.intraday[code] || [];
  return (state.histories[code] || []).slice(-range.days);
}

function closesOf(rows) {
  return rows.map(x => x.close).filter(x => x !== null);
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

function periodReturn(fund) {
  const closes = closesOf(slicedRows(fund.code));
  if (closes.length < 2) return null;
  return closes[closes.length - 1] / closes[0] - 1;
}

function returnForDays(code, days) {
  const closes = closesOf((state.histories[code] || []).slice(-days));
  if (closes.length < 2) return null;
  return closes[closes.length - 1] / closes[0] - 1;
}

function allDates(rowsList, key) {
  const dates = new Set();
  rowsList.forEach(rows => rows.forEach(r => dates.add(r.date)));
  return [...dates].sort();
}

async function load() {
  $("status").textContent = "正在加载公开行情与历史走势……";
  try {
    [state.quotes, state.indices] = await Promise.all([fetchQuotes(), fetchIndices()]);
    await Promise.all(FUNDS.map(async f => {
      const history = await fetchHistory(f.code, 750);
      state.histories[f.code] = history;
      state.rsi[f.code] = rsi(history.map(x => x.close).filter(x => x !== null));
    }));
    FUNDS.forEach(f => { state.signals[f.code] = evaluateFund(f); });
    await Promise.all(FUNDS.map(async f => {
      state.intraday[f.code] = await fetchIntraday(f.code);
    }));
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

function renderIndices() {
  const panel = $("indexStrip");
  if (!state.indices.size) {
    panel.innerHTML = "";
    return;
  }
  panel.innerHTML = INDICES.map(meta => {
    const q = state.indices.get(meta.symbol);
    if (!q) return "";
    return `
      <article class="index-card">
        <div class="index-head">
          <div class="index-name">${q.name}</div>
          <div class="index-code">${meta.short}</div>
        </div>
        <div class="index-price">${fmt(q.last, 2)}</div>
        <div class="index-change ${cls(q.change)}">
          <span>${fmt(q.change, 2)}</span>
          <span>${pct((q.change_pct || 0) / 100)}</span>
        </div>
        <div class="index-time">行情时间：${q.time}</div>
      </article>`;
  }).join("");
}

function renderPremiumTable() {
  const body = $("premiumRows");
  if (!body) return;
  const rows = visibleFunds()
    .map(f => ({ fund: f, quote: state.quotes.get(f.code) }))
    .filter(x => x.quote && x.quote.premium_iopv !== null)
    .sort((a, b) => b.quote.premium_iopv - a.quote.premium_iopv);

  body.innerHTML = rows.map(({ fund, quote }) => {
    const premium = quote.premium_iopv;
    const pill = premium > 0.20 ? "premium-high" : premium > 0.10 ? "premium-mid" : "premium-low";
    const size = quote.size_yi ? `${Math.round(quote.size_yi)}亿` : "--";
    return `
      <tr>
        <td><span class="dot" style="background:${fund.color}"></span><span class="fund-name">${quote.name}</span><span class="fund-code">${fund.code}</span></td>
        <td class="${cls(quote.change)}">${pct(quote.change_pct / 100)}</td>
        <td>${fmt(quote.nav, 4)}</td>
        <td><span class="premium-pill ${pill}">${pct(premium)}</span></td>
        <td class="muted-cell">${size}</td>
        <td class="muted-cell">${fund.fee || "--"}</td>
      </tr>`;
  }).join("");
}

function render() {
  renderIndices();
  renderPremiumTable();
  renderMetrics();
  renderDetail();
  renderLegend($("priceLegend"), visibleFunds());
  renderRank();
  renderPriceChart();
  renderPremiumChart();
  renderNavChart();
  renderPeriodTable();
  renderTable();
}

function metricRows() {
  return visibleFunds()
    .map(f => ({ fund: f, quote: state.quotes.get(f.code), returnRate: periodReturn(f), signal: state.signals[f.code] }))
    .filter(x => x.quote);
}

function renderMetrics() {
  const rows = metricRows();
  if (!rows.length) {
    $("metrics").innerHTML = "";
    return;
  }
  const avgReturn = rows.reduce((sum, x) => sum + (x.returnRate || 0), 0) / rows.length;
  const best = [...rows].sort((a, b) => (b.returnRate || -999) - (a.returnRate || -999))[0];
  const avgChange = rows.reduce((sum, x) => sum + (x.quote.change_pct || 0), 0) / rows.length / 100;
  const avgPremium = rows.reduce((sum, x) => sum + (x.quote.premium_iopv || 0), 0) / rows.length;

  const cards = [
    { label: "区间平均涨跌", value: pct(avgReturn), sub: `${currentRange().label} 归一价格平均表现`, cls: cls(avgReturn) },
    { label: "区间最强", value: best?.fund.name || "--", sub: best ? `区间 ${pct(best.returnRate)}` : "", cls: cls(best?.returnRate) },
    { label: "今日平均涨跌", value: pct(avgChange), sub: "按场内最新报价的今日涨跌幅计算", cls: cls(avgChange) },
    { label: "平均 IOPV 溢价", value: pct(avgPremium), sub: "溢价越高，价格偏离参考净值的风险越大", cls: cls(avgPremium) },
  ];
  $("metrics").innerHTML = cards.map(c => `
    <article class="metric">
      <div class="label">${c.label}</div>
      <div class="value ${c.cls || ""}">${c.value}</div>
      <div class="sub">${c.sub}</div>
    </article>`).join("");
}

function detailRow() {
  const rows = metricRows();
  return rows.find(x => x.fund.code === state.activeCode) || rows[0];
}

function yearHighLow(code) {
  const rows = (state.histories[code] || []).slice(-250);
  const highs = rows.map(r => r.high ?? r.close).filter(v => v !== null);
  const lows = rows.map(r => r.low ?? r.close).filter(v => v !== null);
  if (!highs.length || !lows.length) return { high: null, low: null };
  return { high: Math.max(...highs), low: Math.min(...lows) };
}

function renderDetail() {
  const panel = $("detailPanel");
  const row = detailRow();
  if (!row) {
    panel.innerHTML = "";
    return;
  }
  const { fund, quote, signal, returnRate } = row;
  const range = currentRange();
  const hl = yearHighLow(fund.code);
  const periodData = PERIODS.map(p => ({ ...p, value: returnForDays(fund.code, p.days) }));
  const maxAbs = Math.max(...periodData.map(p => Math.abs(p.value || 0)), 0.001);
  const yearReturn = returnForDays(fund.code, 250);
  const threeYearReturn = returnForDays(fund.code, 750);

  const tiles = [
    { label: "最新价", value: fmt(quote.last), cls: "" },
    { label: "今日涨跌", value: pct(quote.change_pct / 100), cls: cls(quote.change) },
    { label: `${range.label}涨跌`, value: pct(returnRate), cls: cls(returnRate) },
    { label: "IOPV 溢价", value: pct(quote.premium_iopv), cls: cls(quote.premium_iopv) },
    { label: "近一年最高", value: fmt(hl.high), cls: "" },
    { label: "近一年最低", value: fmt(hl.low), cls: "" },
    { label: "1 年收益", value: pct(yearReturn), cls: cls(yearReturn) },
    { label: "3 年收益", value: pct(threeYearReturn), cls: cls(threeYearReturn) },
  ];

  panel.innerHTML = `
    <div class="detail-grid">
      <div class="detail-head-block">
        <div class="detail-head">
          <span class="detail-color" style="background:${fund.color}"></span>
          <div>
            <div class="detail-title">${quote.name}<span class="detail-code">${fund.code} · ${fund.group}</span></div>
          </div>
        </div>
        <div class="detail-price-row">
          <span class="detail-price">${fmt(quote.last)}</span>
          <span class="detail-change ${cls(quote.change)}">${pct(quote.change_pct / 100)}</span>
        </div>
        <div class="detail-summary">${signal.label} · 信号分 ${signal.score} · RSI ${signal.rsi === null ? "--" : fmt(signal.rsi, 1)} · 溢价 ${pct(quote.premium_iopv)}；点击右侧排行或图例可切换查看对象。</div>
      </div>
      <div class="detail-tiles">
        ${tiles.map(t => `<div class="detail-tile"><div class="label">${t.label}</div><div class="value ${t.cls}">${t.value}</div></div>`).join("")}
      </div>
      <div class="period-bars">
        ${periodData.map(p => {
          const v = p.value;
          const width = Math.abs(v || 0) / maxAbs * 100;
          const color = v >= 0 ? "var(--red)" : "var(--green)";
          return `<div class="period-bar">
            <div class="label"><span>${p.label}</span><span class="${cls(v)}">${pct(v)}</span></div>
            <div class="period-track"><div class="period-fill" style="width:${width.toFixed(1)}%;background:${color}"></div></div>
          </div>`;
        }).join("")}
      </div>
    </div>`;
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
    <span class="legend-item ${state.activeCode === f.code ? "active" : ""}" data-code="${f.code}">
      <span class="dot" style="background:${f.color}"></span>${f.code} ${f.name}
    </span>`).join("");
  el.querySelectorAll(".legend-item").forEach(item => {
    item.addEventListener("click", () => toggleActive(item.dataset.code));
  });
}

function toggleActive(code) {
  state.activeCode = state.activeCode === code ? null : code;
  render();
}

function renderRank() {
  const rows = metricRows().sort((a, b) => (b.returnRate || -999) - (a.returnRate || -999));
  $("rankList").innerHTML = rows.map((row, i) => `
    <li class="rank-item ${state.activeCode === row.fund.code ? "active" : ""}" data-code="${row.fund.code}">
      <span class="rank-no">${String(i + 1).padStart(2, "0")}</span>
      <span class="rank-main">
        <span class="rank-name"><span class="dot" style="background:${row.fund.color}"></span>${row.fund.name}<span class="rank-code">${row.fund.code}</span></span>
        <div class="rank-meta">溢价 ${pct(row.quote.premium_iopv)} · RSI ${row.signal.rsi === null ? "--" : fmt(row.signal.rsi, 1)}</div>
      </span>
      <span class="rank-return ${cls(row.returnRate)}">${pct(row.returnRate)}</span>
    </li>`).join("");
  $("rankList").querySelectorAll(".rank-item").forEach(item => {
    item.addEventListener("click", () => toggleActive(item.dataset.code));
  });
}

function renderPriceChart() {
  const svg = $("priceChart");
  svg.innerHTML = "";
  const funds = visibleFunds();
  const range = currentRange();
  $("chartMeta").textContent = `${range.label} · ${funds.length} 只`;
  const dates = allDates(funds.map(f => slicedRows(f.code)), "close");
  const seriesByFund = funds.map(f => ({
    fund: f,
    series: normalizeSeries(alignSeries(slicedRows(f.code), dates, "close")),
  }));
  const values = [...seriesByFund.flatMap(s => s.series.map(x => x.value)).filter(v => v !== null), 100];
  if (!dates.length || !values.length) return;

  const W = 960, H = 430, pad = 48;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = i => pad + i * ((W - pad * 2) / Math.max(dates.length - 1, 1));
  const y = v => H - pad - ((v - min) / (max - min || 1)) * (H - pad * 2);
  const { add } = setupSvg(svg);

  for (let i = 0; i <= 4; i++) {
    const yy = pad + i * ((H - pad * 2) / 4);
    add("line", { x1: pad, y1: yy, x2: W - pad, y2: yy, stroke: "rgba(140,120,170,0.14)" });
    const text = add("text", { x: 8, y: yy + 4, fill: "#8b8499", "font-size": 11 });
    text.textContent = (min + (max - min) * i / 4).toFixed(1);
  }

  const baseline = add("line", { x1: pad, y1: y(100), x2: W - pad, y2: y(100), stroke: "rgba(224,140,96,0.45)", "stroke-dasharray": "6 6" });
  baseline.setAttribute("data-base", "100");

  seriesByFund.forEach(({ fund, series }) => {
    let d = "", pen = false;
    series.forEach((p, i) => {
      if (p.value === null) { pen = false; return; }
      d += `${pen ? " L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`;
      pen = true;
    });
    const dim = state.activeCode && state.activeCode !== fund.code;
    add("path", {
      d,
      fill: "none",
      stroke: fund.color,
      "stroke-width": state.activeCode === fund.code ? 3 : 2,
      opacity: dim ? 0.16 : 1,
    });
  });

  [0, Math.floor(dates.length / 2), dates.length - 1].forEach(i => {
    const text = add("text", { x: x(i), y: H - 14, fill: "#8b8499", "font-size": 11, "text-anchor": "middle" });
    text.textContent = range.mode === "minute" ? dates[i] || "" : dates[i]?.slice(5) || "";
  });
}

function renderPremiumChart() {
  const svg = $("premiumChart");
  if (!svg) return;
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
    const name = add("text", { x: 0, y: y + 13, fill: "#453e52", "font-size": 11 });
    name.textContent = row.fund.code;
    add("rect", { x: labelW, y: y + 4, width: bar, height: 10, rx: 5, fill: row.fund.color, opacity: state.activeCode && state.activeCode !== row.fund.code ? 0.25 : 1 });
    const value = add("text", { x: labelW + bar + 6, y: y + 13, fill: "#8b8499", "font-size": 11 });
    value.textContent = premium.toFixed(1) + "%";
  });
}

function renderNavChart() {
  const svg = $("navChart");
  svg.innerHTML = "";
  const funds = visibleFunds();
  renderLegend($("navLegend"), []);
  const rowsList = funds.map(f => state.navs[f.code] || []);
  const dates = allDates(rowsList, "nav");
  const seriesByFund = funds.map(f => ({
    fund: f,
    series: normalizeSeries(alignSeries(state.navs[f.code] || [], dates, "nav")),
  }));
  const values = seriesByFund.flatMap(s => s.series.map(x => x.value)).filter(v => v !== null);
  if (!dates.length || !values.length) return;

  const W = 460, H = 260, pad = 34;
  const min = Math.min(...values);
  const max = Math.max(...values);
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
    const dim = state.activeCode && state.activeCode !== fund.code;
    add("path", { d, fill: "none", stroke: fund.color, "stroke-width": 1.8, opacity: dim ? 0.2 : 1 });
  });
}

function heatStyle(value) {
  if (value === null || value === undefined) return { background: "transparent" };
  const magnitude = Math.min(Math.abs(value), 0.55);
  const opacity = 0.08 + magnitude * 0.55;
  return value >= 0
    ? { background: `rgba(224, 102, 138, ${opacity.toFixed(2)})` }
    : { background: `rgba(63, 168, 140, ${opacity.toFixed(2)})` };
}

function styleText(style) {
  return Object.entries(style).map(([k, v]) => `${k}:${v}`).join(";");
}

function renderPeriodTable() {
  const rows = visibleFunds()
    .map(fund => ({
      fund,
      quote: state.quotes.get(fund.code),
      periods: Object.fromEntries(PERIODS.map(p => [p.key, returnForDays(fund.code, p.days)])),
    }))
    .filter(x => x.quote)
    .sort((a, b) => (b.periods.year || -999) - (a.periods.year || -999));

  $("periodRows").innerHTML = rows.map(row => `
    <tr>
      <td><span class="dot" style="background:${row.fund.color}"></span><span class="fund-name">${row.quote.name}</span><span class="fund-code">${row.fund.code}</span></td>
      ${PERIODS.map(p => {
        const value = row.periods[p.key];
        return `<td class="heat ${cls(value)}" style="${styleText(heatStyle(value))}">${pct(value)}</td>`;
      }).join("")}
    </tr>`).join("");
}

function renderTable() {
  const rows = metricRows().sort((a, b) => (b.returnRate || -999) - (a.returnRate || -999));
  $("fundRows").innerHTML = rows.map(({ fund, quote, signal, returnRate }) => {
    const navRows = state.navs[fund.code] || [];
    const navDate = navRows.length ? navRows[navRows.length - 1].date : "--";
    return `
      <tr>
        <td><span class="dot" style="background:${fund.color}"></span><span class="fund-name">${quote.name}</span><span class="fund-code">${fund.code}</span></td>
        <td><span class="group-tag">${fund.group}</span></td>
        <td>${fmt(quote.last)}</td>
        <td class="${cls(quote.change)}">${pct(quote.change_pct / 100)}</td>
        <td>${fmt(quote.iopv)}</td>
        <td>${fmt(quote.nav)}<div class="group-tag">${navDate}</div></td>
        <td class="${cls(quote.premium_iopv)}">${pct(quote.premium_iopv)}</td>
        <td class="${cls(returnRate)}">${pct(returnRate)}</td>
        <td><span class="badge ${signal.signal}">${signal.label} · ${signal.score}</span></td>
        <td>${signal.rsi === null ? "--" : fmt(signal.rsi, 1)}</td>
      </tr>`;
  }).join("");

  $("note").textContent = "页面以公开行情和净值数据绘制走势对比；信号由均线趋势、RSI、溢价率和当日涨跌按固定规则生成，仅用于观察强弱与风险，不等于买入、卖出或持有建议。QDII 净值通常滞后披露；IOPV 为盘中参考净值，底层海外市场休市时可能更新不及时。本看板不构成投资建议。";
}

document.querySelectorAll(".chip").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach(x => x.classList.remove("active"));
    btn.classList.add("active");
    state.group = btn.dataset.group;
    render();
  });
});

document.querySelectorAll(".range-chip").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".range-chip").forEach(x => x.classList.remove("active"));
    btn.classList.add("active");
    const range = RANGES.find(r => r.key === btn.dataset.key) || RANGES[2];
    state.rangeKey = range.key;
    state.days = range.days;
    render();
  });
});

$("refreshBtn").addEventListener("click", load);
load();
