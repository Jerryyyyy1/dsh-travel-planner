/* 旅程自适应引擎：由 report.json 本身派生版式、配色、密度、章节顺序与导航。
   不写死任何目的地、天数或图册数量；同一份数据输出可复现，不同旅程自然不同。 */

const THEMES = {
  "tropical-botanical": {
    label: "热带植物志",
    themeColor: "#123c34",
    vars: {
      "--paper": "#f2efe1", "--paper-deep": "#e6e8d6", "--cream": "#fcfaf0",
      "--ink": "#16352d", "--ink-soft": "#2b5145", "--muted": "#5d7568",
      "--line": "rgba(22, 53, 45, 0.16)", "--line-soft": "rgba(22, 53, 45, 0.09)",
      "--cinnabar": "#c65c34", "--cinnabar-deep": "#a44725", "--gold": "#b8893f",
      "--teal": "#2b7866", "--sage": "#dcead8", "--night": "#10362f", "--night-2": "#19483e",
    },
    dark: { sight: ["#1d5244", "#123b32"], food: ["#1c4f43", "#11352d"], weather: "#144237" },
    accent: ["#a6512e", "#d0a04f", "#2b7866"],
  },
  "alpine-frost": {
    label: "寒地雪线",
    themeColor: "#1b3040",
    vars: {
      "--paper": "#eef2f3", "--paper-deep": "#dfe7ea", "--cream": "#fafcfa",
      "--ink": "#162b3a", "--ink-soft": "#2d4757", "--muted": "#647c88",
      "--line": "rgba(22, 43, 58, 0.16)", "--line-soft": "rgba(22, 43, 58, 0.09)",
      "--cinnabar": "#b9553b", "--cinnabar-deep": "#963e29", "--gold": "#a9824c",
      "--teal": "#366e7d", "--sage": "#dbe8ea", "--night": "#132a38", "--night-2": "#1d3b4d",
    },
    dark: { sight: ["#1e4558", "#132d3b"], food: ["#1e4355", "#122b38"], weather: "#173b4d" },
    accent: ["#9f4d36", "#b18b56", "#366e7d"],
  },
  "urban-ink": {
    label: "城市短笺",
    themeColor: "#282a2b",
    vars: {
      "--paper": "#f1eee8", "--paper-deep": "#e5e1d9", "--cream": "#fbfaf7",
      "--ink": "#25282a", "--ink-soft": "#3d4346", "--muted": "#6e7679",
      "--line": "rgba(37, 40, 42, 0.15)", "--line-soft": "rgba(37, 40, 42, 0.08)",
      "--cinnabar": "#b34c37", "--cinnabar-deep": "#8f3a29", "--gold": "#9d7a43",
      "--teal": "#3d6b66", "--sage": "#dfe5e0", "--night": "#24292b", "--night-2": "#343b3d",
    },
    dark: { sight: ["#313d3e", "#232c2d"], food: ["#343a3c", "#232829"], weather: "#263235" },
    accent: ["#a44b35", "#a8844c", "#3d6b66"],
  },
  "heritage-jade": {
    label: "山海手帖",
    themeColor: "#102926",
    vars: {
      "--paper": "#f3eee2", "--paper-deep": "#e9e1d0", "--cream": "#fbf7ed",
      "--ink": "#17322f", "--ink-soft": "#2e4c46", "--muted": "#68756c",
      "--line": "rgba(23, 50, 47, 0.16)", "--line-soft": "rgba(23, 50, 47, 0.09)",
      "--cinnabar": "#c95835", "--cinnabar-deep": "#a9472a", "--gold": "#b4874b",
      "--teal": "#2f6f68", "--sage": "#dde5d9", "--night": "#102926", "--night-2": "#173531",
    },
    dark: { sight: ["#1b4940", "#123831"], food: ["#1d4d44", "#112f2a"], weather: "#153f38" },
    accent: ["#a25130", "#c58b4c", "#2d6e60"],
  },
  "sunlit-ochre": {
    label: "暖陶纪行",
    themeColor: "#2e241d",
    vars: {
      "--paper": "#f6efe1", "--paper-deep": "#ede0c9", "--cream": "#fdf9f0",
      "--ink": "#2b241d", "--ink-soft": "#4b3e32", "--muted": "#7c6d5e",
      "--line": "rgba(43, 36, 29, 0.16)", "--line-soft": "rgba(43, 36, 29, 0.09)",
      "--cinnabar": "#b84e30", "--cinnabar-deep": "#933a22", "--gold": "#a97838",
      "--teal": "#4d6f5d", "--sage": "#e7e3d2", "--night": "#2c221b", "--night-2": "#3f3026",
    },
    dark: { sight: ["#4a3b2c", "#32271e"], food: ["#4b3a2a", "#30251c"], weather: "#3d2e23" },
    accent: ["#a4472b", "#c08a44", "#4d6f5d"],
  },
};

const DENSITY = {
  compact: { "--page-pad": "clamp(1.1rem, 4.2vw, 4.2rem)", "--timeline-gap": "0.95rem", "--gallery-gap": "1rem", bodyScale: "0.96", galleryCols: 2 },
  balanced: { "--page-pad": "clamp(1.25rem, 5.7vw, 5.8rem)", "--timeline-gap": "1.35rem", "--gallery-gap": "1.4rem", bodyScale: "1", galleryCols: 3 },
  airy: { "--page-pad": "clamp(1.4rem, 6.4vw, 6.8rem)", "--timeline-gap": "1.7rem", "--gallery-gap": "1.8rem", bodyScale: "1.03", galleryCols: 3 },
};

const ORDER_BY_TONE = {
  tropical: ["opening", "glance", "route", "days", "sights", "gallery", "food", "weather", "budget", "hotels", "checklist", "evidence", "colophon"],
  alpine: ["opening", "glance", "route", "days", "weather", "gallery", "sights", "food", "budget", "hotels", "checklist", "evidence", "colophon"],
  urban: ["opening", "glance", "route", "days", "food", "sights", "gallery", "weather", "budget", "hotels", "checklist", "evidence", "colophon"],
  heritage: ["opening", "glance", "route", "days", "sights", "food", "gallery", "weather", "budget", "hotels", "checklist", "evidence", "colophon"],
};

// 同行人标签 → 每日节奏与清单前置项（均为「编辑建议」性质的通用准备项，不伪造实时事实）。
const COMPANION_PATTERNS = {
  family: /亲子|带娃|儿童|小朋友|孩子|宝宝|幼儿园|小学生|学龄/i,
  senior: /银发|老人|长辈|父母|爸妈|退休|适老|无障碍|轮椅/i,
  hiking: /徒步|登山|户外|背包|越野|露营|攀岩|重装/i,
};

const PACES = {
  family: {
    id: "family", label: "亲子同行 · 舒缓节奏", tag: "亲子",
    rhythm: "每日 1–2 个主景点，午后预留午休与机动，避免连续长距离步行。",
    timelineGap: "1.65rem", checklistAfter: "days",
    checklistExtra: [
      ["pace-family-id", "儿童证件与优惠票", "核对身份证件、儿童票身高/年龄规则，景区预约时一并确认。"],
      ["pace-family-gear", "推车 / 背带与防晒", "按孩子年龄准备代步与防晒驱蚊，备好换洗衣物。"],
      ["pace-family-food", "补水零食与就近餐点", "安排可随时补给的时段，不把正餐卡得太紧。"],
    ],
  },
  senior: {
    id: "senior", label: "银发同行 · 慢行节奏", tag: "银发",
    rhythm: "每日 1 个主景点，控制台阶与连续步行，午后留白并预留休息点。",
    timelineGap: "1.75rem", checklistAfter: "days",
    checklistExtra: [
      ["pace-senior-med", "常用药与病历", "随身带足常用药、处方与就近医疗点信息。"],
      ["pace-senior-access", "无障碍与电梯动线", "提前确认景区无障碍入口、索道/摆渡与休息座椅。"],
      ["pace-senior-shoes", "防滑舒适鞋与证件优惠", "穿防滑软底鞋，核对老年优惠票与入园证件要求。"],
    ],
  },
  hiking: {
    id: "hiking", label: "徒步同行 · 机动节奏", tag: "徒步",
    rhythm: "早出发避开正午，按路况与天气留弹性，装备与补给在出发前核对。",
    timelineGap: "1.1rem", checklistAfter: "route",
    checklistExtra: [
      ["pace-hiking-gear", "登山鞋与防风防雨层", "按线路难度备鞋、袜、雨具与保暖层，出发前试穿磨合。"],
      ["pace-hiking-nav", "离线轨迹与电源", "提前下载离线地图与轨迹，带足充电宝并核对信号盲区。"],
      ["pace-hiking-supply", "饮水补给与线路复核", "按里程备水与能量补给，临行前复核天气、封山与向导要求。"],
    ],
  },
};

export const CHAPTER_LABELS = {
  opening: ["写在前面", "PREFACE"],
  glance: ["一眼看懂", "AT A GLANCE"],
  route: ["路线与地理", "ROUTE & MAP"],
  days: ["逐日行程", "DAY BY DAY"],
  sights: ["景区深读", "FIELD NOTES"],
  food: ["吃什么", "TABLE NOTES"],
  gallery: ["沿途图册", "FIELD GALLERY"],
  weather: ["天气与穿衣", "WEATHER"],
  budget: ["预算账单", "BUDGET"],
  hotels: ["住哪里", "STAY"],
  checklist: ["行前清单", "CHECKLIST"],
  evidence: ["证据台账", "EVIDENCE"],
  colophon: ["编制说明", "COLOPHON"],
};

const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

const pickMonth = (value) => {
  const m = String(value || "").match(/(\d{4})-(\d{2})|(\d{1,2})\s*月/);
  if (!m) return null;
  return Number(m[2] || m[3]);
};

function detectSeason(report) {
  const dates = (report.days || []).map((d) => d.date).filter(Boolean);
  const months = dates.map(pickMonth).filter(Boolean);
  const month = months[Math.floor(months.length / 2)] || pickMonth(report.meta?.dates || report.meta?.date);
  if (!month) return "unknown";
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";
  return "winter";
}

function detectTempBand(report) {
  const vals = [];
  for (const p of report.weather?.panels || []) {
    if (typeof p.tempMax === "number") vals.push(p.tempMax);
    if (typeof p.tempMin === "number") vals.push(p.tempMin);
  }
  if (!vals.length) return "unknown";
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  if (mean >= 23) return "warm";
  if (mean >= 12) return "mild";
  return "cold";
}

function countDestinations(report) {
  const raw = report.meta?.destination || "";
  const parts = String(raw).split(/[·、,，/／—\-]+/).map((s) => s.trim()).filter((s) => s.length >= 2 && !/^\d/.test(s));
  const named = new Set((report.weather?.panels || []).map((p) => p.city || p.place).filter(Boolean));
  // 副题常写「昆明 2 晚 · 西双版纳 4 晚」，按「地名 + 晚」分段计数。
  const subtitle = String(report.meta?.subtitle || "");
  const stayCities = [...subtitle.matchAll(/([^\s·、,，/／—\-|]{2,10})\s*\d+\s*晚/g)].map((m) => m[1]);
  stayCities.forEach((c) => named.add(c));
  return Math.max(parts.length, named.size, 1);
}

function detectCompanions(report, explicit) {
  const direct = explicit.companions ?? report.meta?.companions ?? report.meta?.party ?? report.meta?.travelers;
  if (Array.isArray(direct) || typeof direct === "string") {
    const labels = Array.isArray(direct) ? direct.join(" ") : direct;
    const found = Object.entries(COMPANION_PATTERNS)
      .filter(([, re]) => re.test(labels))
      .map(([k]) => k);
    if (found.length) return found;
  }
  const text = [
    report.meta?.companions, report.meta?.party, report.meta?.travelers,
    report.meta?.summary, report.meta?.subtitle, report.meta?.title,
    report.opening?.title, report.opening?.lead, report.opening?.snapshotNote,
    ...(report.opening?.assumptions || []),
    ...(report.opening?.paragraphs || []),
    report.glance?.intro, report.checklist?.note,
  ].filter(Boolean).join(" ").slice(0, 8000);
  return Object.entries(COMPANION_PATTERNS)
    .filter(([, re]) => re.test(text))
    .map(([k]) => k);
}

function moveAfter(list, key, anchor) {
  const i = list.indexOf(key);
  const j = list.indexOf(anchor);
  if (i < 0 || j < 0 || i === j + 1) return list;
  const next = list.filter((k) => k !== key);
  const pos = next.indexOf(anchor);
  next.splice(pos + 1, 0, key);
  return next;
}

export function buildAdaptation(report, options = {}) {
  const days = report.days?.length || 0;
  const cities = countDestinations(report);
  const season = detectSeason(report);
  const tempBand = detectTempBand(report);
  const destination = String(report.meta?.destination || "");
  const cityNames = (report.weather?.panels || []).map((p) => p.city || p.place).filter(Boolean).join(" ");
  // 地域/气候线索散落在副题、路线段落与景点名里，不只靠 meta.destination。
  const geoText = [
    destination, cityNames, report.meta?.title, report.meta?.subtitle, report.meta?.summary,
    (report.route?.legs || []).map((l) => l.title || l.route).join(" "),
    (report.sights?.rows || report.sights?.items || []).map((s) => s.title || s.name || s.place).join(" "),
  ].filter(Boolean).join(" ").slice(0, 8000);
  const tropical = /版纳|景洪|勐仑|三亚|海南|西双|热带|普洱|西双版纳/.test(geoText) || (season === "winter" && tempBand === "warm");
  const alpine = /哈尔滨|雪乡|长白|亚布力|西藏|拉萨|北海道|阿尔泰|漠河|冰雪/.test(geoText) || (season === "winter" && tempBand === "cold");
  const explicit = report.meta?.profile || options || {};

  const tone = tropical ? "tropical" : alpine ? "alpine" : (days <= 3 && cities <= 1 ? "urban" : "heritage");
  const seed = hash(destination + "|" + season + "|" + days);
  const theme = explicit.theme || (tropical ? "tropical-botanical"
    : alpine ? "alpine-frost"
    : (days <= 3 && cities <= 1) ? "urban-ink"
    : (seed % 2 === 0 ? "heritage-jade" : "sunlit-ochre"));
  const companions = detectCompanions(report, explicit);
  const pace = companions.length
    ? PACES[companions.find((k) => k === "senior") || companions[0]]
    : null;
  const density = explicit.density || (pace?.id === "hiking" ? "compact"
    : pace ? "airy"
    : (days <= 3 && cities <= 1 ? "compact" : days >= 9 || cities >= 3 ? "airy" : "balanced"));
  const t = THEMES[theme] || THEMES["heritage-jade"];
  const d = DENSITY[density] || DENSITY.balanced;

  const present = (key) => {
    if (key === "days") return days > 0;
    if (key === "glance") return Boolean(report.glance);
    if (key === "route") return Boolean(report.route);
    return Boolean(report[key]);
  };
  let wanted = explicit.chapterOrder || ORDER_BY_TONE[tone] || ORDER_BY_TONE.heritage;
  if (pace && !explicit.chapterOrder) wanted = moveAfter(wanted, "checklist", pace.checklistAfter);
  const chapterOrder = wanted.filter(present);
  const extra = Object.keys(CHAPTER_LABELS).filter((k) => !chapterOrder.includes(k) && present(k));
  chapterOrder.push(...extra);

  const galCount = (report.gallery?.groups || []).reduce((n, g) => n + (g.items?.length || 0), 0) || report.gallery?.items?.length || 0;
  const galleryCols = explicit.galleryCols || (galCount >= 24 && density !== "compact" ? 3 : d.galleryCols);
  const navLabels = Object.fromEntries(Object.entries(CHAPTER_LABELS).map(([k, v]) => [k, v[0]]));
  (report.days || []).forEach((day, i) => {
    const m = String(day.date || "").match(/(\d{1,2})\s*月\s*(\d{1,2})/);
    navLabels["day" + (i + 1)] = m ? m[1] + "/" + m[2] : "D" + (i + 1);
  });

  const cssVars = { ...t.vars, ...d, "--gallery-cols": String(galleryCols) };
  const varLines = Object.entries(cssVars).map(([k, v]) => `  ${k}: ${v};`).join("\n");
  const css = `:root {\n${varLines}\n}\n` +
`body { font-size: ${d.bodyScale}rem; }\n` +
`html { scroll-behavior: smooth; }\n` +
`html[data-theme="${theme}"] .sight-visit { background: linear-gradient(150deg, ${t.dark.sight[0]} 0%, ${t.dark.sight[1]} 100%); }\n` +
`html[data-theme="${theme}"] .food-slip { background-color: ${t.dark.food[1]}; background-image: radial-gradient(ellipse at 15% 0%, rgba(255,255,255,0.08), transparent 44%), linear-gradient(155deg, ${t.dark.food[0]} 0%, ${t.dark.food[1]} 100%); }\n` +
`html[data-theme="${theme}"] .food-spot::before { background: linear-gradient(90deg, ${t.accent[0]} 0%, ${t.accent[1]} 47%, ${t.accent[2]} 100%); }\n` +
`html[data-theme="${theme}"] .weather .weather-panel, html[data-theme="${theme}"] .weather .weather-panel:nth-child(2) { background: ${t.dark.weather}; }\n` +
`html[data-theme="${theme}"] .weather .weather-max, html[data-theme="${theme}"] .weather .weather-min, html[data-theme="${theme}"] .weather .weather-feels-value, html[data-theme="${theme}"] .weather .weather-feels-value strong { font-family: "Segoe UI Variable Display", "Segoe UI", "Helvetica Neue", Arial, "PingFang SC", "Microsoft YaHei", sans-serif; font-variant-numeric: lining-nums tabular-nums; font-feature-settings: "lnum" 1, "tnum" 1; }\n` +
`html[data-theme="${theme}"] .weather .weather-max { font-weight: 600; letter-spacing: -0.045em; }\n` +
`html[data-theme="${theme}"] .weather .weather-min { font-weight: 500; letter-spacing: -0.035em; }\n` +
`html[data-theme="${theme}"] .weather .weather-feels-value, html[data-theme="${theme}"] .weather .weather-feels-value strong { font-weight: 600; letter-spacing: -0.015em; }\n` +
`html[data-theme="${theme}"] .weather .weather-sep { font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; font-weight: 300; }\n` +
`.site-nav { overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; }\n` +
`.site-nav::-webkit-scrollbar { display: none; }\n` +
`.gallery .gallery-grid { gap: var(--gallery-gap); grid-template-columns: repeat(var(--gallery-cols), minmax(0, 1fr)); }\n` +
`@media (max-width: 1000px) { .gallery .gallery-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }\n` +
`@media (max-width: 680px) { .gallery .gallery-grid { grid-template-columns: 1fr; } }\n` +
`@media (max-width: 760px) { html[data-density="compact"] .site-nav a[data-day-link] { display: none; } }\n` +
(pace
  ? `html[data-pace="${pace.id}"] { --timeline-gap: ${pace.timelineGap}; }\n` +
    `.pace-rhythm { margin: 0 0 1.4rem; padding: 0.9rem 1.2rem; border-left: 3px solid var(--accent); background: rgba(255,255,255,0.05); font-size: 0.94em; line-height: 1.65; }\n` +
    `.pace-rhythm strong { color: var(--accent); margin-right: 0.5em; }\n` +
    `.check-group.pace-group { border-color: var(--accent); }\n`
  : "");

  return {
    theme, density, season, tempBand, tone, days, cities, galleryCols,
    companions, pace,
    themeLabel: t.label, themeColor: t.themeColor, chapterOrder, navLabels,
    attributes: {
      lang: "zh-CN",
      "data-theme": theme,
      "data-density": density,
      "data-pace": pace ? pace.id : "standard",
      "data-companions": companions.join(","),
      "data-season": season,
      "data-tone": tone,
      "data-days": String(days),
      "data-cities": String(cities),
    },
    css,
  };
}
