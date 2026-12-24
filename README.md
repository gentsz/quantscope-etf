# QDII / 跨境 ETF 行情看板

本仓库已替换为静态网页版 ETF 行情看板，可直接部署在 GitHub Pages。

## 线上页面

- 首页：`index.html`
- 样式：`assets/style.css`
- 前端逻辑：`assets/app.js`

## 页面功能

- 输入 6 位 ETF 代码查询行情；
- 展示最新价、涨跌幅、IOPV、最新净值、溢价率、成交额和成交量；
- 展示近 120 个交易日日线、MA5、MA20 和成交量；
- 展示 MA5 / MA10 / MA20、RSI14 及价格相对均线位置；
- 通过公开基金净值脚本加载历史净值走势。

## 本地预览

```bash
cd ghpages
python3 -m http.server 8080
```

浏览器打开：

```text
http://127.0.0.1:8080
```

## 本地后端版本（可选）

`local-backend/app.py` 是原始 Python 后端版本，仅供本地调试；GitHub Pages 不能运行 Python，线上页面使用浏览器直接请求公开行情接口。

## 数据口径与风险

- QDII 净值通常滞后披露；
- IOPV 为盘中参考净值，底层海外市场休市时可能更新不及时；
- 页面只整理公开信息，不构成投资建议。
