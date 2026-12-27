# 行迹手帖 · 离线行程报告引擎

把已经查询、核验过的行程整理成一份可离线打开的单文件 HTML：封面、自适应路线图、分日时间线、可选景点深读、可选餐食手帖、实景图集、逐小时天气、预算、住宿、清单与证据台账，并带章节导航、阅读进度、天气读数、图片灯箱与可保存的行前清单。CSS、JS 和所有图片都会内嵌，不依赖网络、字体 CDN 或构建工具。

当前版本：报告格式 `1.1`（兼容 `1.0`），引擎 `1.2.0`：5 套自适应主题 + 3 档密度 + 按旅程内容重排章节与图册列数 + 「亲子/银发/徒步」同行人节奏 + 缓存复用的真实坐标 OSM 矢量底图。依赖仅 Node.js 内置模块，用任意可用的 `node` 运行即可。踩坑台账与防线见 `docs/PITFALLS.md`（P01–P36）。

## 生成命令

在插件根目录执行：

```bash
node scripts/report/cli.mjs examples/hangzhou.json -o examples/hangzhou.html
node scripts/report/cli.mjs examples/hangzhou.json --validate-only
node scripts/report/cli.mjs --help
```

- `--validate-only` 只校验规格，不读图片、不写 HTML。
- `--theme` / `--density` / `--gallery-cols` / `--chapter-order` 覆盖自适应版式；不传则由 `adapt.mjs` 按旅程内容推断（目的地、副题、路线、景点、季节、气温、天数、城市数）。
- `--companions 亲子|银发|徒步` 覆盖同行人标签，自动调整每日节奏、时间线间距、清单章节位置与专属准备项（也可写在 `meta.companions` 或由正文关键词识别）。
- `--refresh-osm` 强制刷新 OSM Overpass 底图缓存；默认按 bbox+zones 哈希缓存原始 JSON 与派生 SVG 365 天，重复渲染零下载（可用 `OSM_OVERPASS_URL` 指定端点）。在 `route.map.basemap` 中给 `bounds:[south,west,north,east]` 与 `zones` 启用。
- `-o/--out` 省略时写到规格同目录的 `report.html`；`writeReport()` 在落盘前执行 `validateExternalRefs()` 硬拦截外部资源，输出统计报告 HTML 大小、内嵌图片数、“外部加载：0”、自适应 profile 与章节顺序。
- `node scripts/report/smoke-adapt.mjs [fixture.json] [assetsDir]` 一键冒烟测试 35 项：自适应推断、显式覆盖、inlineSvg、章节顺序、外链拦截、三类同行人节奏与 Overpass 缓存命中。
- 本机实测最终样例：`4979.1 KB`（5,098,632 字节）、`外部加载：0`。CLI 统计“内嵌图片：11”是全部 `data:image/` 引用：10 张正文 `<img>`（封面、路线底图、日题图、图集 3 张、景点 3 张、酒店 1 张；其中部分照片跨栏目复用，去重后 7 个）加 1 个 CSS 纸张纹理 SVG；`#lightbox-img` 是打开灯箱前无 `src` 的空占位，不计入这 10 张。样例规格 70,879 字节，素材在 `examples/hangzhou.json`、`examples/assets/`。
- 想在别的项目使用，调用 `scripts/report/render.mjs` 的 `renderReport(report, { assetDir })`、`writeReport(report, outputPath, { assetDir })` 或异步 `writeReportAsync(report, outputPath, { assetDir })`（自动解析并缓存矢量底图）；也可把本目录与 `examples/` 一起复制过去。

## 素材与真实口径

- `assetRoot` 相对于规格 JSON 所在目录解析；样例是 `"assets"`。所有图片 `src` 必须写成 `asset:相对路径`，相对 `assetRoot`；不接受外链、绝对路径或越界路径。
- 支持 JPEG / PNG / WebP / GIF / SVG；按文件魔数决定 MIME，不信任扩展名。找不到、格式不支持或越界会在写盘前报错。全文件图片 base64 内嵌，注意不要塞入原始 20 MB 大图。
- 地图底图优先真实坐标矢量：可用 `route.map.basemap`（Overpass 抓取 + 本地缓存）、`route.map.inlineSvg`（直接内嵌 SVG 字符串，转成 `data:image/svg+xml`）或 `asset:*.svg`；`src` 可省略。`credit` 注明「真实地理底图，非导航轨迹（ODbL）」。不得使用外链瓦片或在线地图 iframe。
- 每张图都应填完整 `alt`、`caption` 或 `credit`；资料图/历史季节照片要说明不代表出行日实景。实测没有外部字体请求，字体走系统宋体/无衬线回退栈；图片许可和署名由作者负责。
- 内容口径来自行程规划，不来自模板占位符：车次、价格、天气、营业时间、酒店等只能写工具实际返回值；`evidence.rows` 的状态只用 `verified` / `pending`，行程块、路线腿、住宿等可用 `verified` / `estimate` / `pending` / `suggested`，渲染成“已核验 / 规划估算 / 待现场确认 / 编辑建议”，不把估算写成已成事实。

## 规格结构

完整可运行样例是 `examples/hangzhou.json`（约 69 KB、18 条证据、2 天行程、3 处景点深读、2 处餐食手帖）。`sights` 与 `food` 是可选顶层字段，不写就不渲染对应章节；写了至少要有 1 条，不能用来放无出处的凑数内容。最小骨架必须包含以下顶层字段：

| 顶层键 | 主要内容 / 约束 |
| --- | --- |
| `version` / `theme` | 可省略；`version` 接受 `"1.0"` 与 `"1.1"`，`theme` 只接受 `"lake-dusk"`（自适应主题由 `meta.profile` 指定）。`assetRoot` 必填非空字符串 |
| `meta` | `id`（小写字母/数字/连字符）、`masthead`、`publication`、`eyebrow`、`title`、`destination`、`subtitle`、`edition`、`summary`、`updatedAt`、`cover{src,alt,caption,credit}`；可选 `profile{theme,density,galleryCols,chapterOrder}` |
| `opening` | `kicker`、`kickerCn`、`title`、`lead`、`paragraphs[]`、`signature`、`principles[{title,text}]`、`assumptions[]`、`snapshotNote` |
| `glance` | `kicker`、`title`、`intro`、`items[{tag,value,title,note,status}]`（至少 3 项） |
| `route` | `kicker`、`title`、`intro`、`note`、`legs[{title,route,duration,distance,basis,note,status}]`（至少 1 条）、`map` |
| `route.map` | `src`（`asset:` 相对路径，或省略并由 `inlineSvg` 提供矢量底图）、`inlineSvg`（可选，自包含 SVG 字符串）、`alt`、`credit`、`width`、`height`、`legendSwatch`（0–100）、`paths[{kind,d}]`、`stops[{n,x,y,label,dx,dy,anchor}]`、`minorStops[]`、`labels[]`、`legend[{kind,label}]`；可选非空文本 `title`、`subtitle`、`coordinates`（副标题与经纬度落款）。`paths`/`stops` 在纯矢量底图模式下可省略 |
| `days` | 至少 2 天；每天 `n`、`date`、`weekday`、`title`、`dek`、`meta[{label,value}]`、可选 `image{src,alt,caption,credit}`、`blocks[]`、可选 `note{label,title,text}` |
| `sights`（可选） | 景点深读；`kicker`、`title`、`intro`、`note`、`items[]`（至少 1 项）。`items[]` 必填 `id`（小写字母/数字/连字符）、`name`、`tag`、`lead`、`what`、`why`、`status`（`verified`/`pending`）、`facts[{label,value}]`（至少 1 项）、`highlights[{title,text}]`（至少 1 项）、`visit{timing,flow,tip}`、`evidence[]`（至少 1 个已有编号）；可选 `image{src,alt,caption,credit}` |
| `food`（可选） | 餐食手帖；`kicker`、`title`、`intro`、`note`、`spots[]`（至少 1 项）。`spots[]` 必填 `id`（同上格式）、`name`、`role`、`tag`、`address`、`hours`、`priceNote`、`rating`（0–5）、`ratingSource`、`lead`、`why`、`order`、`tip`、`status`（`verified`/`pending`）、`dishes[{name,kind,text}]`（至少 1 项）、`evidence[]`（至少 1 个已有编号） |
| `gallery` | `kicker`、`title`、`intro`、`footnote`、`items[{src,alt,title,caption,credit}]`（至少 1 项） |
| `weather` | `kicker`、`title`、`intro`、`updatedAt`、`source`、`note`、`advice[{title,text}]`（至少 1 项）、`panels[]`（至少 1 个） |
| `budget` | `kicker`、`title`、`intro`、`excluded`、`rows[{label,detail,low,high,status}]`（至少 1 行）、`total{bufferPct,note}` |
| `hotels` | `kicker`、`title`、`intro`、`query`、`note`、`items[{role,name,price,priceNote,rating,ratingSource,opening,address,distance,room,cancel,image?,reason,href?,hrefLabel?}]`（至少 1 项） |
| `checklist` | `kicker`、`title`、`intro`、`note`、`groups[{label,tag,items[{id,title,detail}]}]`（至少 1 组、组内至少 1 项，`id` 不重复） |
| `evidence` | `kicker`、`title`、`intro`、`updatedAt`、`rows[{id,category,claim,value,source,status}]`（至少 1 行、`id` 不重复）、`pendingTitle`、`pendingSub`、`pending[{title,text}]`、`logTitle`、`logSub`、`log[{time,text}]`、`methodNote` |
| `colophon` | `kicker`、`title`、`paragraphs[]`、`aside[{label,text}]`、`seal`、`metaLeft`、`metaRight` |

除特别说明外，文本字段必须是非空字符串；数组下限按上表；未知字段不会让校验器报错但不会渲染。

### `days[].blocks[]`

每个行程块包含 `time`、`kind`、`title`、`text`、`status`、可选 `place`、`facts[{label,value}]`、`evidence[]`、可选 `links[{label,href}]`（预订/官方入口，渲染为带外链箭头的小按钮；只接受 `http(s)://`）。`kind` 决定左侧图标，支持 `rail / transit / walk / sight / food / boat / stay / pause`。`evidence` 里的每个编号必须是 `evidence.rows[].id` 中存在的编号；建议先写证据台账再写日程引用。

`hotels.items[].href` 同样只接受 `http(s)://`，可选 `hrefLabel` 默认“查看实时房态”；酒店卡片会在退改信息后渲染一个行动链接。链接不应替代 `priceNote`/`note` 中的查询时间与实时页口径，也不保证外部页面仍可访问。

### `weather.panels[]`

- 文本：`weekday`、`date`、`condition`、`subtitle`、`summary`、`bestWindow`、`bestNote`、`sunrise`、`sunset`。
- 数值：`wmo`（WMO 天气码）、`tempMax`、`tempMin`、`feelsMax`、`feelsMin`、`precipProb`、`precip`、`windMax`、`windGust`、`uv`。
- `series.temp[]` 与 `series.feels[]` 是对应时刻的实际/体感温度数组（至少 2 个有限数字，建议 3 小时间隔的 8 点或逐小时 24 点）；`series.note` 说明抽样口径。
- 样例里两天的逐小时数组来自 Open-Meteo 原始 hourly 序列；整份报告数字应与 `updatedAt` 的查询快照一致，出行前天气变化要重新生成。

### `route.map` 的坐标口径

- `src` 是地图底图；`width` / `height` 是其原始像素尺寸，也是 SVG overlay 的 viewBox。
- `stops[].x,y`、`minorStops[].x,y`、`labels[].x,y` 和 `paths[].d` 都使用底图原始像素坐标。`dx/dy` 是文字相对锚点的偏移；`anchor` 只接受 `start / middle / end`。
- 站名标签会自动留出圆点光圈间距；靠右会出图的整块站名会镜像到圆点左侧，窄屏地图打开时自动把主要停靠点滚入视野。手写 `labels[].x/y` 的路径注释不会参与这套避让，生成后仍要查它与站名、其它注释是否互相遮挡。
- `paths[].kind` 及 `legend[].kind` 只接受 `walk / boat / transit / rail`。路径是说明性路线覆盖层，不是导航轨迹；生成前应在实际底图上核对点位，避免把示意线当导航。
- 路线图在桌面上全幅显示；窄屏时放进 `.map-scroll` 内横向滑动，不压缩成看不清的小地图。底图尺寸比例由 `--map-ratio` 按 `width/height` 传入。手机上的 `<p class="map-swipe-hint">左右滑动，看完整路线图</p>` 与图注、图例必须按浅底深字校验对比度；只给桌面暗底调色会不可读。

### `sights` 与 `food` 的用法

- 两个章节都是可选的、按需补充，不是每个报告都必须写。`id` 须为小写字母/数字/连字符，建议在整份报告内保持唯一；`status` 只用 `verified` / `pending`，`evidence` 中每个编号都必须出现在 `evidence.rows[]`。
- `sights` 面向“为何值得停下、现场如何看”：`lead` 是导语，`what` 是发生了什么/看到什么，`facts` 是速览事实，`highlights[]` 是三段看点，`why` 是编辑建议，`visit{timing,flow,tip}` 是到访时段、动线与提醒。不确定的开放/游船/预约信息标 `pending`，不要写成保证。
- `food` 面向“去哪吃、点什么、有什么要注意”：`role` 区分正餐/小吃，`dishes[{name,kind,text}]` 是菜品卡（`kind` 用作小分类标签，如招牌/主食/甜点），`order` 是点单建议，`priceNote` 与 `ratingSource` 必须写清口径与来源，评分 `rating` 是数值而非字符串。没有真实查到的菜品或评分就不要写。
- 两个章节的图片都走 `asset:` 规则；没图可以省略 `image`，文字卡照常工作。正文提到的人均/价格若只是估算，在 `priceNote` 写明“估算”，不要伪装成实时报价。

### 计算与持久化

- 预算行按 `low` / `high`（高不能小于低）填写；渲染器自动求各行的和，再按 `total.bufferPct` 加上机动金并显示区间，不读取任何外部报价。请把“已查询/估算”写在每行 `detail` 与 `status` 中，把门票/船票/购物等未计入项写入 `budget.excluded`。
- `meta.id` 是浏览器 `localStorage` 清单键的一部分（`dsh-travel-report:v1:<id>:checklist`）；同一报告保留 id 才能续上清单，改了 id 会重置可见勾选状态。清单不联网、不上传。
- 生成后所有动画有 `prefers-reduced-motion` 回退；初始内容通过极小脚本 `client.js` 渐进显示，脚本失效时不会隐藏正文。

## 交互、打印与无障碍

- 顶部栏 `.topbar` 与章节导航 `#site-nav`：桌面常驻；窄屏横向滚动，滚动时同步 `is-active` / `aria-current`。`#read-progress-fill` 以宽度显示阅读进度，外层 progressbar `#read-progress` 更新 `aria-valuenow`（0–100）；底部按钮 `#backtop` 在滚动后出现，点击回到顶部。
- 渐进显示 `.reveal`：`IntersectionObserver` 进入视口时加 `is-in`；脚本只在运行时给根元素加 `js`，并设 2800ms 兜底。`prefers-reduced-motion: reduce` 下直接全部显示、`scroll-behavior` 为 `auto`。
- 天气图 `.weather-chart`：同一坐标系画气温与体感两条曲线，每日标题区大字给出日极值，说明区标明数据口径；鼠标悬停/触摸、或聚焦 SVG 后用 `←` `→` `Home` `End` `Esc` 读取逐时气温与体感，`.wc-tooltip` 同步时间/数值/位置并更新 SVG `aria-label`；`<details class="wc-data">` 保留可展开的完整逐时数值表（样例为 24 行）。窄屏字号和图表自适应放大，不把坐标轴压到不可读。没有脚本时 SVG 与表格仍在正文中。
- 照片灯箱 `dialog#lightbox`：封面、每日题图、图集与酒店图可按 Enter/空格或点击打开；支持关闭、上一张/下一张、Esc 与点击遮罩，关闭后焦点返回原图片。不支持 `<dialog>` 的旧浏览器仍直接显示原图。
- 手机宽度下，路线图 `.map-scroll` 与宽表容器横向滑动；`swipe-hint` 提示仅在窄屏展示。地图面板同时有 `role="region"` 与说明性 `aria-label`；底图下方的 `.map-caption` 与 `.map-legend` 走浅底深字，不沿用暗底配色；宽预算/证据表保留正常字号而不挤成多行。
- 打印样式隐藏顶栏、返回顶部、进度条、灯箱与提示，展开 `details`，不靠固定定位裁切正文；纸面保持报告版式。

## 验收清单

1. `--validate-only` 通过；生成命令返回 0 且“外部加载：0”。
2. 打开 HTML 检查封面、路线图（含图例/署名）、每天时间线、图集、天气、预算、住宿、清单、出处表、版权页；图片是否都是所标地点/季节，天气值与规格是否一致。
3. 至少检查桌面 1440×1000 与手机 390×844：在手机宽度下 `document.documentElement.scrollWidth === 390`，`.map-scroll` / `.budget-table-wrap` / `.ledger-wrap` 的 `scrollWidth > clientWidth` 且横向可滚，三条 `swipe-hint` 可见；滚过页面后所有正文 `<img>` 全部加载完成（样例为 10 张；无 `src` 的 `#lightbox-img` 不计入）。另核对手机地图提示、图注和图例在米白底上可读。
4. 交互抽查：导航锚点与滚动章节高亮（`is-active` + `aria-current`）、进度条（`#read-progress[aria-valuenow]`）与回到顶部；等 reveal 完成后 `.reveal:not(.is-in)` 为 0；逐时天气悬停与键盘读取会更新 tooltip / `aria-label`，逐时表可展开；灯箱可翻页、Esc 关闭并把焦点还给图片；勾选清单重载后仍保留，重置后为 `0 / N`；`prefers-reduced-motion` 下内容仍可见，打印媒体查询隐藏 chrome。
5. 图片不截断 MIME（有 `.webp` 实为 JPEG 的先例，解析器已按魔数处理）；确认包内不写 API Key/Token。

## 文件

`cli.mjs` 命令行、`render.mjs` 渲染与素材嵌入、`validate.mjs` 结构与引用校验、`styles.css` 版式与响应式、`client.js` 阅读进度/章节导航/渐进显示/天气读数/灯箱/离线清单。样例与素材在插件根目录 `examples/`；调用流程见 `skills/travel-plan/references/report-authoring.md`。
