# 踩坑台账与防线（v2.1 · 插件 1.2.0）

本文件由「滇南 2027-01-03—09」与「杭州西湖」两次真实行程的完整会话沉淀而成，共 36 条，按「现象 → 根因 → 防线」写。所有防线已落进 `skills/travel-plan/` 工作流或 `scripts/report/` 自动校验与自适应引擎，不是事后口号。

**v1.2.0 升级固化**：
- `scripts/report/adapt.mjs`：识别「亲子 / 银发 / 徒步」同行人标签，自动切换每日节奏（舒缓 / 慢行 / 机动）、调整清单章节位置与专属准备项；`--companions` 可覆盖，`data-pace` 与 `data-companions` 写入 HTML。
- `scripts/report/osm-basemap.mjs`：OSM Overpass 真实坐标矢量底图按 bbox 缓存原始 JSON + 派生 SVG（默认 365 天复用，多端点回退，`--refresh-osm` 强制刷新），同一区域零重复下载。

**v1.1.0 升级固化**：
- `scripts/report/adapt.mjs`：由旅程本身（目的地、副题、路线、景点、季节、气温、天数、城市数）推断主题、密度、章节顺序、图册列数，并生成 `<html data-theme/density/season/tone/days/cities>` 与自适应 CSS；`meta.profile` 或 CLI `--theme/--density/--gallery-cols/--chapter-order` 可覆盖。任何新旅程都不会套用旧行程的「西湖」水印、五一文案或 7 天 6 晚口径。
- `scripts/report/validate.mjs`：`REPORT_VERSION=1.1`、支持 `route.map.inlineSvg` 自包含矢量底图、`validateExternalRefs()` 拦截一切外链资源（P34）。
- `scripts/report/render.mjs`：水印由 `meta.destination` 派生（P16），`writeReport()` 落盘前硬拦截外部加载，返回 `profile`。
- `scripts/report/smoke-adapt.mjs`：一键冒烟测试（自动推断、显式 profile、inlineSvg、章节顺序、外链拦截、端到端落盘）。

## 一、数据查询与口径

| 编号 | 现象 | 根因 | 防线 |
| --- | --- | --- | --- |
| P01 | 12306 查 1/2 车票返回空或报日期超范围 | 12306 预售期只有 15 天，2026-12-27 查 2027-01-11 之后必然无数据 | 先算 `today + 15d`；超期车票标「未开售·待开售后再查」，不写「无票」；查不到直达时先查中转，`get-interline-tickets` 只返回前十条，需按站点换组合再查 |
| P02 | 车票日期与行程日期错位 | `get-train-route-stations` 的 `departDate` 是列车始发日期，不是本段乘车日期；跨零点的车次易误判 | 计划文本一律写「乘车日」，证据台账同时记始发日与乘车日；提交前用 `date` 字段逐条对账 |
| P03 | 高德 POI 坐标落到 OSM 底图错误位置（数百米至公里级） | 高德是 GCJ-02，OpenStreetMap 是 WGS-84，直接混用会偏移 | 底图与标注必须统一到 WGS-84；GCJ-02 坐标入 OSM 矢量图前显式换算；证据台账注明坐标来源口径，never 混标 |
| P04 | 高德 MCP 无法启动 / 报 `waiting-credentials` | 需要申请 Web 服务 Key 并配置 `${credential:AMAP_MAPS_API_KEY}`；一个无效 `servers` 条目会连带所有 MCP 不启动 | 安装前先核验凭据名与 Key 状态；条目逐条写入，失败项单独隔离，不让整表崩 |
| P05 | 美团酒旅查询只覆盖部分城市，酒店价格/房型与订单页不一致 | 美团 CLI 按城市开放，订单截图里的价格、投影、取消时限与实时查询是两套口径 | 查询不到的城市明确标「未覆盖」，不编造；酒店卡分「订单实拍」「同楼/同商圈实拍」「氛围资料图」三类标注，价格只引用订单页或明确标「查询快照」 |
| P06 | 天气天数超出接口上限或跨城混用 | Open-Meteo 免费档 `forecast_days` ≤ 16，且逐小时数据按城市坐标分别取 | 按城市分别取，证据台账记 UTC+8 归一化后的日期；预报而非实况，图注/摘要一律写「预报」，禁止用往年晴天照片替当天天气作保证 |
| P07 | 把能查到的车次/票价当成「已订」 | 查询有票 ≠ 已支付 | 行程卡写「查询时有余票，未支付」，清单里保留「再点开一次 12306」复核项 |

## 二、图片与素材

| 编号 | 现象 | 根因 | 防线 |
| --- | --- | --- | --- |
| P08 | 本机 `curl` 直连 Wikimedia 超时 `curl: (28) Connection timed out after 20002 ms` | 沙箱直连外网不通，只有浏览器/CDP 通道有网络出口 | 用 `bcdp_script` 的 `page.evaluate(fetch)` 在页面上下文取图，再 `fs.writeFileSync` 落盘；先 `bcdp_navigate` 到 Commons 文件页建立来源上下文 |
| P09 | `bcdp_download` 报 `the active channel is not a CDP endpoint` | 活跃通道不是 CDP 端点 | 走 `bcdp_script` + `page.evaluate` 取 Uint8Array → base64 → 动态 `await import('node:fs')` 写盘（脚本运行于 AsyncFunction，不能用顶层 `import`） |
| P10 | `bcdp_js` 执行 async IIFE 返回 `{}` | 同步表达式求值不等待 Promise | 任何异步取数一律用 `bcdp_script` 的 `page.evaluate`；`bcdp_js` 只做同步 DOM 读取 |
| P11 | Commons 缩略图 `1600px-...` 返回 HTTP 400，而 `1280px-...` 返回 200 | 缩略图宽度必须落在源图可用尺寸内，且 URL 需精确匹配文件名 | 用 API 返回的 `thumburl` 或先试 `1280px`；落盘后校验文件魔数（JPEG `FF D8 FF`、PNG `89 50 4E 47`、WebP `RIFF....WEBP`、SVG `<svg`/`<?xml`），禁止把 HTML 错误页当图片 |
| P12 | 下载 30+ 张原图导致离线 HTML 体积膨胀到 20 MB+ | 原图多为 2–4 MB | 统一下载 ≤1280px 缩略图，单张 ≤500 KB；总内嵌图片体积预算 < 18 MB，HTML 总大小 < 25 MB |
| P13 | 图册里出现同一张滇池照片两次 | 不同搜索关键词命中同一原文件 | 生成 `gallery-spec.json` 时按文件 SHA-256 与标题去重，出图前检查重复哈希 |
| P14 | 带大红日期水印的「断桥残雪」被当主视觉 | 老 Panoramio 照片自带水印 | 逐张 `read_image` 目视验收；带水印、季节不符、AI 生成图一律排除 |
| P15 | 英文元数据日期混入中文图注（如 `摄于 2009-March-15`） | Commons `extmetadata.DateTimeOriginal` 有 `YYYY-MM-DD` 与 `Taken on D Month YYYY` 两种格式 | 日期归一化函数同时解析两种格式，月份名映射为两位数字，统一输出 `YYYY-MM-DD` |
| P16 | 图册标题写死「先看四张资料图」「THE SEVEN COLORS」，实际有 38 张 | 沿用单趟行程的硬编码文案 | 所有数量、目的地、天数由 `report.json` 派生；v1.1 自适应引擎禁止任何写死行程字面量 |
| P17 | 非订单实拍的酒店参考图容易被误认成实拍 | 图注只写「氛围参考」不够醒目 | 三类标签显式区分；每处来源写清「同楼」「同商圈」「氛围资料图」，订单价格不与其他酒店混算 |
| P18 | 图片全部设为 `loading="lazy"` 时，未滚动区域的 `naturalWidth===0` 被误报为坏图 | 懒加载图片尚未进入视口 | 自动化检查必须滚动到对应章节后再统计 `naturalWidth===0`；`<img id="lightbox-img" alt="">` 是灯箱占位，白名单排除 |

## 三、地图与视觉

| 编号 | 现象 | 根因 | 防线 |
| --- | --- | --- | --- |
| P19 | 手绘示意地图湖泊/河流形状失真，景点相对方位与真实地理不符 | 凭印象画 SVG，未用真实坐标 | 优先 `gen-map.mjs` 生成真实坐标矢量底图（OSM Overpass 几何 + WGS-84 投影，按 `cos(纬度)` 校正比例）；无法联网时退化为示意图并在图注明确写「示意，非地理比例」 |
| P20 | `route.map.paths`/`stops` 最少 1 条的校验挡住自包含底图 SVG | 校验器把「叠加路径」当成必填 | 自包含底图允许 `paths`/`stops` 为空，改由 `src` 指向 `asset:` 或 `data:image/svg+xml` 承担地图内容 |
| P21 | `sniffMime` 把自包含 SVG 误判为 text/plain | 只识别 JPEG/PNG/WebP/GIF | 识别 `<svg` / `<?xml` → `image/svg+xml`，保证 `data:` 内嵌可渲染 |
| P22 | 图注浅灰字压在浅色底图上，对比度不足 | 主题色与底色同系 | 底图角标统一深色半透明底（`rgba(12,35,32,0.64)`）+ 浅字；图注文字与容器对比度 ≥ 4.5:1 |
| P23 | 顶部导航条目过多溢出、横向滚动或遮挡标题 | 8 天行程 + 固定章节 = 20+ 链接，且原模板无溢出处理 | 导航从 `report.days` 动态生成；`topbar-nav` 允许横向滚动 + 渐隐遮罩；窄屏收起日链接为「日程」下拉 |
| P24 | 导航链接指向不存在的章节，且顺序与正文不一致 | 章节顺序写死，导航列表单独拼装 | v1.1 由 `adapt.mjs` 统一产出 `chapterOrder`，导航与正文共用同一份清单，交付前 audit 逐条对账 |
| P25 | 温度数字用 Georgia 旧式数字，高低不齐看起来「丑」 | `--latin` 的 Georgia 数字带升/降部，且 `letter-spacing: -0.075em` 过紧 | 温度读数独立使用齐线无衬线字体（`Segoe UI Variable Display` / `Segoe UI` / `Helvetica Neue`），`font-variant-numeric: lining-nums tabular-nums`，字重 600/500 |
| P26 | 文档内 CSS 多次追加覆盖，出现两个角标重叠 | 早期 `.gallery-frame::after` 已加「资料图」角标，后又渲染 `.gallery-tag` | 角标只保留一处来源（CSS 伪元素统一加）；新增样式前先 grep 已有规则，避免重复叠加 |
| P27 | 桌面 2036px 与手机 390px 表现不一致（叠字、横向溢出、按钮遮挡） | 只在一屏尺寸下验收 | 每次交付前用 Edge headless CDP 在 2036×1201 与 390×844 两档截图，检查 `scrollWidth > clientWidth`、重叠与缺图 |
| P28 | 「写在前面」底稿里仍写「7 天 6 晚」等旧行程口径 | 手改 JSON 时漏改辅助字段 | `audit.mjs` 扫描全 HTML 中与 `report.meta` 不一致的天数/目的地/旧行程字面量 |

## 四、报告生成与工程

| 编号 | 现象 | 根因 | 防线 |
| --- | --- | --- | --- |
| P29 | `validate.mjs` 报 `gallery.items 应为数组` | 图册扩充为分组结构 `gallery.groups` 后，校验器仍在读旧字段 | 校验器同时接受 `items` 与 `groups`，分组内逐项校验 `src/alt/title/caption/credit` |
| P30 | 渲染器不认识 `gallery.groups`、`hotels.gallery` 与 `extraImage` | 原版只支持扁平 3 图图册和无图酒店卡 | `render.mjs` 支持分组图册、酒店图鉴、主卡副图；旧格式向后兼容 |
| P31 | 同一个 HTML 每次都长一个样，换目的地只换文字 | 章节顺序、版式、密度、主题、图册列数全部写死 | v1.1 `adapt.mjs`：按行程天数、目的地数、季节、温度带、章节与素材丰富度派生「主题 + 密度 + 章节顺序 + 图册列数 + 导航标签」，同一份数据可复现，不同旅程自然不同 |
| P32 | 报告里混入 API Key 或本机绝对路径 | 调试时写入凭据或未做脱敏 | `audit.mjs` 拒绝 `sk-`、`AMAP_MAPS_API_KEY=...`、`D:\...` 等敏感串出现在 HTML |
| P33 | 声称「已验收」但没看渲染图 | 只跑了生成命令 | 交付前必须看图（桌面 + 移动 + 关键章节），`audit.mjs --shots` 自动截图并给出坏图/溢出清单；未看不得宣称通过 |
| P34 | 单文件 HTML 里残留外部图片/字体链接，离线打开缺图 | CSS 或正文写了 `https://` 图片地址 | `cli.mjs` 汇总「外部加载数」，必须为 0；`audit.mjs` 逐条检查 `src`/`href` 资源属性 |
| P35 | 亲子、银发、徒步共用同一套每日节奏与准备清单 | 行程模板只按目的地/季节变化，未识别同行人 | `adapt.mjs` 识别 `meta.companions` 或正文关键词，联动时间线间距、清单章节位置与三类专属「编辑建议」准备项 |
| P36 | 同一区域每次生成地图都重新抓 Overpass，慢且易被限流 | 底图几何未持久化，每次渲染都请求外部接口 | `osm-basemap.mjs` 按 bbox+zones 哈希缓存原始 JSON 与派生 SVG（365 天 TTL / `--refresh-osm`），`writeReportAsync` 优先命中缓存 |

## 五、工作流与沟通

- **先对齐再生成**：旅游规划先问 3–5 题附默认建议，只让用户改不同意的；先 A 决策书定路线，再 B 逐日手册 + C 执行包，终稿确认后才出 HTML。
- **三类信息分开**：工具核实的事实 / 用户口述的安排 / 推算与待确认项，证据台账逐条标注来源与状态。
- **诚实交代限制**：没查到的价格、未开售的车票、订单截图缺失的字段、非实拍的参考图，都显式单列，不拿推测填空。
- **每轮结尾附「下一轮建议」**：来自本轮发现 + 记忆，2–3 条具体可执行项，带默认建议。
