# 把行程做成离线 HTML 报告

对话里的默认交付仍是 Markdown 方案。只有用户明确说“做一份好看/可分享/可打印的行程报告”“网页版”“长图式排版”“保存成 HTML”时，才用本插件自带的 `scripts/report` 引擎；不要为了排版而跳过前面的真实查询与核验。

## 1. 先有证据，再有版面

- 仍按 `SKILL.md` 查 `get-current-date`、12306、Open-Meteo、高德和 `meituan-travel`；报告不是新的事实来源。
- 先列证据台账再写版面文案：每条 `evidence.rows` 写编号、类别、结论、本次读到的值、来源、状态与查询时间；只把工具实际返回的字段写进去。
- 状态口径固定：`verified`（已核验）、`estimate`（规划估算）、`pending`（待现场确认）、`suggested`（编辑建议）。门票候选、游船/公交是否当日运行、资料图季节等未确认事项写在 `pending`，不写成确定承诺。
- 预算用已查真实票价做确定项，其余写区间和假设；把未计入项写入 `budget.excluded`，不制造虚假精度。
- 报告内不出现 API Key、Token、Cookie 或个人订单信息。

## 2. 准备规格与图片

1. 在临时工作目录（例如 `travel-plans/_reports/<slug>/`）准备 `report.json` 与 `assets/`；以插件 `examples/hangzhou.json` 为可运行范本，字段表见 `scripts/report/README.md`。
2. `assetRoot` 写相对 JSON 的素材目录（如 `"assets"`）；所有图片写 `asset:文件名` 或 `asset:子目录/文件名`，不能用外链/绝对路径。
3. 素材优先来源合法的实景图、官方酒店图或已授权地图截图；每张都写 `alt`、`caption`/`credit`。资料图不是当日实拍、夏季图不代表冬季景色，必须在 caption 或正文里说明。
4. 常见图片：`meta.cover` 封面、`route.map` 地图底图 + SVG 覆盖层、每日 `image`、`gallery.items`、可选 `sights.items[].image`、`hotels.items[].image`。实测 JPEG/WebP/SVG 图片会被按魔数识别并内嵌；扩展名不可信，不必手动转码。地图优先用真实坐标矢量底图（见 2.5），不要用外部瓦片。
5. 可执行行动链接（可选，1.0 规格扩展）：`days[].blocks[].links[{label,href}]` 在行程卡内显示为小按钮；`hotels.items[].href` + 可选 `hrefLabel` 在住宿卡内显示“查看实时房态”。仅接受 `http(s)://`；链接只作预订入口，价格/库存/退改仍必须以实时页为准。不要保存密码、Cookie 或带凭据的 URL；API Key 不进入报告 JSON。
5. `route.map.width/height` 必须与底图实际像素一致；所有 `x/y`、`dx/dy`、`paths[].d` 用该像素坐标系。先核对每个停靠点是否落在地图正确位置，路线图层只是说明性示意，不是导航。渲染器会自动给站名留光圈间距、把越界的站名翻到圆点左侧，并在窄屏自动居中主要停靠点；`labels[]` 路径注释是手工摆位，不会自动避让，要在桌面与手机截图里逐条确认注释不压住站名、其它注释和站点圆点。
6. 想补“为什么值得停、现场怎么看”的景点或“怎么点、怎么吃”的餐食，再加可选的 `sights` / `food`：每条都要有可追溯的证据编号，事实、推断与建议分开写；餐食字段里的招牌菜、点单搭配、人均/评分口径、营业时间只能来自已查数据，没查到就省略该卡或明确标待确认，不凑数、不编价格与评分。

## 2.5 旅程自适应（v1.1，按旅程随机应变）

同一套引擎**不得**输出千篇一律的旧版式。渲染器会从 `report.json` 自身推断版式并写入 `<html data-theme data-density data-season data-tone data-days data-cities>`：

- **主题**：热带/冬季温暖目的地 → `tropical-botanical`；冰雪/高寒 → `alpine-frost`；≤3 天单城 → `urban-ink`；其余按目的地+季节哈希在 `heritage-jade` / `sunlit-ochre` 间选择。也可在 `meta.profile` 或 CLI 指定 `theme`。
- **密度与图册列数**：按天数与城市数选 `compact / balanced / airy`；图册 ≥24 张且非紧凑档自动 3 列，可显式设 2/3/4。
- **章节顺序**：按 tone 排序（如寒地旅程把 `weather` 提前到 `gallery` 前；短途城市把 `gallery` 提前），只渲染实际存在的章节；导航与日链接随顺序生成，窄屏自动隐藏日链接并允许横滚。
- **文案与水印**：顶栏水印、图版标题、日期与天数全部从 `meta`/`days` 派生；严禁把上一次旅程的「西湖」「五一」「7 天 6 晚」等字面量带进新报告。
- **真实坐标矢量地图**：优先由 OSM 等真实道路/水系/POI 几何生成等距圆柱投影 SVG（按 cos(纬度) 校正比例），以 `route.map.inlineSvg` 或 `asset:*.svg` 内嵌；`credit` 注明「真实地理底图，非导航轨迹（ODbL）」。若只能手绘示意，必须保证真实地理方位与相对位置，并在图注明确「示意图·非等比例」。绝不使用外链瓦片或在线地图 iframe。
- **显式覆盖**：`meta.profile = {theme, density, galleryCols, chapterOrder}`；或 CLI 加 `--theme ... --density ... --gallery-cols ... --chapter-order opening,days,route,gallery`。

**所有 34 条真实踩坑与代码级防线见插件 `docs/PITFALLS.md`**：改版式或补数据前先对照，尤其 P01 预售期、P03 GCJ-02/WGS-84、P05 酒店口径、P16 水印、P20/P21 矢量图与 SVG 内联、P24/P25 图片来源与字距、P28 数据自洽、P34 外部资源硬拦截。

## 3. 生成与校验

在插件根目录用本机 Node：

```bash
node scripts/report/cli.mjs <report.json> --validate-only
node scripts/report/cli.mjs <report.json> -o <report.html>
node scripts/report/cli.mjs <report.json> -o <report.html> --theme urban-ink --density compact --chapter-order opening,days,route,gallery
node scripts/report/smoke-adapt.mjs   # 自适应引擎冒烟测试（无需网络）
```

使用本机可用的 `node`（或把命令开头的 `node` 换成绝对运行时路径）。`writeReport()` 落盘前执行 `validateExternalRefs()` 硬拦截，输出必有“外部加载：0”，同时打印自适应 profile 与章节顺序。规格校验错误会逐项指出字段/证据引用；先修 JSON，不要绕过校验器。`--validate-only` 不读图，正式渲染还会检查每张素材是否存在且是 JPEG/PNG/WebP/GIF/SVG。

## 4. 交付前看图（推荐做法）

没有实际截图时不要宣称“已验收”。用浏览器（如本机 DSH 自带浏览器能力）打开 `file:///…/report.html`，滚过全页等 reveal 完成、懒加载图片出现后检查：

- 桌面 1440×1000 与手机 390×844 两种视口；手机 `scrollWidth` 应等于视口宽 390，不能有整页横向溢出。地图在手机上可横向滑动，报告会显示“左右滑动”的提示；宽预算/证据表同理。
- 封面、路线图与图注/图例、每天时间线、可选景点深读（图文、事实、看点、到访建议）、餐食手帖（地址、时间、招牌菜、点单与提示）、图集、双曲线与天气数字、预算合计、酒店卡、清单与证据表逐项检查；确认没有重复信息、文字被遮挡或图片不对应文案。手机上的地图提示、图注和图例必须是深字浅底；不能只沿用桌面暗底浅字，否则不可读。
- 交互：导航锚点与章节高亮、阅读进度、回到顶部、天气图悬停/方向键读数与展开逐时表、照片灯箱（点击或 Enter，←/→ 翻页，Esc 关闭并归还焦点）、清单刷新后保留与重置归零。没有 JS 或启用 `prefers-reduced-motion` 时正文也须可见；打印时不应保留顶栏等控件，`client.js` 与打印样式已处理。
- 若发现版式或可读性问题，修 CSS/渲染器后重新生成并重看；不要把带溢出/不可读文字的版本交付。

## 5. 交付与保存

- 工作素材与 JSON 留在工作目录的 `_reports/<slug>/`（或用户指定目录），最终自包含 HTML 复制到用户可见位置，例如 `travel-plans/<目的地>-<YYYYMMDD>-<天数>天.html`；只给一个明确路径。
- 回复里说明“HTML 已生成”、文件路径/链接、核心行程结论与仍待确认项，不让用户自己猜怎么打开；若用户只要聊天方案，不强行生成大文件。
- 自包含 HTML 可离线双击打开；清单只存该浏览器本地 `localStorage`，换浏览器不共享，也不会上传。
- 报告里的日期、车次、票价、天气、酒店起价和营业时间都有时效性；把查询快照写进 `updatedAt`/`evidence.updatedAt`，并提醒临行前复查。

报告字段、状态枚举、自动预算算法与排查见插件 `scripts/report/README.md`。
