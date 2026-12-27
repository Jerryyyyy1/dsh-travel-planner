# dsh-travel-planner 1.2.0 升级说明（兼容 1.1.0）

本版把「滇南 2027-01-03—09」与「杭州西湖」两次真实行程里踩过的 36 个坑全部固化进插件工作流与代码防线，并让离线 HTML 按当前旅程自适应生成，不再套用旧版式、旧文案或旧地图。

## 0. 1.2.0 新增

- **同行人自适应**（`adapt.mjs`）：识别「亲子 / 银发 / 徒步」标签（或 `meta.companions`），自动切换每日节奏、时间线间距与清单章节位置，并在清单里注入对应的「编辑建议」准备项（亲子：儿童证件/防蚊/午休；银发：慢行/无障碍/常用药；徒步：装备/补给/轨迹）。HTML 带 `data-pace` / `data-companions`，CLI 支持 `--companions 亲子,银发`。
- **真实坐标矢量底图缓存**（`osm-basemap.mjs`）：Overpass 按 bbox+zones 缓存原始 JSON 与派生 SVG（默认 365 天 TTL，多端点回退，`--refresh-osm` 强制刷新），`writeReportAsync` / `prepareBasemap` 在 `route.map.basemap` 存在时自动复用；缓存命中零网络下载。
- `REPORT_VERSION=1.1` 支持 `route.map.basemap` 字段（与 `inlineSvg`/`src` 互斥优先）。
- `smoke-adapt.mjs` 扩至 35 项断言，覆盖三类同行人标签与缓存命中。

## 1. 34 条踩坑与防线

完整台账见 `docs/PITFALLS.md`（P01–P36，按「现象 → 根因 → 防线」）。代表性固化项：

| 编号 | 坑 | 固化的防线 |
| --- | --- | --- |
| P01/P02 | 12306 预售期 15 天、始发日与乘车日错位 | 超期标「未开售·待开售后再查」，不写「无票」；证据台账双日期对账 |
| P03 | 高德 GCJ-02 与 OSM WGS-84 混用偏移 | 底图与标注统一 WGS-84，转换须显式声明 |
| P05 | 酒店查询快照与订单页两套口径 | 分「订单实拍 / 同楼同商圈 / 氛围资料图」标注价格来源 |
| P16 | 渲染器写死 `data-watermark="西湖"` | `renderRoute` 改为 `meta.destination` 派生 |
| P20/P21 | 手绘示意图方位失真、外链瓦片破坏离线 | 真实坐标矢量 SVG（`inlineSvg` / `asset:*.svg`）+ `validateExternalRefs` 硬拦截 |
| P24/P25 | 资料图季节不符、温度数字旧式不齐 | 图注写明资料图口径；自适应 CSS 固定齐线数字 |
| P28 | 天数、文案、证据自相矛盾 | 交付前对账 `days` / `meta` / `evidence` / `weather.panels` |
| P34 | HTML 残留 CDN / 外链资源 | `writeReport` 落盘前 `validateExternalRefs()` 抛错，CLI 必报「外部加载：0」 |
| P35/P36 | 同行人节奏一刀切、Overpass 每次重抓 | `adapt.mjs` 亲子/银发/徒步节奏联动；`osm-basemap.mjs` 按 bbox 缓存底图 SVG |

## 2. 按旅程自适应（不再一成不变）

`scripts/report/adapt.mjs` 从 `report.json` 自身推断：

- **5 套主题**：`tropical-botanical`（热带植物志）、`alpine-frost`（寒地雪线）、`urban-ink`（城市短笺）、`heritage-jade`（山海手帖）、`sunlit-ochre`（暖陶纪行）。
- **3 档密度**：`compact / balanced / airy`，联动页边距、时间线间距、正文缩放与图册列数。
- **章节顺序**：按 tone 重排（寒地天气提前、短途图册提前），导航与日链接同步，窄屏隐藏日链接允许横滚。
- **目的地水印、温度字体、地图底图、图注口径**均由旅程数据派生。
- **可覆盖**：`meta.profile = {theme, density, galleryCols, chapterOrder}` 或 CLI `--theme / --density / --gallery-cols / --chapter-order`。
- **同行人节奏**：`meta.companions = ["亲子"|"银发"|"徒步"]` 或正文关键词自动识别；亲子/银发默认 `airy` + 清单紧跟日程，徒步默认 `compact` + 清单紧跟路线。
- **真实坐标矢量底图**：`route.map.basemap = { bounds:[south,west,north,east], zones:[{id,title,bounds,width,height}], palette }`，首次 Overpass 抓取后缓存到 `<assetRoot>/.osm-basemap-cache/`（可用 `OSM_OVERPASS_URL` 指定端点，`--refresh-osm` 刷新）。

实测两份不同旅程的自动推断结果：

| 旅程 | 主题 | 密度 | 章节顺序 |
| --- | --- | --- | --- |
| 滇南 8 天 2 城（1 月，热带） | tropical-botanical | balanced | opening > glance > route > days > sights > food > gallery > weather > ... |
| 杭州西湖 2 天（2 月，城市） | urban-ink | compact | opening > glance > route > days > food > sights > gallery > weather > ... |

## 3. 使用与验证

```bash
node scripts/report/cli.mjs <report.json> -o <report.html>
node scripts/report/cli.mjs <report.json> -o <report.html> --theme urban-ink --density compact --chapter-order opening,days,route,gallery
node scripts/report/cli.mjs <report.json> -o <report.html> --companions 亲子 --refresh-osm
node scripts/report/smoke-adapt.mjs [fixture.json] [assetsDir]
```

- `smoke-adapt.mjs` 覆盖：v1.1 校验、自动推断、显式 profile、inlineSvg 矢量底图、章节顺序、水印、外链拦截、端到端落盘、亲子/银发/徒步节奏与清单、Overpass 缓存命中。35 项断言 `ALL PASS`。
- `skills/travel-plan/SKILL.md` 新增硬规则 7（先过 `docs/PITFALLS.md`），`references/report-authoring.md` 新增 2.5 节（旅程自适应）；插件按 `link:` 安装，改动即时生效。
