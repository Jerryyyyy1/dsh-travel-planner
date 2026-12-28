# 旅游规划助手 · DSH 插件（v1.3.0）

把「查真实数据再做行程」固化成一个可安装的 DeepSeek Harness 插件：一个 `/travel-plan` 工作流技能、一个美团官方酒旅技能、三组 MCP 数据能力，以及把核验后的行程做成**按旅程自适应**的离线 HTML 报告引擎。插件只做查询和规划，不代订、不付款。

## 包含什么

| 类型 | 名称 | 能做什么 |
| --- | --- | --- |
| 技能 | `travel-plan` | 约束清单 → 真实证据查询 → 分日行程/预算 → 行前与预约清单；含 36 条踩坑台账与报告撰写规范 |
| 技能 | `meituan-travel` | 美团官方酒旅 Skill：酒店、景点、门票、机票、火车票、当地交通与行程灵感 |
| MCP | `travelkit_12306` | 12306 车次、余票、中转换乘、经停站、车站编码 |
| MCP | `travelkit_weather` | Open-Meteo 地理编码、天气预报、历史天气、空气质量等 |
| MCP | `travelkit_amap` | 高德地图 POI 搜索、周边搜索、详情、步行/驾车/骑行/公交路线、天气 |
| 报告 | `scripts/report` | 将已核验的行程规格渲染为自包含离线 HTML；真实坐标矢量底图 + 自适应版式，0 外部加载 |

Host 入口是 `index.js`（读取 `skills/` 下两份 `SKILL.md` 向 `ctx.skills` 注册，并托管同源设置路由）；客户端入口是 `client.js`（左侧「设置 → 旅行规划」页），两者都无需构建。数据连接由随仓库提供的 `cordis.patch.yml` 插入。

## 安装（跨机器）

```bash
npm run setup            # 安装 MCP 运行时依赖到 ./runtime
npm test                 # 语法 + 规格校验 + 35 项冒烟测试（无需任何密钥）
```

- 在 DSH 的 **插件 → 添加插件** 选择本目录，或调用 `plugin_manager.install_bundle`。
- 在 DSH 凭据中录入 `AMAP_MAPS_API_KEY`（高德「Web服务」类型 Key）；配置中只引用 `${credential:AMAP_MAPS_API_KEY}`，仓库不含明文密钥。
- 美团酒旅使用个人开发者 Token + 官方 CLI，Token 由美团 CLI 自身配置，插件与日志不回显。
- `cordis.patch.yml` 随仓库提交，使用 `node` 与 `./runtime` 相对路径；`runtime/` 与可选的 `cordis.patch.local.yml` 为本机产物，已加入 `.gitignore`。若相对路径在你的 DSH 安装下不解析，运行 `npm run setup -- --local` 生成绝对路径版 `cordis.patch.local.yml` 并用它替换 `cordis.patch.yml`。

## 用法

装好后直接说「帮我规划 1 月 2 日到 3 日上海到杭州的两天行程」；模型加载 `travel-plan`，需要酒店/景点/门票时再加载 `meituan-travel`。

## DIY 设置（v1.3.0）

左侧 **设置 → 旅行规划** 可配置：

| 设置项 | 作用 | 生效 |
| --- | --- | --- |
| 常用出发城市 | 用户没指定出发地时先按这个假设，并在方案开头注明需确认；留空则每次询问 | 重载插件 |
| 默认预算档位 / 出行节奏 | 仅在用户未说明时作为估算与排程默认值，当次对话优先 | 重载插件 |
| 回答末尾附「下一轮建议」 | 固定给出下一步最值得确认的内容 | 重载插件 |
| `travel-plan` / `meituan-travel` 技能开关 | 关掉就不向模型注册对应技能 | 重载插件 |

设置保存在 `$DSH_HOME/plugin-settings/dsh-travel-planner.json`（未设 `DSH_HOME` 时用 `~/.dsh/plugin-settings/`），客户端通过同源 `/api/dsh-travel-planner/settings` 读写并拒绝跨站请求；不写进插件目录，更新插件不会覆盖偏好，文件损坏时自动回落默认值。

## 离线 HTML 报告：按旅程自适应（v1.2.0）

```bash
node scripts/report/cli.mjs examples/hangzhou.json --validate-only
node scripts/report/cli.mjs examples/hangzhou.json -o examples/hangzhou.html
node scripts/report/cli.mjs <report.json> -o trip.html --companions 亲子 --refresh-osm
```

`scripts/report/adapt.mjs` 从 `report.json` 本身推断，**不套用旧行程的文案、水印、配色或版式**：

- **5 套主题**：`tropical-botanical` / `alpine-frost` / `urban-ink` / `heritage-jade` / `sunlit-ochre`。
- **3 档密度** + 章节按旅程重排 + 图册列数、目的地水印、齐线温度数字均由数据派生。
- **同行人节奏**：识别「亲子 / 银发 / 徒步」（`meta.companions` 或正文关键词），联动时间线间距、清单章节位置与专属准备项；`--companions` 可覆盖。
- **真实坐标矢量底图**：`route.map.basemap` 指定 bbox 后，`osm-basemap.mjs` 从 OpenStreetMap Overpass 抓取道路/水系/公园/POI，按 `cos(纬度)` 校正投影，缓存原始 JSON + 派生 SVG（默认 365 天复用，`--refresh-osm` 强制刷新，命中缓存零网络下载）。也可直接给 `route.map.inlineSvg` 自包含底图。
- **硬门禁**：`writeReport()` 落盘前执行 `validateExternalRefs()`，HTML 含任何外链资源直接抛错；CLI 必报「外部加载：0」。封面、图册、日卡数量全部由 `report.json` 派生，不再写死。
- **导出接口**：`./report`（`renderReport` / `writeReport` / `writeReportAsync` / `prepareBasemap`）、`./report/validate`、`./report/adapt`、`./report/osm-basemap`；命令入口 `dsh-travel-report`。

规格字段、素材约定与状态口径见 `scripts/report/README.md`；踩坑台账与防线见 `docs/PITFALLS.md`（P01–P36）；升级说明见 `docs/UPGRADE-1.1.md`。

## 数据来源与边界

- 12306 余票来自社区开源 MCP，以 12306 官方 App 为准；预售期 15 天，超期标「未开售」而非「无票」。
- 天气来自 Open-Meteo，只代表查询时可见的预报，临行前 2–3 天复查。
- 高德 POI/路线取决于关键词与返回字段；营业时间、预约规则以官方渠道为准，查不到写「未核验」。
- 底图基于 OpenStreetMap 数据（ODbL），属真实地理底图而非导航轨迹；Overpass 数据缓存需遵守 ODbL 署名。
- 美团官方个人开发者 Token + Skill 路线，不是 MCP；配额/计费以美团开发者后台为准。

## 排查

- **没有 `mcp__travelkit_*` 工具**：先确认 `npm run setup` 已执行、`./runtime` 依赖已安装；若 MCP 启动仍报路径错误，运行 `npm run setup -- --local` 并用生成的 `cordis.patch.local.yml` 替换 `cordis.patch.yml`；再查 DSH 凭据 `AMAP_MAPS_API_KEY` 是否有效，以及 profile 中是否残留旧的手工 `travel_*` 条目。
- **技能重复或旧版**：确认旧的 `@local/dsh-travel-skill` 已从 profile 依赖与 bundles 移除。
- **`npm test` 失败**：先看报错字段并修 `report.json`，不要绕过 `validateReport()`；视觉改动需附桌面与移动两档截图。

## 文件

`package.json`、`index.js`、`cordis.patch.yml`、`cordis.patch.template.yml`、`scripts/setup.mjs`、`screenshots.json`、`icon.svg`、`locale/{zh,en}.json`、`skills/{travel-plan,meituan-travel}/`、`scripts/report/`、`docs/{preview-hangzhou.png,PITFALLS.md,UPGRADE-1.1.md}`、`examples/hangzhou.json`、`LICENSE`、`CHANGELOG.md`、`CONTRIBUTING.md`。

### Next-step suggestion / 下一轮建议

User configuration is saved under `$DSH_HOME/plugin-settings/` via same-origin `/api/*/settings` endpoints and survives plugin updates. On the GUI, verify **设置 → 旅行规划** and **设置 → 图文块** once after reloading plugins; CI is green on `dsh-blocks`, and the one-shot submission for `dsh-travel-planner` is scheduled for 2026-12-29 02:00 Asia/Shanghai.

用户设置保存在 `$DSH_HOME/plugin-settings/`，经同源 `/api/*/settings` 读写，更新插件不会覆盖。GUI 上建议在重载插件后实机核对 **设置 → 旅行规划** 与 **设置 → 图文块**；`dsh-blocks` CI 已绿，`dsh-travel-planner` 的一次性投稿已定时在 2026-12-29 02:00（北京时间）执行。
