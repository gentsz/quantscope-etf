#!/usr/bin/env python3
"""QDII / 跨境 ETF 本地行情看板（无第三方 Python 依赖）。"""

from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs
import json
import math
import os
import re
import requests

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
PORT = int(os.environ.get("PORT", "8765"))
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"}


def to_float(value):
    try:
        if value in (None, "", "--"):
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


def market_prefix(code: str) -> str:
    code = code.strip()
    if code.startswith(("51", "58", "56", "50")):
        return "sh"
    return "sz"


def fetch_quote(code: str):
    prefix = market_prefix(code)
    symbol = prefix + code
    url = f"https://qt.gtimg.cn/q={symbol}"
    resp = requests.get(url, headers=UA, timeout=15)
    resp.raise_for_status()
    text = resp.text.strip()
    if '="' not in text:
        raise ValueError("行情返回格式异常")
    raw = text.split('="', 1)[1].rstrip('";\n')
    a = raw.split("~")
    if len(a) < 82:
        raise ValueError("行情字段不足")

    last = to_float(a[3])
    prev_close = to_float(a[4])
    open_price = to_float(a[5])
    high = to_float(a[33])
    low = to_float(a[34])
    change = to_float(a[31])
    change_pct = to_float(a[32])
    iopv = to_float(a[78])
    nav = to_float(a[81])
    amount_wan = to_float(a[57])
    volume = to_float(a[36])

    premium_iopv = None
    premium_nav = None
    if last and iopv:
        premium_iopv = last / iopv - 1
    if last and nav:
        premium_nav = last / nav - 1

    return {
        "code": code,
        "symbol": symbol,
        "name": a[1],
        "last": last,
        "prev_close": prev_close,
        "open": open_price,
        "high": high,
        "low": low,
        "change": change,
        "change_pct": change_pct,
        "time": a[30],
        "iopv": iopv,
        "nav": nav,
        "premium_iopv": premium_iopv,
        "premium_nav": premium_nav,
        "premium_source_pct": to_float(a[77]),
        "volume": volume,
        "amount_wan": amount_wan,
    }


def fetch_history(code: str, days: int = 120):
    prefix = market_prefix(code)
    symbol = prefix + code
    url = "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get"
    params = {"param": f"{symbol},day,,,{days},qfq"}
    resp = requests.get(url, params=params, headers=UA, timeout=15)
    resp.raise_for_status()
    payload = resp.json()
    data = payload.get("data", {}).get(symbol, {})
    rows = data.get("day") or data.get("qfqday") or []
    history = []
    for row in rows:
        if len(row) < 6:
            continue
        history.append({
            "date": row[0],
            "open": to_float(row[1]),
            "close": to_float(row[2]),
            "high": to_float(row[3]),
            "low": to_float(row[4]),
            "volume": to_float(row[5]),
        })
    return history


def fetch_nav(code: str, size: int = 120):
    url = "https://api.fund.eastmoney.com/f10/lsjz"
    headers = {**UA, "Referer": "https://fund.eastmoney.com/"}
    nav_list = []
    page = 1
    while len(nav_list) < size and page <= 8:
        params = {"fundCode": code, "pageIndex": page, "pageSize": 20}
        resp = requests.get(url, params=params, headers=headers, timeout=15)
        resp.raise_for_status()
        items = (resp.json().get("Data") or {}).get("LSJZList") or []
        if not items:
            break
        for item in items:
            nav_list.append({
                "date": item.get("FSRQ"),
                "nav": to_float(item.get("DWJZ")),
                "change_pct": to_float(item.get("JZZZL")),
                "buy_status": item.get("SGZT") or "",
                "sell_status": item.get("SHZT") or "",
            })
        page += 1
    nav_list.sort(key=lambda x: x["date"] or "")
    return nav_list[:size]


def moving_average(values, n):
    if len(values) < n:
        return None
    return sum(values[-n:]) / n


def rsi(values, n=14):
    if len(values) <= n:
        return None
    gains, losses = [], []
    for i in range(1, len(values)):
        diff = values[i] - values[i - 1]
        gains.append(max(diff, 0))
        losses.append(max(-diff, 0))
    recent_gains = gains[-n:]
    recent_losses = losses[-n:]
    avg_gain = sum(recent_gains) / n
    avg_loss = sum(recent_losses) / n
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return 100 - 100 / (1 + rs)


def build_indicators(history):
    closes = [x["close"] for x in history if x["close"] is not None]
    ma5 = moving_average(closes, 5)
    ma10 = moving_average(closes, 10)
    ma20 = moving_average(closes, 20)
    latest = closes[-1] if closes else None
    return {
        "ma5": ma5,
        "ma10": ma10,
        "ma20": ma20,
        "rsi14": rsi(closes, 14),
        "close_vs_ma5": None if latest is None or ma5 is None else latest / ma5 - 1,
        "close_vs_ma10": None if latest is None or ma10 is None else latest / ma10 - 1,
        "close_vs_ma20": None if latest is None or ma20 is None else latest / ma20 - 1,
    }


class Handler(BaseHTTPRequestHandler):
    def send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        query = parse_qs(parsed.query)

        if parsed.path == "/api/etf":
            code = (query.get("code", [""])[0]).strip()
            days = int(query.get("days", ["120"])[0])
            if not re.fullmatch(r"\d{6}", code):
                self.send_json({"error": "请输入 6 位基金代码"}, 400)
                return
            try:
                quote = fetch_quote(code)
                history = fetch_history(code, days)
                nav = fetch_nav(code, days)
                indicators = build_indicators(history)
                self.send_json({
                    "quote": quote,
                    "history": history,
                    "nav": nav,
                    "indicators": indicators,
                    "note": "QDII 净值通常滞后披露；IOPV 为盘中参考净值，底层海外市场休市时可能更新不及时。本看板仅作信息整理，不构成投资建议。",
                })
            except Exception as exc:
                self.send_json({"error": f"获取数据失败：{exc}"}, 502)
            return

        if parsed.path == "/":
            self.serve_file("index.html", "text/html; charset=utf-8")
            return
        if parsed.path.startswith("/static/"):
            filename = os.path.basename(parsed.path)
            self.serve_file(filename, "text/html; charset=utf-8")
            return
        self.send_json({"error": "Not found"}, 404)

    def serve_file(self, filename, content_type):
        path = os.path.join(STATIC_DIR, filename)
        if not os.path.exists(path):
            self.send_json({"error": "File not found"}, 404)
            return
        with open(path, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        return


if __name__ == "__main__":
    print(f"QDII ETF 看板已启动：http://127.0.0.1:{PORT}")
    HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
