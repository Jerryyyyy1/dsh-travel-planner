import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateReport, ReportValidationError, STATUS_LABELS, REPORT_VERSION } from "./validate.mjs";
import { buildAdaptation, CHAPTER_LABELS } from "./adapt.mjs";
import { validateExternalRefs } from "./validate.mjs";
import { ensureBasemap } from "./osm-basemap.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPORT_CSS = fs.readFileSync(path.join(HERE, "styles.css"), "utf8");
const REPORT_JS = fs.readFileSync(path.join(HERE, "client.js"), "utf8");

const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value) => String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
const pad2 = (value) => String(value).padStart(2, "0");
const fmt1 = (value) => Number(value).toFixed(1);
const fmtThousands = (value) => String(Math.round(Number(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const fmtCny = (value) => "¥" + fmtThousands(value);
const fmtRange = (low, high, symbol = "¥") => {
  if (Math.round(low) === Math.round(high)) return symbol + fmtThousands(low);
  return symbol + fmtThousands(low) + "–" + symbol + fmtThousands(high);
};

const ICON = {
  info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.2v.1"/></svg>',
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.1 7-12A7 7 0 0 0 5 9c0 5.9 7 12 7 12Z"/><circle cx="12" cy="9" r="2.4"/></svg>',
  arrowDown: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v15M5.5 12.5 12 19l6.5-6.5"/></svg>',
  arrowUp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5M5.5 11.5 12 5l6.5 6.5"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.4 4.4L19 7.3"/></svg>',
};

const KIND_META = {
  rail: { label: "城际列车", icon: "▤" },
  transit: { label: "市内交通", icon: "↔" },
  walk: { label: "步行", icon: "⇢" },
  sight: { label: "景点 / 停留", icon: "◆" },
  food: { label: "吃一顿", icon: "◉" },
  boat: { label: "游船", icon: "≈" },
  stay: { label: "住处", icon: "⌂" },
  pause: { label: "歇一会 / 留白", icon: "·" },
};

function sniffMime(buffer, label) {
  const b = buffer;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 6 && (b.subarray(0, 6).toString("ascii") === "GIF87a" || b.subarray(0, 6).toString("ascii") === "GIF89a")) {
    return "image/gif";
  }
  if (b.length >= 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  const head = b.subarray(0, 200).toString("ascii").trimStart();
  if (head.startsWith("<svg") || head.startsWith("<?xml")) return "image/svg+xml";
  throw new Error("素材 " + label + " 不是可识别的 JPEG / PNG / WebP / GIF 文件；按文件魔数判断，不信任扩展名。");
}

function makeAssetResolver(assetDir) {
  if (!assetDir) throw new Error("renderReport 需要 assetDir（用于解析 asset: 开头的自包含图片）。");
  const root = path.resolve(assetDir);
  const cache = new Map();
  return function resolveAsset(src) {
    if (typeof src !== "string" || !src.startsWith("asset:")) {
      throw new Error("图片必须使用 asset:相对路径，不能直接引用外链或未校验的路径：" + String(src));
    }
    if (cache.has(src)) return cache.get(src);
    const rel = src.slice("asset:".length).replaceAll("\\", "/");
    const file = path.resolve(root, rel);
    if (!file.startsWith(root + path.sep)) throw new Error("asset 路径越出素材目录：" + src);
    let buffer;
    try {
      buffer = fs.readFileSync(file);
    } catch {
      throw new Error("找不到素材 " + src + "（解析为 " + file + "）");
    }
    const uri = "data:" + sniffMime(buffer, src) + ";base64," + buffer.toString("base64");
    cache.set(src, uri);
    return uri;
  };
}

function badge(status, labels = STATUS_LABELS) {
  return '<span class="status-badge" data-status="' + esc(status) + '">' + esc(labels[status] || status) + "</span>";
}

function sectionHead(id, { kicker, title, intro, compact = false }) {
  return (
    '<header class="section-head' + (compact ? " is-compact" : "") + ' reveal">' +
    '<div><p class="kicker">' + esc(kicker) + '</p><h2 id="' + id + '-title">' + esc(title) + "</h2></div>" +
    '<p class="head-note">' + esc(intro) + "</p></header>"
  );
}

/* ---------------- header + cover + opening + glance ---------------- */

function renderNav(report, adaptation) {
  const shortLabels = {
    opening: "前言", glance: "速览", route: "路线", days: "日程",
    sights: "细看", food: "食单", gallery: "图册", weather: "天气",
    budget: "预算", hotels: "住处", checklist: "清单", evidence: "出处", colophon: "说明",
  };
  const links = [];
  for (const key of adaptation.chapterOrder) {
    if (key === "days") {
      (report.days || []).forEach((day, index) => {
        const id = "day" + (index + 1);
        links.push([id, adaptation.navLabels[id], String(day.date || "") + " · " + String(day.title || ""), true]);
      });
    } else {
      links.push([key, shortLabels[key] || CHAPTER_LABELS[key]?.[0] || key, CHAPTER_LABELS[key]?.[0] || "", false]);
    }
  }
  return (
    '<header class="topbar" id="topbar">' +
    '<div class="topbar-inner"><a class="brand" href="#top" aria-label="回到封面">' +
    '<span class="brand-mark" aria-hidden="true">行</span>' +
    '<span class="brand-text"><span class="brand-name">行迹手帖</span><span class="brand-sub">TRAVEL DOSSIER</span></span></a>' +
    '<nav class="site-nav" id="site-nav" aria-label="报告目录">' +
    links.map(([id, label, title, isDay]) =>
      '<a href="#' + id + '"' + (isDay ? ' data-day-link="1"' : "") + (title ? ' title="' + esc(title) + '"' : "") + '>' + esc(label) + "</a>"
    ).join("") +
    '<button class="print-button" id="print-report" type="button" hidden>打印 / PDF</button></nav></div>' +
    '<div class="read-progress" id="read-progress" role="progressbar" aria-label="阅读进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="read-progress-fill"></i></div></header>'
  );
}

function renderCover(meta, resolveAsset, report) {
  const cover = meta.cover;
  const dest = meta.destination || "";
  const issueWindow = meta.issueWindow || String(meta.edition || "").split("·")[0].trim() || "FIELD NOTES";
  const facts = report
    ? [
        ["路线", report.days.length + " 日 · " + ((report.route.map && report.route.map.stops) || []).length + " 站"],
        ["天气", report.weather.panels.length + " 日逐时"],
        ["证据", report.evidence.rows.length + " 条"],
        ["快照", report.evidence.updatedAt],
      ]
    : [];
  const factsHtml = facts.length
    ? '<dl class="cover-facts" aria-label="报告数据概览">' +
      facts.map(([label, value]) => "<div><dt>" + esc(label) + "</dt><dd>" + esc(value) + "</dd></div>").join("") +
      "</dl>"
    : "";
  return (
    '<header class="cover" id="cover">' +
    '<div class="cover-media"><img src="' + resolveAsset(cover.src) + '" alt="' + esc(cover.alt) + '" fetchpriority="high"></div>' +
    '<div class="cover-inner">' +
    '<div class="cover-topline"><span>' + esc(meta.publication) + "</span><span>" + esc(issueWindow) + "</span></div>" +
    '<div class="cover-copy">' +
    '<p class="cover-eyebrow">' + esc(meta.eyebrow) + "</p>" +
    '<h1 class="cover-title" id="cover-title">' + esc(meta.title) + "</h1>" +
    '<p class="cover-subtitle" data-destination="' + esc(dest) + '">' + esc(meta.subtitle) + "</p>" +
    '<p class="cover-edition">' + esc(meta.edition) + "</p>" +
    "</div>" +
    '<div class="cover-bottom">' +
    '<div class="cover-bottom-main"><p class="cover-summary">' + esc(meta.summary) + "</p>" + factsHtml + "</div>" +
    '<p class="cover-credit"><strong>' + esc(cover.caption) + "</strong>" + esc(cover.credit) + " · 资料图</p>" +
    "</div></div>" +
    '<div class="destination-seal" role="img" aria-label="目的地：' + esc(dest) + '">' +
    '<span class="seal-cn">' + Array.from(String(dest)).map((ch) => '<span class="seal-ch">' + esc(ch) + '</span>').join("") + '</span><span class="seal-en" aria-hidden="true">' + esc(meta.destinationEn || "DESTINATION") + "</span></div>" +
    '<a class="cover-scroll" href="#opening"><span>向下读 · 入湖</span>' + ICON.arrowDown + "</a></header>"
  );
}

function renderOpening(opening) {
  return (
    '<section class="chapter band-paper opening" id="opening" aria-labelledby="opening-title">' +
    '<div class="chapter-inner"><div class="opening-grid">' +
    '<div class="opening-main reveal">' +
    '<p class="kicker">' + esc(opening.kicker) + (opening.kickerCn ? " · " + esc(opening.kickerCn) : "") + "</p>" +
    '<h2 class="opening-title" id="opening-title">' + esc(opening.title) + "</h2>" +
    '<p class="opening-lead">' + esc(opening.lead) + "</p>" +
    '<div class="opening-copy">' + opening.paragraphs.map((p) => "<p>" + esc(p) + "</p>").join("") + "</div>" +
    '<div class="editor-sign"><span class="editor-seal" aria-hidden="true">行前<br>手帖</span><span>' + esc(opening.signature) + "</span></div>" +
    "</div>" +
    '<aside class="marginalia reveal" aria-label="行前底稿">' +
    "<h3>" + esc(opening.marginTitle || "这次替谁而排") + "</h3>" +
    '<ul class="assumptions">' + opening.assumptions.map((a) => "<li>" + esc(a) + "</li>").join("") + "</ul>" +
    '<ol class="principle-list">' +
    opening.principles
      .map((p, i) => '<li class="principle"><span class="principle-num" aria-hidden="true">' + pad2(i + 1) + '</span><div><h4>' + esc(p.title) + "</h4><p>" + esc(p.text) + "</p></div></li>")
      .join("") +
    "</ol>" +
    '<p class="snapshot-note">' + ICON.info + "<span>" + esc(opening.snapshotNote) + "</span></p>" +
    "</aside></div></div></section>"
  );
}

function renderGlance(glance) {
  return (
    '<section class="chapter band-dark glance" id="glance" aria-labelledby="glance-title">' +
    '<div class="chapter-inner">' +
    sectionHead("glance", { ...glance, compact: true }) +
    '<div class="glance-grid">' +
    glance.items
      .map((item, i) => (
        '<article class="glance-item reveal" data-reveal-group="glance">' +
        '<div class="glance-top"><p class="glance-tag">' + esc(item.tag) + '</p><span class="glance-index" aria-hidden="true">' + pad2(i + 1) + "</span></div>" +
        '<p class="glance-value">' + esc(item.value) + "</p>" +
        '<h3 class="glance-title">' + esc(item.title) + "</h3>" +
        '<p class="glance-note">' + esc(item.note) + "</p>" +
        '<div style="margin-top:.8rem">' + badge(item.status) + "</div>" +
        "</article>"
      ))
      .join("") +
    "</div></div></section>"
  );
}

/* ---------------- map + route ---------------- */

function textWidth(text, fontSize) {
  let width = 0;
  for (const ch of Array.from(text)) {
    const code = ch.codePointAt(0) || 0;
    width += code > 0x2e7f ? fontSize : fontSize * 0.58;
  }
  return width;
}

function mapLabel(x, y, anchor, width, height, fontSize, className, text) {
  const tx = Number(x);
  const ty = Number(y);
  const pad = Math.max(12, fontSize * 0.42);
  let boxX;
  if (anchor === "start") boxX = tx - pad;
  else if (anchor === "end") boxX = tx - width - pad;
  else boxX = tx - width / 2 - pad;
  const boxY = ty - fontSize - 2;
  const boxW = width + pad * 2;
  const boxH = height;
  return (
    '<g class="map-label ' + className + '">' +
    '<rect x="' + boxX.toFixed(1) + '" y="' + boxY.toFixed(1) + '" width="' + boxW.toFixed(1) + '" height="' + boxH + '" rx="4"></rect>' +
    '<text x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" text-anchor="' + esc(anchor) + '">' + esc(text) + "</text></g>"
  );
}

function renderMap(m, resolveAsset) {
  // v1.1: self-contained vector basemap via inlineSvg (P20/P21), no external tiles.
  const mapSrc = m.src || (m.inlineSvg ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(m.inlineSvg) : "");
  const mapPaths = m.paths || [];
  const mapStops = m.stops || [];
  const fitMarker = (point, fontSize) => {
    const width = textWidth(point.label || "", fontSize);
    const pad = Math.max(12, fontSize * 0.42);
    const radius = fontSize >= 40 ? 46 : 16;
    // Clear the full halo, not just the coloured centre; keep a little air next
    // to the pill so the label never looks glued to (or hidden under) the dot.
    const gap = Math.max(radius + pad + 18, Math.abs(point.dx || 0));
    const anchor = point.anchor || "middle";
    if (anchor === "middle") return point;
    if (anchor === "end") {
      const left = point.x - gap - width - pad;
      return left < 10 ? { ...point, dx: gap, anchor: "start" } : { ...point, dx: -gap, anchor: "end" };
    }
    // A label that would run past the plate edge is mirrored to the marker's left.
    if (point.x + gap + width + pad > m.width - 10) {
      const left = point.x - gap - width - pad;
      return left < 10 ? point : { ...point, dx: -gap, anchor: "end" };
    }
    return { ...point, dx: gap, anchor: "start" };
  };
  const fittedMinor = (m.minorStops || []).map((s) => fitMarker(s, 32));
  const fittedStops = mapStops.map((s) => fitMarker(s, 43));
  const paths = mapPaths
    .map((p) => (
      '<path class="route-path kind-' + p.kind + ' is-halo" d="' + esc(p.d) + '"></path>' +
      '<path class="route-path kind-' + p.kind + '" d="' + esc(p.d) + '"></path>'
    ))
    .join("");
  const minors = fittedMinor
    .map((s) => (
      '<g class="minor-stop-group" transform="translate(' + s.x.toFixed(1) + " " + s.y.toFixed(1) + ')"><circle class="minor-stop" r="16"></circle></g>' +
      mapLabel(s.x + s.dx, s.y + s.dy, s.anchor, textWidth(s.label, 32), 46, 32, "minor", s.label)
    ))
    .join("");
  const stops = fittedStops
    .map((s) => {
      const kind = ["sight", "food", "stay"].includes(s.kind) ? s.kind : "sight";
      return (
        '<g class="stop ' + kind + '" transform="translate(' + s.x.toFixed(1) + " " + s.y.toFixed(1) + ')">' +
        '<circle class="stop-halo" r="46"></circle><circle class="stop-dot" r="30"></circle>' +
        '<text x="0" y="1">' + esc(s.n) + "</text></g>" +
        mapLabel(s.x + s.dx, s.y + s.dy, s.anchor, textWidth(s.label, 43), 59, 43, "", s.label)
      );
    })
    .join("");
  const extra = (m.labels || [])
    .map((l) => mapLabel(l.x, l.y, l.anchor, textWidth(l.text, 31), 44, 31, "note", l.text))
    .join("");
  const legend = m.legend && m.legend.length
    ? '<ul class="map-legend" aria-label="路线图例">' +
      m.legend.map((l) => '<li><i class="legend-line kind-' + l.kind + '" aria-hidden="true"></i>' + esc(l.label) + "</li>").join("") +
      "</ul>"
    : "";
  const plateTitle = m.title ? '<h3 class="map-plate-title">' + esc(m.title) + "</h3>" : "";
  const plateSubtitle = m.subtitle ? '<p class="map-plate-sub">' + esc(m.subtitle) + "</p>" : "";
  const kindCounts = mapPaths.reduce((acc, p) => {
    acc[p.kind] = (acc[p.kind] || 0) + 1;
    return acc;
  }, {});
  const kindSummary = Object.entries(kindCounts).map(([k, v]) => v + " 段").join(" · ");
  const focusStops = fittedStops.length ? fittedStops : fittedMinor;
  let focusLeft = Infinity;
  let focusRight = -Infinity;
  for (const s of focusStops) {
    const fontSize = fittedStops.length ? 43 : 32;
    const width = textWidth(s.label || "", fontSize);
    const pad = Math.max(12, fontSize * 0.42);
    const tx = s.x + (s.dx || 0);
    const labelLeft = s.anchor === "start" ? tx - pad : s.anchor === "end" ? tx - width - pad : tx - width / 2 - pad;
    focusLeft = Math.min(focusLeft, s.x - 46, labelLeft);
    focusRight = Math.max(focusRight, s.x + 46, labelLeft + width + pad * 2);
  }
  const focusX = Number.isFinite(focusLeft)
    ? (((focusLeft + focusRight) / 2) / m.width * 100).toFixed(2)
    : "";
  const compass =
    '<div class="map-compass" role="img" aria-label="指北针：图面上方为北">' +
    '<span class="map-compass-n" aria-hidden="true">N</span>' +
    '<svg viewBox="0 0 96 96" aria-hidden="true"><circle class="compass-ring" cx="48" cy="48" r="40"></circle>' +
    '<circle class="compass-ring inner" cx="48" cy="48" r="31"></circle>' +
    '<path class="compass-ray" d="M48 8v10M48 78v10M8 48h10M78 48h10"></path>' +
    '<path class="compass-needle north" d="M48 14 55 48 48 44 41 48Z"></path>' +
    '<path class="compass-needle south" d="M48 82 55 48 48 52 41 48Z"></path>' +
    '<circle class="compass-pin" cx="48" cy="48" r="3.7"></circle></svg>' +
    '<span class="map-compass-caption" aria-hidden="true">北</span></div>';
  return (
    '<figure class="route-map reveal">' +
    '<header class="map-plate-head">' +
    '<div class="map-plate-heading"><p class="map-plate-kicker"><span>ATLAS PLATE 01</span>行路图版</p>' +
    plateTitle + plateSubtitle + "</div>" + compass +
    "</header>" +
    '<div class="map-frame">' +
    '<p class="swipe-hint map-swipe-hint" aria-hidden="true">左右滑动，看完整路线图</p>' +
    '<div class="map-scroll" tabindex="0" role="region" aria-label="路线示意图，可横向滚动"' + (focusX ? ' data-focus-x="' + focusX + '"' : "") + ">" +
    '<div class="map-canvas" style="--map-ratio:' + m.width + " / " + m.height + '">' +
    '<img class="map-base" src="' + (/^(?:data:image\/|https?:\/\/)/i.test(mapSrc) ? esc(mapSrc) : resolveAsset(mapSrc)) + '" alt="' + esc(m.alt) + '" loading="lazy">' +
    '<div class="map-tint" aria-hidden="true"></div>' +
    '<svg class="map-overlay" viewBox="0 0 ' + m.width + " " + m.height + '" role="img" aria-label="' + esc(m.alt) + '" preserveAspectRatio="xMidYMid meet">' +
    paths + minors + stops + extra + "</svg></div></div>" +
    '<div class="map-frame-foot">' + (m.coordinates ? '<span class="map-frame-degree">' + esc(m.coordinates) + "</span>" : '<span class="map-frame-degree">示意图 · 非等比例</span>') +
    '<span class="map-frame-count">' + mapStops.length + " 个停留点 · " + kindSummary + "</span></div>" +
    "</div>" +
    '<figcaption class="map-caption"><strong>' + esc(m.alt) + "</strong><span>" + esc(m.credit) + "</span></figcaption>" +
    legend +
    "</figure>"
  );
}
function renderRoute(route, resolveAsset, destination = "") {
  const legs = route.legs
    .map((leg, i) => (
      '<li class="leg reveal">' +
      '<span class="leg-num" aria-hidden="true">' + pad2(i + 1) + "</span>" +
      "<div><h3>" + esc(leg.title) + " " + badge(leg.status) + "</h3>" +
      '<p class="leg-route">' + esc(leg.route) + "</p>" +
      '<ul class="leg-meta"><li>' + esc(leg.duration) + "</li><li>" + esc(leg.distance) + "</li><li>" + esc(leg.basis) + "</li></ul>" +
      '<p class="leg-note">' + esc(leg.note) + "</p></div></li>"
    ))
    .join("");
  return (
    '<section class="chapter band-dark route" id="route" data-watermark="' + esc(destination) + '" aria-labelledby="route-title">' +
    '<div class="chapter-inner">' +
    sectionHead("route", route) +
    renderMap(route.map, resolveAsset) +
    '<div class="route-grid">' +
    '<ol class="route-legs">' + legs + "</ol>" +
    '<aside class="route-aside reveal"><p class="route-aside-note"><strong>行前提醒</strong> ' + esc(route.note) + "</p></aside>" +
    "</div></div></section>"
  );
}

/* ---------------- days ---------------- */

function inlineLinks(links, cls) {
  if (!Array.isArray(links) || !links.length) return "";
  return (
    '<p class="inline-links' + (cls ? " " + cls : "") + '">' +
    links.map((l) =>
      '<a class="inline-link" href="' + esc(l.href) + '" target="_blank" rel="noopener noreferrer">' +
      esc(l.label) + '<span class="inline-link-arrow" aria-hidden="true">↗</span></a>'
    ).join("") + "</p>"
  );
}

function renderDay(day, index, resolveAsset) {
  const dayClass = index % 2 === 0 ? "day-one" : "day-two";
  const hero = day.image
    ? '<figure class="day-hero reveal"><img src="' + resolveAsset(day.image.src) + '" alt="' + esc(day.image.alt) + '" loading="lazy">' +
      "<figcaption><strong>" + esc(day.image.caption) + "</strong><span>" + esc(day.image.credit) + "</span></figcaption></figure>"
    : "";
  const meta = day.meta
    .map((m) => "<div><dt>" + esc(m.label) + "</dt><dd>" + esc(m.value) + "</dd></div>")
    .join("");
  const timeline = day.blocks
    .map((b) => {
      const kind = KIND_META[b.kind] ? b.kind : "pause";
      const km = KIND_META[kind];
      const large = ["sight", "food", "rail", "boat", "stay"].includes(kind);
      const place = b.place ? '<p class="tplace">' + ICON.pin + "<span>" + esc(b.place) + "</span></p>" : "";
      const facts = b.facts && b.facts.length
        ? '<ul class="tfacts">' + b.facts.map((f) => "<li><b>" + esc(f.label) + "</b>" + esc(f.value) + "</li>").join("") + "</ul>"
        : "";
      const evidence = b.evidence && b.evidence.length
        ? '<p class="tevidence"><span>依据</span>' + b.evidence.map((ref) => '<a href="#ev-' + esc(ref) + '">' + esc(ref) + "</a>").join("") + "</p>"
        : "";
      return (
        '<li class="timeline-item reveal" data-kind="' + esc(kind) + '" data-status="' + esc(b.status) + '">' +
        '<time class="timeline-time">' + esc(b.time) + "</time>" +
        '<span class="timeline-node" aria-hidden="true"></span>' +
        '<article class="timeline-card' + (large ? " tlarge" : "") + '">' +
        '<div class="tcard-top"><span class="kind"><span aria-hidden="true">' + km.icon + "</span>" + esc(km.label) + "</span>" + badge(b.status) + "</div>" +
        "<h3>" + esc(b.title) + "</h3>" + place +
        '<p class="ttext">' + esc(b.text) + "</p>" + facts + inlineLinks(b.links) + evidence +
        "</article></li>"
      );
    })
    .join("");
  const note = day.note
    ? '<aside class="day-note reveal"><p class="day-note-label">备选方案 / 把退路也写进计划</p><h3>' + esc(day.note.title) +
      "</h3><p>" + esc(day.note.text) + "</p></aside>"
    : "";
  return (
    '<section class="chapter day ' + dayClass + '" id="day' + (index + 1) + '" aria-labelledby="day' + (index + 1) + '-title">' +
    '<div class="chapter-inner">' +
    '<header class="day-head reveal"><div class="day-number" aria-hidden="true">' + esc(day.n) + "</div>" +
    '<div><p class="day-date">' + esc(day.date) + " · " + esc(day.weekday) + "</p>" +
    '<h2 class="day-title" id="day' + (index + 1) + '-title">' + esc(day.title) + "</h2>" +
    '<p class="day-dek">' + esc(day.dek) + "</p>" +
    '<dl class="day-meta">' + meta + "</dl></div></header>" +
    hero +
    '<ol class="timeline">' + timeline + "</ol>" + note +
    "</div></section>"
  );
}

/* ---------------- gallery ---------------- */

function renderGallery(gallery, resolveAsset) {
  let num = 0;
  const card = (it) => {
    num += 1;
    return (
      '<figure class="gallery-card reveal" data-reveal-group="gallery">' +
      '<div class="gallery-frame"><img src="' + resolveAsset(it.src) + '" alt="' + esc(it.alt) + '" loading="lazy">' +
      "</div>" +
      '<figcaption class="gallery-caption"><span class="gallery-num" aria-hidden="true">' + pad2(num) + '</span><div><h3>' + esc(it.title) + "</h3><p>" + esc(it.caption) +
      '</p><p class="gallery-credit">' + esc(it.credit) + "</p></div></figcaption></figure>"
    );
  };
  const groups = gallery.groups && gallery.groups.length
    ? gallery.groups.map((g) => (
        '<div class="gallery-group reveal" data-reveal-group="gallery">' +
        '<header class="gallery-group-head"><span class="gallery-group-label">' + esc(g.label) + "</span>" +
        "<h3>" + esc(g.title) + "</h3>" + (g.note ? "<p>" + esc(g.note) + "</p>" : "") + "</header>" +
        '<div class="gallery-grid">' + g.items.map(card).join("") + "</div></div>"
      )).join("")
    : '<div class="gallery-grid">' + (gallery.items || []).map(card).join("") + "</div>";
  return (
    '<section class="chapter band-paper-deep gallery" id="gallery" aria-labelledby="gallery-title">' +
    '<div class="chapter-inner">' + sectionHead("gallery", gallery) +
    groups +
    '<p class="gallery-footnote reveal">' + esc(gallery.footnote) + "</p>" +
    "</div></section>"
  );
}

/* ---------------- field notes: sights + food ---------------- */

function refLinks(refs) {
  return (refs || []).map((ref) => '<a class="ref-chip" href="#ev-' + esc(ref) + '">' + esc(ref) + "</a>").join("");
}

function renderSights(sights, resolveAsset) {
  const items = sights.items
    .map((s, i) => {
      const figure = s.image
        ? '<figure class="sight-figure">' +
          '<div class="sight-photo"><img src="' + resolveAsset(s.image.src) + '" alt="' + esc(s.image.alt) + '" loading="lazy">' +
          '<span class="sight-photo-stamp" aria-hidden="true">' + pad2(i + 1) + " / FIELD PHOTO</span></div>" +
          '<figcaption><p class="sight-photo-caption">' + esc(s.image.caption) + '</p><p class="sight-photo-credit">' + esc(s.image.credit) + "</p></figcaption></figure>"
        : "";
      const facts = s.facts
        .map((f) => '<li><span class="sight-fact-label">' + esc(f.label) + '</span><strong class="sight-fact-value">' + esc(f.value) + "</strong></li>")
        .join("");
      const highlights = s.highlights
        .map((h, j) =>
          '<li class="sight-highlight"><span class="sight-highlight-no" aria-hidden="true">' + pad2(j + 1) + '</span><div><h5>' + esc(h.title) + '</h5><p>' + esc(h.text) + "</p></div></li>"
        )
        .join("");
      return (
        '<article class="sight-card reveal" id="sight-' + esc(s.id) + '" aria-labelledby="sight-' + esc(s.id) + '-name">' +
        figure +
        '<div class="sight-copy">' +
        '<p class="sight-index"><span class="sight-tag">' + esc(s.tag) + '</span><span class="sight-index-no" aria-hidden="true">NO. ' + pad2(i + 1) + "</span></p>" +
        '<div class="sight-title-row"><h3 class="sight-name" id="sight-' + esc(s.id) + '-name">' + esc(s.name) + "</h3>" + badge(s.status) + "</div>" +
        '<p class="sight-lead">' + esc(s.lead) + "</p>" +
        '<ul class="sight-facts" aria-label="' + esc(s.name) + '基本情况">' + facts + "</ul>" +
        '<div class="sight-block"><h4><span aria-hidden="true">01</span>这是什么</h4><p class="sight-what">' + esc(s.what) + "</p></div>" +
        '<div class="sight-block"><h4><span aria-hidden="true">02</span>走近之后，读什么</h4><ol class="sight-highlights">' + highlights + "</ol></div>" +
        '<div class="sight-why"><p class="sight-smallcap">WHY THIS STOP / 为什么选它</p><p>' + esc(s.why) + "</p></div>" +
        '<div class="sight-visit"><h4>怎么游 <span>这一段的时间与走法</span></h4><dl class="sight-visit-list">' +
        "<div><dt>时机</dt><dd>" + esc(s.visit.timing) + "</dd></div>" +
        "<div><dt>动线</dt><dd>" + esc(s.visit.flow) + "</dd></div>" +
        "<div><dt>提醒</dt><dd>" + esc(s.visit.tip) + "</dd></div>" +
        '</dl></div>' +
        '<p class="sight-evidence"><span>依据</span>' + refLinks(s.evidence) + "</p>" +
        "</div></article>"
      );
    })
    .join("");
  return (
    '<section class="chapter sights" id="sights" aria-labelledby="sights-title">' +
    '<div class="chapter-inner">' + sectionHead("sights", sights) +
    '<div class="sights-list">' + items + "</div>" +
    '<p class="sights-note reveal"><span aria-hidden="true">注</span>' + esc(sights.note) + "</p>" +
    "</div></section>"
  );
}

function renderFood(food) {
  const spots = food.spots
    .map((s, i) => {
      const dishes = s.dishes
        .map((d, j) =>
          '<li class="dish-item"><div class="dish-name-wrap"><span class="dish-no" aria-hidden="true">' + pad2(j + 1) + '</span><div><h5>' + esc(d.name) + '</h5><p class="dish-kind">' + esc(d.kind) + "</p></div></div>" +
          '<p class="dish-text">' + esc(d.text) + "</p></li>"
        )
        .join("");
      return (
        '<article class="food-spot reveal" id="food-' + esc(s.id) + '" aria-labelledby="food-' + esc(s.id) + '-name">' +
        '<header class="food-head"><div class="food-head-main"><p class="food-role"><span>TABLE ' + pad2(i + 1) + "</span> · " + esc(s.role) + "</p>" +
        '<div class="food-title-row"><h3 class="food-name" id="food-' + esc(s.id) + '-name">' + esc(s.name) + '</h3><span class="food-tag">' + esc(s.tag) + "</span></div></div>" +
        '<div class="food-head-side">' + badge(s.status) + "</div></header>" +
        '<p class="food-lead">' + esc(s.lead) + "</p>" +
        '<div class="food-columns"><div class="food-main">' +
        '<div class="food-why"><h4><small>WHY THIS TABLE</small>为什么选这家</h4><p>' + esc(s.why) + "</p></div>" +
        '<div class="food-menu"><h4><small>HOW TO ORDER</small>怎么点 · 菜式速记</h4><ol class="dish-list">' + dishes + "</ol></div>" +
        "</div>" +
        '<aside class="food-slip" aria-label="' + esc(s.name) + ' 点单备忘"><div class="food-slip-head"><p class="food-slip-kicker">ORDER SLIP / 点单纸</p><h4>这一桌，先问再点</h4></div>' +
        '<dl class="food-slip-facts">' +
        '<div><dt>地址</dt><dd>' + esc(s.address) + "</dd></div>" +
        '<div><dt>营业</dt><dd>' + esc(s.hours) + "</dd></div>" +
        '<div><dt>参考人均</dt><dd class="slip-price">' + esc(s.priceNote) + "</dd></div>" +
        '<div><dt>评价</dt><dd>' + fmt1(s.rating) + " / 5 · " + esc(s.ratingSource) + "</dd></div>" +
        "</dl>" +
        '<div class="food-order"><h5>两人怎么点</h5><p>' + esc(s.order) + "</p></div>" +
        '<p class="food-tip"><strong>到店提醒</strong> ' + esc(s.tip) + "</p>" +
        '<p class="food-evidence"><span>依据</span>' + refLinks(s.evidence) + "</p>" +
        "</aside></div></article>"
      );
    })
    .join("");
  return (
    '<section class="chapter food" id="food" aria-labelledby="food-title">' +
    '<div class="chapter-inner">' + sectionHead("food", food) +
    '<div class="food-list">' + spots + "</div>" +
    '<p class="food-note reveal"><span aria-hidden="true">味</span>' + esc(food.note) + "</p>" +
    "</div></section>"
  );
}

/* ---------------- weather ---------------- */

function weatherGlyph(code) {
  let glyph;
  if (code === 0) {
    glyph = '<circle cx="24" cy="24" r="7"/><path d="M24 6v5M24 37v5M6 24h5M37 24h5M11.3 11.3l3.6 3.6M33.1 33.1l3.6 3.6M36.7 11.3l-3.6 3.6M14.9 33.1l-3.6 3.6"/>';
  } else if (code === 1 || code === 2) {
    glyph = '<circle cx="18" cy="18" r="6"/><path d="M18 6v4M18 26v4M6 18h4M26 18h4M9.5 9.5l2.8 2.8M23.7 23.7l2.8 2.8M26.5 9.5l-2.8 2.8"/><path d="M15 36h22a7 7 0 0 0 0-14 10 10 0 0 0-19-2 8 8 0 0 0-3 16Z"/>';
  } else if (code === 3) {
    glyph = '<path d="M9 28h27a7 7 0 0 0 0-14 10 10 0 0 0-19-2 8.5 8.5 0 0 0-8 16Z"/><path d="M14 34h22a6 6 0 0 0 0-12"/>';
  } else if ([45, 48].includes(code)) {
    glyph = '<path d="M8 17h32M8 24h32M8 31h32M15 10h18M15 38h18"/>';
  } else if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    glyph = '<path d="M11 29h25a7 7 0 0 0 0-14 10 10 0 0 0-19-2 8 8 0 0 0-6 16Z"/><path d="M16 35h.1M24 35h.1M32 35h.1M20 41h.1M28 41h.1"/>';
  } else if ([51, 53, 55, 56, 57].includes(code)) {
    glyph = '<path d="M11 28h25a7 7 0 0 0 0-14 10 10 0 0 0-19-2 8 8 0 0 0-6 16Z"/><path d="M17 34v3M24 34v4M31 34v3"/>';
  } else if (code >= 95) {
    glyph = '<path d="M11 28h25a7 7 0 0 0 0-14 10 10 0 0 0-19-2 8 8 0 0 0-6 16Z"/><path d="m24 29-4 8h6l-2 8 8-11h-6l3-5"/>';
  } else {
    glyph = '<path d="M11 29h25a7 7 0 0 0 0-14 10 10 0 0 0-19-2 8 8 0 0 0-6 16Z"/><path d="M17 35l-1 4M24 35l-1 4M31 35l-1 4"/>';
  }
  return '<svg viewBox="0 0 48 48" aria-hidden="true">' + glyph + "</svg>";
}

function smoothPath(points) {
  if (!points.length) return "";
  if (points.length === 1) return "M" + points[0][0].toFixed(1) + " " + points[0][1].toFixed(1);
  let d = "M" + points[0][0].toFixed(1) + " " + points[0][1].toFixed(1);
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += " C" + c1x.toFixed(1) + " " + c1y.toFixed(1) + " " + c2x.toFixed(1) + " " + c2y.toFixed(1) +
      " " + p2[0].toFixed(1) + " " + p2[1].toFixed(1);
  }
  return d;
}

function clockHour(label) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(label || "");
  if (!m) return null;
  const h = Number(m[1]) + Number(m[2]) / 60;
  return h >= 0 && h <= 24 ? h : null;
}

function renderWeatherChart(panel, index = 0) {
  const temp = panel.series.temp;
  const feels = panel.series.feels;
  const n = temp.length;
  const all = [...temp, ...feels];
  const low = Math.floor(Math.min(...all) / 5) * 5;
  const high = Math.ceil(Math.max(...all) / 5) * 5;
  const span = Math.max(high - low, 1);
  const W = 640;
  const H = 252;
  const left = 50;
  const right = 18;
  const top = 36;
  const bottom = 40;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const step = plotW / Math.max(n - 1, 1);
  const xOf = (i) => left + i * step;
  const yOf = (v) => top + ((high - v) / span) * plotH;
  const baseY = H - bottom;
  const pts = (values) => values.map((v, i) => [xOf(i), yOf(v)]);
  const ticks = [];
  for (let v = low; v <= high + 0.001; v += 5) ticks.push(v);
  const grids = ticks
    .map((v) => '<line class="wc-grid' + (v === 0 ? " wc-zero" : "") + '" x1="' + left + '" y1="' + yOf(v).toFixed(1) + '" x2="' + (W - right) + '" y2="' + yOf(v).toFixed(1) + '"/>' +
      '<text x="' + (left - 11) + '" y="' + (yOf(v) + 4).toFixed(1) + '" text-anchor="end">' + v + "°</text>")
    .join("");
  const xIndexes = [0, 6, 12, 18, 23].filter((i) => i < n);
  const xAxis = xIndexes
    .map((i) => {
      let x = xOf(i);
      const anchor = i === 0 ? "start" : i === n - 1 ? "end" : "middle";
      if (i === n - 1) x = W - right;
      return '<line class="wc-x-tick" x1="' + xOf(i).toFixed(1) + '" y1="' + baseY + '" x2="' + xOf(i).toFixed(1) + '" y2="' + (baseY + 6) + '"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + (H - 11) + '" text-anchor="' + anchor + '">' + pad2(i) + ":00</text>";
    })
    .join("");
  const linePoints = [0, 6, 12, 18, 23].filter((i) => i < n);
  const dots = linePoints
    .map((i) => {
      const x = xOf(i).toFixed(1);
      return '<circle class="wc-point" cx="' + x + '" cy="' + yOf(temp[i]).toFixed(1) + '" r="4.2"/><circle class="wc-point feels" cx="' + x + '" cy="' + yOf(feels[i]).toFixed(1) + '" r="3.6"/>';
    })
    .join("");
  const times = String(panel.bestWindow || "").match(/\d{1,2}:\d{2}/g) || [];
  const h1 = clockHour(times[0]);
  const h2 = clockHour(times[1]);
  let warmBand = "";
  let warmLabel = "";
  if (h1 !== null && h2 !== null && h2 > h1) {
    const x1 = Math.max(left, left + (h1 / Math.max(n - 1, 1)) * plotW);
    const x2 = Math.min(W - right, left + (h2 / Math.max(n - 1, 1)) * plotW);
    warmBand = '<rect class="wc-warm-band" x="' + x1.toFixed(1) + '" y="' + top + '" width="' + (x2 - x1).toFixed(1) + '" height="' + plotH + '" rx="6"><title>最暖窗口 ' + esc(panel.bestWindow) + "</title></rect>";
    warmLabel = '<text class="wc-warm-label" x="' + ((x1 + x2) / 2).toFixed(1) + '" y="' + (top - 13) + '" text-anchor="middle">最暖 ' + esc(panel.bestWindow) + "</text>";
  }
  const gradId = "wc-fill-" + index;
  const fillD = smoothPath(pts(temp)) + " L " + xOf(n - 1).toFixed(1) + " " + baseY + " L " + left + " " + baseY + " Z";
  const dataHours = temp.map((_, i) => pad2(i) + ":00");
  const rows = temp
    .map((v, i) => "<tr><th scope=\"row\">" + dataHours[i] + "</th><td>" + fmt1(v) + "°C</td><td>" + fmt1(feels[i]) + "°C</td></tr>")
    .join("");
  return (
    '<div class="weather-chart-block">' +
    '<div class="weather-chart-head"><p>HOURLY READING / 逐时读冷暖</p><p><span>最暖窗口</span><strong>' + esc(panel.bestWindow) + "</strong></p></div>" +
    '<div class="weather-chart" data-temp="' + temp.map(fmt1).join(",") + '" data-feels="' + feels.map(fmt1).join(",") + '" data-hours="' + dataHours.join(",") + '" data-w="' + W + '" data-h="' + H + '" data-left="' + left + '" data-right="' + right + '" data-top="' + top + '" data-bottom="' + bottom + '">' +
    '<svg viewBox="0 0 ' + W + " " + H + '" role="img" tabindex="0" aria-label="' + esc(panel.date) + '逐小时气温与体感温度曲线；左右方向键逐时读取">' +
    '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#e6a15d" stop-opacity=".34"/><stop offset="100%" stop-color="#e6a15d" stop-opacity=".02"/></linearGradient></defs>' +
    warmBand + grids +
    '<path class="wc-temp-fill" d="' + fillD + '" fill="url(#' + gradId + ')"/>' +
    '<path class="wc-feels" d="' + smoothPath(pts(feels)) + '"/><path class="wc-temp" d="' + smoothPath(pts(temp)) + '"/>' +
    dots + xAxis + warmLabel +
    '<g class="wc-cursor" aria-hidden="true"><line x1="' + left + '" y1="' + top + '" x2="' + left + '" y2="' + baseY + '"></line><circle class="temp" r="5"></circle><circle class="feels" r="4"></circle></g>' +
    "</svg>" +
    '<div class="wc-tooltip" aria-hidden="true"></div>' +
    '<ul class="weather-chart-legend"><li><i class="chart-key temp"></i>气温 °C</li><li><i class="chart-key feels"></i>体感 °C</li><li><i class="chart-key band"></i>最暖窗口</li><li class="chart-note">' + esc(panel.series.note) + "</li></ul>" +
    '<details class="wc-data"><summary>逐小时数值表</summary><div class="wc-data-scroll" tabindex="0"><table>' +
    "<caption>" + esc(panel.date) + " 逐小时气温与体感（°C）</caption><thead><tr><th scope=\"col\">时间</th><th scope=\"col\">气温</th><th scope=\"col\">体感</th></tr></thead>" +
    "<tbody>" + rows + "</tbody></table></div></details>" +
    "</div></div>"
  );
}

function renderWeatherPanel(panel, index) {
  const stats = [
    ["降水概率 / 累计", panel.precipProb + "% · " + fmt1(panel.precip) + " mm"],
    ["最大风 / 阵风", fmt1(panel.windMax) + " / " + fmt1(panel.windGust) + " km/h"],
    ["紫外线指数", fmt1(panel.uv)],
    ["日出 / 日落", panel.sunrise + " / " + panel.sunset],
  ];
  const chart = panel.series ? renderWeatherChart(panel, index) : "";
  const sunriseIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M7.5 18a4.5 4.5 0 0 1 9 0M12 5v3M5.2 8.4l2 2M18.8 8.4l-2 2M2 21h20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  return (
    '<article class="weather-panel reveal" data-day-index="' + (index + 1) + '" data-wmo="' + panel.wmo + '" aria-labelledby="weather-day-' + (index + 1) + '">' +
    '<header class="weather-head">' +
    '<div class="weather-date-block"><p class="weather-date-label"><span class="weather-day-tag">DAY ' + pad2(index + 1) + "</span><span>" + esc(panel.weekday) + "</span></p>" +
    '<h3 class="weather-date-title" id="weather-day-' + (index + 1) + '">' + esc(panel.date) + '</h3><p class="weather-date-sub">' + esc(panel.subtitle) + "</p></div>" +
    '<div class="weather-condition" aria-label="预计天气：' + esc(panel.condition) + '">' + weatherGlyph(panel.wmo) +
    '<span class="weather-condition-copy"><strong>' + esc(panel.condition) + '</strong><small>WMO ' + String(panel.wmo).padStart(2, "0") + "</small></span></div></header>" +
    '<div class="weather-reading">' +
    '<div class="weather-temp-main"><span class="weather-temp-label">白天最高</span><strong class="weather-max">' + fmt1(panel.tempMax) + '°</strong></div>' +
    '<span class="weather-sep" aria-hidden="true">/</span>' +
    '<div class="weather-temp-low"><span class="weather-temp-label">夜间最低</span><strong class="weather-min">' + fmt1(panel.tempMin) + '°</strong></div>' +
    '<div class="weather-feels"><p class="weather-feels-label">FEELS LIKE / 体感</p><p class="weather-feels-value"><strong>' + fmt1(panel.feelsMax) + '°</strong><span aria-hidden="true"> / </span><strong>' + fmt1(panel.feelsMin) + '°</strong></p><p class="weather-feels-note">昼夜体感区间；出门按更冷那端穿。</p></div>' +
    "</div>" +
    chart +
    '<p class="weather-sun"><span class="weather-sun-icon">' + sunriseIcon + "</span><span>" + esc(panel.bestNote) + "</span></p>" +
    '<p class="weather-metrics-label">THE DAY IN NUMBERS / 当日读数</p>' +
    '<dl class="weather-stats">' + stats.map(([k, v]) => "<div><dt>" + esc(k) + "</dt><dd>" + esc(v) + "</dd></div>").join("") + "</dl>" +
    '<p class="weather-summary">' + esc(panel.summary) + "</p>" +
    "</article>"
  );
}

function renderWeather(weather) {
  return (
    '<section class="chapter weather" id="weather" aria-labelledby="weather-title">' +
    '<div class="chapter-inner">' +
    sectionHead("weather", weather) +
    '<div class="weather-grid">' + weather.panels.map(renderWeatherPanel).join("") + "</div>" +
    '<div class="weather-advice">' +
    weather.advice
      .map((a, i) => '<article class="advice-item reveal"><span class="advice-num" aria-hidden="true">' + pad2(i + 1) + "</span><div><h3>" + esc(a.title) + "</h3><p>" + esc(a.text) + "</p></div></article>")
      .join("") +
    "</div>" +
    '<p class="weather-note reveal">' + esc(weather.note) + "</p>" +
    "</div></section>"
  );
}

/* ---------------- budget ---------------- */

function renderBudget(budget) {
  const lowSum = budget.rows.reduce((sum, r) => sum + r.low, 0);
  const highSum = budget.rows.reduce((sum, r) => sum + r.high, 0);
  const pct = budget.total.bufferPct;
  const bufferedLow = Math.round(lowSum * (1 + pct / 100));
  const bufferedHigh = Math.round(highSum * (1 + pct / 100));
  const rows = budget.rows
    .map((r) => (
      "<tr>" +
      '<td class="budget-label"><strong>' + esc(r.label) + "</strong><small>" + esc(r.detail) + "</small></td>" +
      '<td class="budget-amount">' + fmtRange(r.low, r.high) + "</td>" +
      '<td class="budget-status">' + badge(r.status) + "</td></tr>"
    ))
    .join("");
  const bufferAmount = fmtRange(lowSum * pct / 100, highSum * pct / 100, "");
  return (
    '<section class="chapter budget" id="budget" aria-labelledby="budget-title">' +
    '<div class="chapter-inner">' +
    sectionHead("budget", budget) +
    '<div class="budget-layout">' +
    '<div class="budget-table-panel reveal">' +
    '<p class="swipe-hint budget-swipe-hint" aria-hidden="true">左右滑动表格，看计算依据</p>' +
    '<div class="budget-table-wrap" tabindex="0" role="region" aria-label="预算明细表，可横向滚动"><table class="budget-table">' +
    '<thead><tr><th scope="col">项目</th><th scope="col" class="budget-right">单人参考</th><th scope="col">依据</th></tr></thead>' +
    "<tbody>" + rows + "</tbody>" +
    '<tfoot><tr><td class="budget-label"><strong>含 ' + pct + '% 机动后的合计</strong><small>基础区间 ' + fmtCny(lowSum) + "–" + fmtThousands(highSum) + "；四舍五入到元</small></td>" +
    '<td class="budget-amount">' + fmtRange(bufferedLow, bufferedHigh) + "</td><td></td></tr></tfoot>" +
    "</table></div></div>" +
    '<aside class="budget-total-card reveal">' +
    '<p class="card-kicker">TOTAL ESTIMATE · 总计参考</p>' +
    '<p class="budget-total-value">' + fmtRange(bufferedLow, bufferedHigh) + "</p>" +
    '<p class="total-sub">已含 ' + pct + "% 机动，不是支付报价</p>" +
    '<div class="total-rule"></div>' +
    '<p class="total-breakdown"><span>基础估算区间</span><strong>' + fmtRange(lowSum, highSum) + "</strong></p>" +
    '<p class="total-breakdown"><span>' + pct + "% 机动</span><strong>+" + bufferAmount + " 元</strong></p>" +
    '<p class="total-note">' + esc(budget.total.note) + "</p>" +
    "</aside></div>" +
    '<p class="budget-excluded reveal"><strong>未计入：</strong>' + esc(budget.excluded) + "</p>" +
    "</div></section>"
  );
}

/* ---------------- hotels ---------------- */

function hotelBody(item) {
  return (
    '<p class="hotel-role">' + esc(item.role) + '</p><h3 class="hotel-name">' + esc(item.name) + "</h3>" +
    '<p class="hotel-feature-price"><strong>' + fmtCny(item.price) + '</strong><span>' + esc(item.priceNote) + "</span></p>" +
    '<p class="hotel-ratingline"><strong>' + fmt1(item.rating) + '</strong><span>' + esc(item.ratingSource) + " · " + esc(item.opening) + "</span></p>" +
    '<dl class="hotel-feature-list">' +
    "<div><dt>地址</dt><dd>" + esc(item.address) + "</dd></div>" +
    "<div><dt>交通</dt><dd>" + esc(item.distance) + "</dd></div>" +
    "<div><dt>房型</dt><dd>" + esc(item.room) + "</dd></div>" +
    "<div><dt>退改</dt><dd>" + esc(item.cancel) + "</dd></div>" +
    "</dl>" +
    (item.href
      ? '<p class="inline-links hotel-action"><a class="inline-link" href="' + esc(item.href) +
        '" target="_blank" rel="noopener noreferrer">' + esc(item.hrefLabel || "查看实时房态") +
        '<span class="inline-link-arrow" aria-hidden="true">↗</span></a></p>'
      : "")
  );
}

function renderHotels(hotels, resolveAsset) {
  const [featured, ...others] = hotels.items;
  const media = featured.image
    ? '<figure class="hotel-feature-media"><img src="' + resolveAsset(featured.image.src) + '" alt="' + esc(featured.image.alt) + '" loading="lazy"><figcaption>' + esc(featured.image.caption) + "</figcaption>" +
      (featured.extraImage
        ? '<img class="hotel-feature-sub" src="' + resolveAsset(featured.extraImage.src) + '" alt="' + esc(featured.extraImage.alt) + '" loading="lazy"><figcaption>' + esc(featured.extraImage.caption) + "</figcaption>"
        : "") + "</figure>"
    : "";
  const note = featured.note ? '<p class="hotel-note">' + esc(featured.note) + "</p>" : "";
  const feature = (
    '<article class="hotel-feature reveal"' + (media ? "" : ' style="grid-template-columns:1fr"') + ">" +
    media + '<div class="hotel-feature-body">' + hotelBody(featured) + note + "</div></article>"
  );
  const cards = others
    .map((item) => (
      '<article class="hotel-card reveal" data-reveal-group="hotels">' +
        (item.image
          ? '<figure class="hotel-card-media"><img src="' + resolveAsset(item.image.src) + '" alt="' + esc(item.image.alt) + '" loading="lazy"><figcaption>' + esc(item.image.caption) + "</figcaption></figure>"
          : "") +
        hotelBody(item) +
        "</article>"
    ))
    .join("");
  const gallery = hotels.gallery
    ? '<div class="hotel-gallery reveal" data-reveal-group="hotels">' +
      '<header class="hotel-gallery-head"><h3>' + esc(hotels.gallery.title) + "</h3><p>" + esc(hotels.gallery.note) + "</p></header>" +
      '<div class="hotel-gallery-grid">' + hotels.gallery.items.map((g) => (
        '<article class="hotel-gallery-card">' +
        '<h4>' + esc(g.name) + '</h4><p class="hotel-gallery-role">' + esc(g.role) + "</p>" +
        '<div class="hotel-gallery-photos">' + g.images.map((im) => (
          '<figure><img src="' + resolveAsset(im.src) + '" alt="' + esc(im.alt) + '" loading="lazy"><figcaption>' + esc(im.caption) + "</figcaption></figure>"
        )).join("") + "</div></article>"
      )).join("") + "</div></div>"
    : "";
  return (
    '<section class="chapter hotels" id="hotels" aria-labelledby="hotels-title">' +
    '<div class="chapter-inner">' +
    sectionHead("hotels", hotels) +
    feature +
    (others.length ? '<div class="hotel-others">' + cards + "</div>" : "") +
    gallery +
    '<p class="hotel-query-note reveal"><strong>查询口径</strong><span>' + esc(hotels.query) + "</span></p>" +
    '<p class="hotel-disclaimer reveal">' + esc(hotels.note) + "</p>" +
    "</div></section>"
  );
}

/* ---------------- checklist ---------------- */

function renderChecklist(checklist, adaptation) {
  const pace = adaptation?.pace;
  const paceBanner = pace
    ? '<p class="pace-rhythm reveal"><strong>' + esc(pace.label) + "</strong>" + esc(pace.rhythm) + "</p>"
    : "";
  const paceGroup = pace
    ? '<section class="check-group pace-group reveal" data-reveal-group="check" aria-label="' + esc(pace.label) + '">' +
      '<header class="check-group-head"><h3>' + esc(pace.label) + '</h3><span class="check-tag">编辑建议</span></header>' +
      pace.checklistExtra.map(([id, title, detail]) =>
        '<label class="check-item"><input type="checkbox" data-check-id="' + esc(id) + '">' +
        '<span class="check-copy"><strong>' + esc(title) + "</strong><span>" + esc(detail) + "</span></span></label>"
      ).join("") + "</section>"
    : "";
  const groups = checklist.groups
    .map((g) => (
      '<section class="check-group reveal" data-reveal-group="check" aria-label="' + esc(g.label) + '">' +
      '<header class="check-group-head"><h3>' + esc(g.label) + '</h3><span class="check-tag">' + esc(g.tag) + "</span></header>" +
      g.items
        .map((item) => (
          '<label class="check-item"><input type="checkbox" data-check-id="' + esc(item.id) + '">' +
          '<span class="check-copy"><strong>' + esc(item.title) + "</strong><span>" + esc(item.detail) + "</span></span></label>"
        ))
        .join("") +
      "</section>"
    ))
    .join("");
  return (
    '<section class="chapter band-dark checklist" id="checklist" aria-labelledby="checklist-title">' +
    '<div class="chapter-inner">' +
    sectionHead("checklist", checklist) +
    paceBanner +
    '<div class="checklist-grid">' + paceGroup + groups + "</div>" +
    '<div class="check-controls reveal"><div class="check-progress" aria-hidden="true"><i id="check-progress-fill"></i></div>' +
    '<span id="check-count" aria-live="polite">0 项已勾选</span>' +
    '<button id="check-reset" class="check-reset" type="button">重置勾选</button></div>' +
    '<p class="checklist-note">' + esc(checklist.note) + "</p>" +
    "</div></section>"
  );
}

/* ---------------- evidence ledger ---------------- */

function renderEvidence(evidence) {
  const labels = { verified: "已核验", pending: "待确认" };
  const rows = evidence.rows
    .map((r) => (
      '<tr id="ev-' + esc(r.id) + '">' +
      '<td class="ev-id"><a href="#ev-' + esc(r.id) + '">' + esc(r.id) + "</a></td>" +
      '<td class="ev-category">' + esc(r.category) + "</td>" +
      '<td class="ev-claim">' + esc(r.claim) + "</td>" +
      '<td class="ev-value">' + esc(r.value) + "</td>" +
      '<td class="ev-source">' + esc(r.source) + "</td>" +
      '<td class="ev-status">' + badge(r.status, labels) + "</td></tr>"
    ))
    .join("");
  const pending = evidence.pending
    .map((p, i) => (
      '<article class="pending-card"><div class="pending-card-top"><span class="pending-num" aria-hidden="true">' + pad2(i + 1) + "</span><h4>" + esc(p.title) + "</h4></div><p>" + esc(p.text) + "</p></article>"
    ))
    .join("");
  const log = evidence.log
    .map((l) => "<li><time>" + esc(l.time) + "</time><p>" + esc(l.text) + "</p></li>")
    .join("");
  return (
    '<section class="chapter ledger" id="evidence" aria-labelledby="evidence-title">' +
    '<div class="chapter-inner">' +
    '<p class="ledger-topline reveal"><strong>查询快照</strong><span>' + esc(evidence.updatedAt) + "</span></p>" +
    sectionHead("evidence", evidence) +
    '<div class="ledger-panel reveal">' +
    '<p class="swipe-hint ledger-swipe-hint" aria-hidden="true">左右滑动表格，看本次读到的值</p>' +
    '<div class="ledger-wrap" tabindex="0" role="region" aria-label="核验凭证表，可横向滚动"><table class="ledger-table">' +
    '<thead><tr><th scope="col">编号</th><th scope="col">类别</th><th scope="col">结论</th><th scope="col">本次读到的值</th><th scope="col">来源</th><th scope="col">状态</th></tr></thead>' +
    "<tbody>" + rows + "</tbody></table></div></div>" +
    '<div class="ledger-bottom">' +
    '<div class="ledger-pending"><h3>' + esc(evidence.pendingTitle) + '</h3><p class="sub">' + esc(evidence.pendingSub) + "</p>" +
    '<div class="pending-grid">' + pending + "</div></div>" +
    '<div class="ledger-log"><h3>' + esc(evidence.logTitle) + '</h3><p class="sub">' + esc(evidence.logSub) + "</p>" +
    '<ol class="verification-log">' + log + "</ol></div>" +
    "</div>" +
    '<p class="ledger-method-note reveal"><strong>口径说明：</strong>' + esc(evidence.methodNote) + "</p>" +
    "</div></section>"
  );
}

/* ---------------- colophon ---------------- */

function renderColophon(colophon) {
  return (
    '<footer class="colophon" id="colophon">' +
    '<div class="colophon-inner">' +
    '<div class="colophon-grid">' +
    '<div class="colophon-copy reveal">' +
    '<p class="kicker">' + esc(colophon.kicker) + "</p>" +
    "<h2>" + esc(colophon.title) + "</h2>" +
    colophon.paragraphs.map((p) => "<p>" + esc(p) + "</p>").join("") +
    '<p><span class="colophon-seal">' + esc(colophon.seal) + "</span></p>" +
    "</div>" +
    '<aside class="colophon-aside reveal">' +
    colophon.aside.map((a) => '<p><strong>' + esc(a.label) + "</strong>" + esc(a.text) + "</p>").join("") +
    "</aside></div>" +
    '<div class="colophon-meta"><p><span>' + esc(colophon.metaLeft) + "</span></p><p><span>" + esc(colophon.metaRight) + "</span></p></div>" +
    "</div></footer>"
  );
}

/**
 * Turn a validated JSON report into a self-contained HTML file.
 *
 * @param {object} report  report spec (see scripts/report/README.md)
 * @param {object} options {assetDir: string, validate?: boolean}
 * @returns {string} complete HTML document
 */
export function renderReport(report, options = {}) {
  const { assetDir, validate = true } = options;
  if (validate) {
    const result = validateReport(report);
    if (!result.valid) throw new ReportValidationError(result.errors);
  }
  const resolveAsset = makeAssetResolver(assetDir || (report && report.assetRoot));
  const meta = report.meta;
  const adaptation = buildAdaptation(report, options);

  let body = renderNav(report, adaptation);
  body += '<main id="top">';
  body += renderCover(meta, resolveAsset, report);
  const renderers = {
    opening: () => renderOpening(report.opening),
    glance: () => renderGlance(report.glance),
    route: () => renderRoute(report.route, resolveAsset, meta.destination),
    days: () => report.days.map((d, i) => renderDay(d, i, resolveAsset)).join(""),
    sights: () => renderSights(report.sights, resolveAsset),
    food: () => renderFood(report.food),
    gallery: () => renderGallery(report.gallery, resolveAsset),
    weather: () => renderWeather(report.weather),
    budget: () => renderBudget(report.budget),
    hotels: () => renderHotels(report.hotels, resolveAsset),
    checklist: () => renderChecklist(report.checklist, adaptation),
    evidence: () => renderEvidence(report.evidence),
  };
  for (const key of adaptation.chapterOrder) {
    if (renderers[key]) body += renderers[key]();
  }
  body += "</main>";
  body += renderColophon(report.colophon);
  body += '<a class="backtop" id="backtop" href="#top" aria-label="回到顶部">' + ICON.arrowUp + "</a>";
  body += '<dialog class="lightbox" id="lightbox" aria-labelledby="lightbox-title">' +
    '<div class="lightbox-shell"><div class="lightbox-bar"><p class="lightbox-count" id="lightbox-count"></p>' +
    '<button class="lightbox-close" id="lightbox-close" type="button" aria-label="关闭大图预览">关闭 <span aria-hidden="true">×</span></button></div>' +
    '<figure class="lightbox-figure"><img id="lightbox-img" alt=""><figcaption><h2 id="lightbox-title"></h2><p id="lightbox-caption"></p><p class="lightbox-credit" id="lightbox-credit"></p></figcaption></figure>' +
    '<div class="lightbox-nav"><button id="lightbox-prev" type="button" aria-label="上一张图片">← 上一张</button>' +
    '<button id="lightbox-next" type="button" aria-label="下一张图片">下一张 →</button></div></div></dialog>';

  const pageTitle = meta.masthead + " · " + meta.destination + " " + meta.subtitle;
  const reportId = meta.id || "report";
  const htmlAttrs = Object.entries(adaptation.attributes).map(([k, v]) => " " + k + '="' + esc(v) + '"').join("");
  return (
    "<!doctype html>\n" +
    "<html" + htmlAttrs + ">\n<head>\n" + '<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">\n' +
    '<meta name="color-scheme" content="light">\n' +
    '<meta name="theme-color" content="' + esc(adaptation.themeColor) + '">\n' +
    '<meta name="description" content="' + esc(meta.summary) + '">\n' +
    '<meta name="generator" content="dsh-travel-planner report ' + REPORT_VERSION + '">\n' +
    "<title>" + esc(pageTitle) + "</title>\n" +
    "<style>\n" + REPORT_CSS + "\n</style>\n" +
    '<style id="adaptive-tokens" data-theme="' + esc(adaptation.theme) + '">\n' + adaptation.css + "\n</style>\n</head>\n" +
    '<body data-report-id="' + esc(reportId) + '">\n' +
    '<a class="skip-link" href="#opening">跳到正文</a>\n' +
    body + "\n" +
    "<script>\n" + REPORT_JS + "\n</script>\n</body>\n</html>\n"
  );
}

/**
 * Convenience helper for a CLI or host integration: validate, render, then write.
 */
/** Resolve a cached real-coordinate OSM basemap before rendering (async entry). */
export async function prepareBasemap(report, options = {}) {
  const cfg = report.route?.map?.basemap;
  if (!cfg || report.route.map.inlineSvg || report.route.map.src) return { used: false };
  const cacheDir = cfg.cacheDir || options.cacheDir || path.join(path.dirname(report.assetRoot || process.cwd()), ".osm-basemap-cache");
  const res = await ensureBasemap({ ...cfg, cacheDir, refresh: Boolean(options.refreshOsm) });
  report.route.map.inlineSvg = res.svg;
  return { used: true, ...res };
}

export async function writeReportAsync(report, outputPath, options = {}) {
  const basemap = await prepareBasemap(report, options);
  const result = writeReport(report, outputPath, options);
  return { ...result, basemap };
}

export function writeReport(report, outputPath, options = {}) {
  const html = renderReport(report, options);
  const external = validateExternalRefs(html);
  if (!external.ok) {
    throw new Error("离线自包含校验失败（P34）：HTML 含外部资源加载 " + external.external.length + " 处：\n  - " + external.external.slice(0, 5).join("\n  - "));
  }
  const out = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html, "utf8");
  const adaptation = buildAdaptation(report, options);
  return {
    output: out,
    bytes: Buffer.byteLength(html, "utf8"),
    embeddedImages: (html.match(/data:image\//g) || []).length,
    title: report && report.meta ? report.meta.title : "",
    profile: {
      theme: adaptation.theme, themeLabel: adaptation.themeLabel,
      density: adaptation.density, season: adaptation.season,
      tempBand: adaptation.tempBand, tone: adaptation.tone,
      companions: adaptation.companions, pace: adaptation.pace?.id || "standard",
      days: adaptation.days, cities: adaptation.cities,
      galleryCols: adaptation.galleryCols, chapterOrder: adaptation.chapterOrder,
    },
  };
}

export { validateReport, ReportValidationError };
