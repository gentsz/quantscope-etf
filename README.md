# tick-stock-panel

本仓库为静态网页版纳指 / 标普 QDII ETF 对比看板，可直接部署在 GitHub Pages。页面名称沿用 tick-stock-panel，不包含上游项目的后端代码、数据库或 Docker 运行环境。

## 线上页面

- 首页：`index.html`
- 样式：`assets/style.css`
- 前端逻辑：`assets/app.js`

## 页面功能

- 并排展示纳斯达克100、纳指科技、标普500 / 美国50 共 15 只场内 ETF；
- 近 120 个交易日场内价格归一走势（起点 = 100）；
- 最新溢价率横向条形对比（对 IOPV）；
- 基金净值归一走势；
- 明细表展示最新价、涨跌幅、IOPV、最新净值、溢价率、规则信号和 RSI14；
- 信号按均线趋势、RSI、溢价率和当日涨跌固定打分，分为偏多观察、中性观望、偏谨慎三档；
- 顶部分组按钮可筛选纳指100、纳指科技、标普500。

## 本地预览

```bash
cd ghpages
python3 -m http.server 8080
```

浏览器打开：

```text
http://127.0.0.1:8080
```

## 部署说明

GitHub Pages 只能托管 HTML、CSS、JavaScript 等静态文件，不能长期运行 Python、Docker、数据库或后台任务。`local-backend/app.py` 仅保留为早期本地调试版本；线上页面由浏览器直接请求公开行情和基金净值接口。

QuantDinger、tick-stock-panel 这类完整量化工作台依赖后端服务、数据库 / 本地数据文件和 Docker 运行环境，不能直接嵌入当前 GitHub Pages 静态站点；如需使用，应部署到独立服务器、云主机或 NAS。

## 数据口径与风险

- QDII 净值通常滞后披露；
- IOPV 为盘中参考净值，底层海外市场休市时可能更新不及时；
- 溢价率反映场内价格相对参考净值的偏离，不代表未来涨跌；
- 页面只整理公开信息，不构成投资建议。
