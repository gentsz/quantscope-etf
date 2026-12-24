const $ = (id) => document.getElementById(id);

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

function formatTime(t) {
  if (!t || t.length < 14) return t || "--";
  return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)} ${t.slice(8, 10)}:${t.slice(10, 12)}`;
}

function dateFromTs(ts) {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

async function fetchQuote(code) {
  const prefix = marketPrefix(code);
  const symbol = prefix + code;
  const resp = await fetch(`https://qt.gtimg.cn/q=${symbol}`);
  if (!resp.ok) throw new Error("行情接口请求失败");
  const buf = await resp.arrayBuffer();
  const text = new TextDecoder("gbk").decode(buf);
  if (!text.includes('="')) throw new Error("行情返回格式异常");
  const raw = text.split('="')[1].replace(/";\s*$/, "");
  const a = raw.split("~");
  if (a.length < 82) throw new Error("行情字段不足");

  const last = toFloat(a[3]);
  const prevClose = toFloat(a[4]);
  const open = toFloat(a[5]);
  const high = toFloat(a[33]);
  const low = toFloat(a[34]);
  const iopv = toFloat(a[78]);
  const nav = toFloat(a[81]);

  return {
    code,
    symbol,
    name: a[1],
    last,
    prev_close: prevClose,
    open,
    high,
    low,
    change: toFloat(a[31]),
    change_pct: toFloat(a[32]),
    time: formatTime(a[30]),
    iopv,
    nav,
    premium_iopv: last && iopv ? last / iopv - 1 : null,
    premium_nav: last && nav ? last / nav - 1 : null,
    volume: toFloat(a[36]),
    amount_wan: toFloat(a[57]),
  };
}

async function fetchHistory(code, days = 120) {
  const prefix = marketPrefix(code);
  const symbol = prefix + code;
  const resp = await fetch(`https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${symbol},day,,,${days},qfq`);
  if (!resp.ok) throw new Error("历史行情请求失败");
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
        date: dateFromTs(item.x),
        nav: toFloat(item.y),
        change_pct: toFloat(item.equityReturn),
      })).slice(-120));
    };
    script.onerror = () => reject(new Error("净值数据加载失败"));
    document.head.appendChild(script);
  });
}

function movingAverage(values, n) {
  return values.map((_, i) => i < n - 1 ? null : values.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n);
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

function buildIndicators(history) {
  const closes = history.map(x => x.close).filter(x => x !== null);
  const ma5 = movingAverage(closes, 5);
  const ma10 = movingAverage(closes, 10);
  const ma20 = movingAverage(closes, 20);
  const latest = closes[closes.length - 1];
  const ma = arr => arr[arr.length - 1];
  return {
    ma5: ma(ma5),
    ma10: ma(ma10),
    ma20: ma(ma20),
    rsi14: rsi(closes, 14),
    close_vs_ma5: latest && ma(ma5) ? latest / ma(ma5) - 1 : null,
    close_vs_ma10: latest && ma(ma10) ? latest / ma(ma10) - 1 : null,
    close_vs_ma20: latest && ma(ma20) ? latest / ma(ma20) - 1 : null,
  };
}

async function load() {
  const code = $("codeInput").value.trim();
  $("status").textContent = "正在获取行情与净值……";
  if (!/^\d{6}$/.test(code)) {
    $("status").textContent = "请输入 6 位基金代码";
    return;
  }
  try {
    const [quote, history, nav] = await Promise.all([
      fetchQuote(code),
      fetchHistory(code, 120),
      fetchNav(code).catch(() => []),
    ]);
    render({ quote, history, nav, indicators: buildIndicators(history) });
    $("status").textContent = `${quote.name}（${quote.symbol}） · 行情时间 ${quote.time}`;
  } catch (err) {
    $("status").textContent = err.message;
  }
}

function render(data) {
  const q = data.quote;
  const latestNav = data.nav[data.nav.length - 1];
  const cards = [
    { label: "最新价", value: fmt(q.last), sub: `昨收 ${fmt(q.prev_close)} · 开盘 ${fmt(q.open)}` },
    { label: "涨跌幅", value: pct(q.change_pct / 100), sub: `涨跌额 ${fmt(q.change)}`, cls: cls(q.change) },
    { label: "IOPV 参考净值", value: fmt(q.iopv), sub: "盘中参考，海外休市时可能滞后" },
    { label: "基金最新净值", value: fmt(q.nav), sub: latestNav ? `净值日期 ${latestNav.date}` : "净值暂未加载" },
    { label: "溢价率（对 IOPV）", value: pct(q.premium_iopv), sub: "价格高于 IOPV 的幅度", cls: cls(q.premium_iopv) },
    { label: "溢价率（对最新净值）", value: pct(q.premium_nav), sub: "QDII 净值披露通常滞后", cls: cls(q.premium_nav) },
    { label: "成交额", value: q.amount_wan ? `${fmt(q.amount_wan, 0)} 万元` : "--", sub: `成交量 ${fmt(q.volume, 0)} 份` },
    { label: "行情时间", value: q.time, sub: "场内交易时段更新；盘后为最近一次行情" },
  ];
  $("cards").innerHTML = cards.map(c => `
    <article class="card">
      <div class="label">${c.label}</div>
      <div class="value ${c.cls || ""}">${c.value}</div>
      <div class="sub">${c.sub || ""}</div>
    </article>`).join("");

  renderPriceChart(data.history);
  renderNavChart(data.nav);
  renderIndicators(data.indicators);
  $("historyRange").textContent = `${data.history.length} 个交易日`;
  $("note").textContent = "QDII 净值通常滞后披露；IOPV 为盘中参考净值，底层海外市场休市时可能更新不及时。本看板仅作公开信息整理，不构成投资建议。";
}

function scale(value, min, max, top, bottom) {
  if (min === max) return (min + max) / 2;
  return bottom - ((value - min) / (max - min)) * (bottom - top);
}

function renderPriceChart(history) {
  const svg = $("priceChart");
  svg.innerHTML = "";
  if (!history.length) return;
  const W = 960, H = 360, pad = 42;
  const closes = history.map(x => x.close).filter(x => x !== null);
  const highs = history.map(x => x.high).filter(x => x !== null);
  const lows = history.map(x => x.low).filter(x => x !== null);
  const min = Math.min(...lows);
  const max = Math.max(...highs);
  const ma5 = movingAverage(history.map(x => x.close), 5);
  const ma20 = movingAverage(history.map(x => x.close), 20);
  const x = i => pad + i * ((W - pad * 2) / Math.max(history.length - 1, 1));
  const y = v => scale(v, min, max, pad, H - 90);
  const line = arr => arr
    .map((v, i) => v === null ? null : [x(i), y(v)])
    .filter(Boolean)
    .map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`)
    .join(" ");

  const ns = "http://www.w3.org/2000/svg";
  const add = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    svg.appendChild(el);
    return el;
  };

  add("line", { x1: pad, y1: H - 90, x2: W - pad, y2: H - 90, stroke: "#2d3b55" });
  add("path", { d: line(closes), fill: "none", stroke: "#60a5fa", "stroke-width": 2.5 });
  add("path", { d: line(ma5), fill: "none", stroke: "#fbbf24", "stroke-width": 1.6 });
  add("path", { d: line(ma20), fill: "none", stroke: "#34d399", "stroke-width": 1.6 });

  const vols = history.map(x => x.volume || 0);
  const volMax = Math.max(...vols, 1);
  history.forEach((row, i) => {
    const h = (row.volume || 0) / volMax * 55;
    add("rect", {
      x: x(i) - 2, y: H - 25 - h, width: 4, height: h,
      fill: row.close >= row.open ? "#34d399" : "#f87171", opacity: 0.7
    });
  });

  const legend = ["收盘价", "MA5", "MA20", "成交量"];
  const colors = ["#60a5fa", "#fbbf24", "#34d399", "#9fb0c7"];
  legend.forEach((t, i) => {
    const text = add("text", { x: pad + i * 120, y: 22, fill: colors[i], "font-size": 12 });
    text.textContent = t;
  });
}

function renderNavChart(navList) {
  const svg = $("navChart");
  svg.innerHTML = "";
  if (!navList.length) return;
  const ns = "http://www.w3.org/2000/svg";
  const W = 460, H = 240, pad = 30;
  const values = navList.map(x => x.nav).filter(x => x !== null);
  const min = Math.min(...values), max = Math.max(...values);
  const x = i => pad + i * ((W - pad * 2) / Math.max(navList.length - 1, 1));
  const y = v => scale(v, min, max, pad, H - pad);
  const d = navList.map((row, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(row.nav).toFixed(1)}`).join(" ");
  const add = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    svg.appendChild(el);
  };
  add("path", { d, fill: "none", stroke: "#34d399", "stroke-width": 2 });
}

function renderIndicators(ind) {
  const rows = [
    ["MA5", fmt(ind.ma5), `较 MA5 ${pct(ind.close_vs_ma5)}`],
    ["MA10", fmt(ind.ma10), `较 MA10 ${pct(ind.close_vs_ma10)}`],
    ["MA20", fmt(ind.ma20), `较 MA20 ${pct(ind.close_vs_ma20)}`],
    ["RSI14", fmt(ind.rsi14, 1), ind.rsi14 > 70 ? "偏热" : ind.rsi14 < 30 ? "偏弱" : "中性"],
  ];
  $("indicatorTable").innerHTML = rows.map(r => `
    <div class="row"><b>${r[0]}</b><span>${r[1]}</span><span>${r[2]}</span></div>
  `).join("");
}

$("loadBtn").addEventListener("click", load);
$("codeInput").addEventListener("keydown", e => { if (e.key === "Enter") load(); });
$("refreshBtn").addEventListener("click", load);
document.querySelectorAll(".chip").forEach(btn => {
  btn.addEventListener("click", () => {
    $("codeInput").value = btn.dataset.code;
    load();
  });
});

load();
