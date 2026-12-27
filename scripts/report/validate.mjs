export const REPORT_VERSION = "1.1";
export const STATUSES = ["verified", "estimate", "pending", "suggested"];
export const STATUS_LABELS = {
  verified: "已核验",
  estimate: "规划估算",
  pending: "待现场确认",
  suggested: "编辑建议",
};

export class ReportValidationError extends Error {
  constructor(errors) {
    super(
      "行程报告规格校验失败（" +
        errors.length +
        " 项）：\n" +
        errors
          .slice(0, 12)
          .map((e) => "  - " + e)
          .join("\n") +
        (errors.length > 12 ? "\n  … 另有 " + (errors.length - 12) + " 项" : ""),
    );
    this.name = "ReportValidationError";
    this.errors = errors;
  }
}

/**
 * Validate a travel report spec before rendering. Returns { valid, errors }.
 * The check is intentionally about structure and cross-references, not whether
 * the underlying facts are true. Truthfulness is represented by status/evidence.
 */
export function validateReport(report) {
  const errors = [];
  const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const at = (p, k) => (p ? p + "." + k : k);
  function object(v, p) {
    if (!isObj(v)) {
      errors.push(p + " 应为对象");
      return {};
    }
    return v;
  }
  function text(o, k, p, opts = {}) {
    const v = o[k];
    const q = at(p, k);
    if (typeof v !== "string" || (!opts.empty && !v.trim())) {
      errors.push(q + " 应为非空字符串");
      return "";
    }
    return v;
  }
  function optionalText(o, k, p) {
    if (o[k] === undefined || o[k] === null) return "";
    if (typeof o[k] !== "string") {
      errors.push(at(p, k) + " 应为字符串");
      return "";
    }
    return o[k];
  }
  function number(o, k, p, opts = {}) {
    const v = o[k];
    if (typeof v !== "number" || !Number.isFinite(v)) {
      errors.push(at(p, k) + " 应为有限数字");
      return 0;
    }
    if (opts.min !== undefined && v < opts.min) errors.push(at(p, k) + " 不能小于 " + opts.min);
    if (opts.max !== undefined && v > opts.max) errors.push(at(p, k) + " 不能大于 " + opts.max);
    return v;
  }
  function array(o, k, p, min = 0) {
    const v = o[k];
    if (!Array.isArray(v)) {
      errors.push(at(p, k) + " 应为数组");
      return [];
    }
    if (v.length < min) errors.push(at(p, k) + " 至少需要 " + min + " 项");
    return v;
  }
  function status(o, p, allowed = STATUSES) {
    if (!allowed.includes(o.status)) {
      errors.push(p + ".status 应为 " + allowed.join(" / ") + " 之一");
    }
  }
  function image(o, k, p, opts = {}) {
    const src = text(o, k, p);
    if (opts.assetOnly && src && !/^(?:asset:|data:image\/)/i.test(src)) {
      errors.push(at(p, k) + " 必须使用 asset:相对路径或 data:image/ 内嵌数据（报告应自包含）");
    }
    return src;
  }
  function actionLinks(o, k, p) {
    if (o[k] === undefined) return;
    for (const [i, lv] of array(o, k, p, 0).entries()) {
      const lp = p + "." + k + "[" + i + "]";
      const link = object(lv, lp);
      text(link, "label", lp);
      const href = text(link, "href", lp);
      if (href && !/^https?:\/\/\S+$/i.test(href)) {
        errors.push(lp + ".href 只接受 http(s) 链接");
      }
    }
  }
  const attach = report && typeof report === "object" && !Array.isArray(report) ? report : {};
  if (!isObj(report)) {
    errors.push("report 根节点应为对象");
    return { valid: false, errors };
  }
  object(report, "report");
  if (report.version !== undefined && !["1.0", REPORT_VERSION].includes(report.version)) {
    errors.push("version 目前只支持 \"1.0\" / \"" + REPORT_VERSION + "\"");
  }
  if (report.theme !== undefined && report.theme !== "lake-dusk") {
    errors.push("theme 目前只支持 \"lake-dusk\"（自适应主题由 meta.profile 指定）");
  }
  text(report, "assetRoot", "report");
  if (report.meta && report.meta.id !== undefined && !/^[a-z0-9][a-z0-9-]*$/.test(String(report.meta.id))) {
    errors.push("meta.id 只能包含小写字母、数字和连字符");
  }

  /* ---------- meta ---------- */
  const meta = object(report.meta, "meta");
  if (meta.profile !== undefined) {
    const pf = object(meta.profile, "meta.profile");
    const themes = ["tropical-botanical", "alpine-frost", "urban-ink", "heritage-jade", "sunlit-ochre"];
    if (pf.theme !== undefined && !themes.includes(pf.theme)) errors.push("meta.profile.theme 应为 " + themes.join(" / "));
    if (pf.density !== undefined && !["compact", "balanced", "airy"].includes(pf.density)) {
      errors.push("meta.profile.density 应为 compact / balanced / airy");
    }
    if (pf.galleryCols !== undefined && ![2, 3, 4].includes(pf.galleryCols)) {
      errors.push("meta.profile.galleryCols 应为 2 / 3 / 4");
    }
    if (pf.chapterOrder !== undefined) array(pf, "chapterOrder", "meta.profile", 0);
  }
  for (const k of ["masthead", "publication", "eyebrow", "title", "destination", "subtitle", "edition", "summary", "updatedAt"]) {
    text(meta, k, "meta");
  }
  if (meta.cover !== undefined) {
    const c = object(meta.cover, "meta.cover");
    image(c, "src", "meta.cover", { assetOnly: true });
    text(c, "alt", "meta.cover");
    text(c, "caption", "meta.cover");
    text(c, "credit", "meta.cover");
  } else {
    errors.push("meta.cover 缺失");
  }

  /* ---------- opening ---------- */
  const op = object(report.opening, "opening");
  for (const k of ["kicker", "title", "lead", "signature", "snapshotNote"]) text(op, k, "opening");
  optionalText(op, "kickerCn", "opening");
  for (const [i, p] of array(op, "paragraphs", "opening", 1).entries()) {
    if (typeof p !== "string" || !p.trim()) errors.push("opening.paragraphs[" + i + "] 应为非空字符串");
  }
  for (const [i, v] of array(op, "principles", "opening", 1).entries()) {
    const x = object(v, "opening.principles[" + i + "]");
    text(x, "title", "opening.principles[" + i + "]");
    text(x, "text", "opening.principles[" + i + "]");
  }
  for (const [i, v] of array(op, "assumptions", "opening", 1).entries()) {
    if (typeof v !== "string" || !v.trim()) errors.push("opening.assumptions[" + i + "] 应为非空字符串");
  }

  /* ---------- glance ---------- */
  const glance = object(report.glance, "glance");
  for (const k of ["kicker", "title", "intro"]) text(glance, k, "glance");
  for (const [i, v] of array(glance, "items", "glance", 3).entries()) {
    const p = "glance.items[" + i + "]";
    const x = object(v, p);
    for (const k of ["tag", "value", "title", "note"]) text(x, k, p);
    status(x, p);
  }

  /* ---------- route ---------- */
  const route = object(report.route, "route");
  for (const k of ["kicker", "title", "intro", "note"]) text(route, k, "route");
  if (route.map !== undefined) {
    const m = object(route.map, "route.map");
    if (m.inlineSvg !== undefined) {
      if (typeof m.inlineSvg !== "string" || !/^\s*<svg\b/i.test(m.inlineSvg)) {
        errors.push("route.map.inlineSvg 应为自包含 <svg> 字符串");
      }
    } else {
      image(m, "src", "route.map", { assetOnly: true });
    }
    text(m, "alt", "route.map");
    text(m, "credit", "route.map");
    optionalText(m, "title", "route.map");
    optionalText(m, "subtitle", "route.map");
    optionalText(m, "coordinates", "route.map");
    number(m, "width", "route.map", { min: 100 });
    number(m, "height", "route.map", { min: 100 });
    number(m, "legendSwatch", "route.map", { min: 0, max: 100 });
    for (const [i, v] of array(m, "paths", "route.map", 0).entries()) {
      const x = object(v, "route.map.paths[" + i + "]");
      text(x, "d", "route.map.paths[" + i + "]");
      if (!["walk", "boat", "transit", "rail"].includes(x.kind)) {
        errors.push("route.map.paths[" + i + "].kind 应为 walk / boat / transit / rail");
      }
    }
    for (const [i, v] of array(m, "stops", "route.map", 0).entries()) {
      const p = "route.map.stops[" + i + "]";
      const x = object(v, p);
      text(x, "n", p);
      text(x, "label", p);
      number(x, "x", p, { min: 0 });
      number(x, "y", p, { min: 0 });
      number(x, "dx", p);
      number(x, "dy", p);
      if (!["start", "middle", "end"].includes(x.anchor)) errors.push(p + ".anchor 应为 start / middle / end");
    }
    for (const [i, v] of array(m, "minorStops", "route.map", 0).entries()) {
      const p = "route.map.minorStops[" + i + "]";
      const x = object(v, p);
      text(x, "label", p);
      number(x, "x", p, { min: 0 });
      number(x, "y", p, { min: 0 });
      number(x, "dx", p);
      number(x, "dy", p);
      if (!["start", "middle", "end"].includes(x.anchor)) errors.push(p + ".anchor 应为 start / middle / end");
    }
    for (const [i, v] of array(m, "labels", "route.map", 0).entries()) {
      const p = "route.map.labels[" + i + "]";
      const x = object(v, p);
      text(x, "text", p);
      number(x, "x", p, { min: 0 });
      number(x, "y", p, { min: 0 });
      if (!["start", "middle", "end"].includes(x.anchor)) errors.push(p + ".anchor 应为 start / middle / end");
    }
    for (const [i, v] of array(m, "legend", "route.map", 0).entries()) {
      const p = "route.map.legend[" + i + "]";
      const x = object(v, p);
      text(x, "label", p);
      if (!["walk", "boat", "transit", "rail"].includes(x.kind)) errors.push(p + ".kind 不受支持");
    }
  } else {
    errors.push("route.map 缺失");
  }
  for (const [i, v] of array(route, "legs", "route", 1).entries()) {
    const p = "route.legs[" + i + "]";
    const x = object(v, p);
    for (const k of ["title", "route", "duration", "distance", "basis", "note"]) text(x, k, p);
    status(x, p);
  }

  /* ---------- evidence ids (needed early for references) ---------- */
  const ev = object(report.evidence, "evidence");
  const evIds = new Set();
  for (const [i, v] of array(ev, "rows", "evidence", 1).entries()) {
    const p = "evidence.rows[" + i + "]";
    const x = object(v, p);
    for (const k of ["id", "category", "claim", "value", "source"]) text(x, k, p);
    if (x.id) {
      if (evIds.has(x.id)) errors.push(p + ".id 重复：" + x.id);
      evIds.add(x.id);
    }
    if (!["verified", "pending"].includes(x.status)) {
      errors.push(p + ".status 应为 verified / pending");
    }
  }

  /* ---------- days ---------- */
  for (const [i, v] of array(report, "days", "report", 2).entries()) {
    const p = "days[" + i + "]";
    const d = object(v, p);
    for (const k of ["n", "date", "weekday", "title", "dek"]) text(d, k, p);
    for (const [j, mv] of array(d, "meta", p, 1).entries()) {
      const x = object(mv, p + ".meta[" + j + "]");
      text(x, "label", p + ".meta[" + j + "]");
      text(x, "value", p + ".meta[" + j + "]");
    }
    if (d.image !== undefined) {
      const x = object(d.image, p + ".image");
      image(x, "src", p + ".image", { assetOnly: true });
      text(x, "alt", p + ".image");
      text(x, "caption", p + ".image");
      text(x, "credit", p + ".image");
    }
    for (const [j, bv] of array(d, "blocks", p, 1).entries()) {
      const q = p + ".blocks[" + j + "]";
      const b = object(bv, q);
      text(b, "time", q);
      text(b, "kind", q);
      text(b, "title", q);
      text(b, "text", q);
      optionalText(b, "place", q);
      status(b, q);
      for (const [k, fv] of array(b, "facts", q, 0).entries()) {
        const x = object(fv, q + ".facts[" + k + "]");
        text(x, "label", q + ".facts[" + k + "]");
        text(x, "value", q + ".facts[" + k + "]");
      }
      for (const [k, ref] of array(b, "evidence", q, 0).entries()) {
        if (typeof ref !== "string" || !evIds.has(ref)) {
          errors.push(q + ".evidence[" + k + "] 引用了不存在的证据编号：" + String(ref));
        }
      }
      actionLinks(b, "links", q);
    }
    if (d.note !== undefined) {
      const n = object(d.note, p + ".note");
      text(n, "label", p + ".note");
      text(n, "title", p + ".note");
      text(n, "text", p + ".note");
    }
  }

  /* ---------- gallery ---------- */
  const gal = object(report.gallery, "gallery");
  for (const k of ["kicker", "title", "intro", "footnote"]) text(gal, k, "gallery");
  const checkGalleryItem = (x, p) => {
    const o = object(x, p);
    image(o, "src", p, { assetOnly: true });
    for (const k of ["alt", "title", "caption", "credit"]) text(o, k, p);
  };
  if (gal.groups !== undefined) {
    for (const [gi, gv] of array(gal, "groups", "gallery", 1).entries()) {
      const gp = "gallery.groups[" + gi + "]";
      const g = object(gv, gp);
      for (const k of ["label", "title", "note"]) text(g, k, gp);
      for (const [i, v] of array(g, "items", gp, 1).entries()) checkGalleryItem(v, gp + ".items[" + i + "]");
    }
  } else {
    for (const [i, v] of array(gal, "items", "gallery", 1).entries()) checkGalleryItem(v, "gallery.items[" + i + "]");
  }

  /* ---------- sights (optional: 景点深读) ---------- */
  if (report.sights !== undefined) {
    const sg = object(report.sights, "sights");
    for (const k of ["kicker", "title", "intro", "note"]) text(sg, k, "sights");
    for (const [i, v] of array(sg, "items", "sights", 1).entries()) {
      const p = "sights.items[" + i + "]";
      const x = object(v, p);
      for (const k of ["id", "name", "tag", "lead", "what", "why"]) text(x, k, p);
      if (typeof x.id === "string" && !/^[a-z0-9][a-z0-9-]*$/.test(x.id)) {
        errors.push(p + ".id 只能包含小写字母、数字和连字符");
      }
      status(x, p, ["verified", "pending"]);
      if (x.image !== undefined) {
        const im = object(x.image, p + ".image");
        image(im, "src", p + ".image", { assetOnly: true });
        for (const k of ["alt", "caption", "credit"]) text(im, k, p + ".image");
      }
      for (const [j, fv] of array(x, "facts", p, 1).entries()) {
        const f = object(fv, p + ".facts[" + j + "]");
        text(f, "label", p + ".facts[" + j + "]");
        text(f, "value", p + ".facts[" + j + "]");
      }
      for (const [j, hv] of array(x, "highlights", p, 1).entries()) {
        const h = object(hv, p + ".highlights[" + j + "]");
        text(h, "title", p + ".highlights[" + j + "]");
        text(h, "text", p + ".highlights[" + j + "]");
      }
      const visit = object(x.visit, p + ".visit");
      for (const k of ["timing", "flow", "tip"]) text(visit, k, p + ".visit");
      for (const [j, ref] of array(x, "evidence", p, 1).entries()) {
        if (typeof ref !== "string" || !evIds.has(ref)) {
          errors.push(p + ".evidence[" + j + "] 引用了不存在的证据编号：" + String(ref));
        }
      }
    }
  }

  /* ---------- food (optional: 详细吃食卡) ---------- */
  if (report.food !== undefined) {
    const fd = object(report.food, "food");
    for (const k of ["kicker", "title", "intro", "note"]) text(fd, k, "food");
    for (const [i, v] of array(fd, "spots", "food", 1).entries()) {
      const p = "food.spots[" + i + "]";
      const x = object(v, p);
      for (const k of ["id", "name", "role", "tag", "address", "hours", "priceNote", "ratingSource", "lead", "why", "order", "tip"]) {
        text(x, k, p);
      }
      if (typeof x.id === "string" && !/^[a-z0-9][a-z0-9-]*$/.test(x.id)) {
        errors.push(p + ".id 只能包含小写字母、数字和连字符");
      }
      number(x, "rating", p, { min: 0, max: 5 });
      status(x, p, ["verified", "pending"]);
      for (const [j, dv] of array(x, "dishes", p, 1).entries()) {
        const d = object(dv, p + ".dishes[" + j + "]");
        for (const k of ["name", "kind", "text"]) text(d, k, p + ".dishes[" + j + "]");
      }
      for (const [j, ref] of array(x, "evidence", p, 1).entries()) {
        if (typeof ref !== "string" || !evIds.has(ref)) {
          errors.push(p + ".evidence[" + j + "] 引用了不存在的证据编号：" + String(ref));
        }
      }
    }
  }

  /* ---------- weather ---------- */
  const wt = object(report.weather, "weather");
  for (const k of ["kicker", "title", "intro", "updatedAt", "source", "note"]) text(wt, k, "weather");
  for (const [i, v] of array(wt, "panels", "weather", 1).entries()) {
    const p = "weather.panels[" + i + "]";
    const x = object(v, p);
    for (const k of ["weekday", "date", "condition", "subtitle", "summary", "bestWindow", "bestNote"]) text(x, k, p);
    number(x, "wmo", p, { min: 0 });
    for (const k of ["tempMax", "tempMin", "feelsMax", "feelsMin", "precipProb", "precip", "windMax", "windGust", "uv"]) {
      number(x, k, p);
    }
    for (const k of ["sunrise", "sunset"]) text(x, k, p);
    if (x.series !== undefined) {
      const s = object(x.series, p + ".series");
      for (const k of ["temp", "feels"]) {
        const a = array(s, k, p + ".series", 2);
        if (a.some((n) => typeof n !== "number" || !Number.isFinite(n))) {
          errors.push(p + ".series." + k + " 应全为数字");
        }
        if (a.length < 2) errors.push(p + ".series." + k + " 至少需要 2 个点");
      }
      text(s, "note", p + ".series");
    } else {
      errors.push(p + ".series 缺失");
    }
  }
  for (const [i, v] of array(wt, "advice", "weather", 1).entries()) {
    const p = "weather.advice[" + i + "]";
    const x = object(v, p);
    text(x, "title", p);
    text(x, "text", p);
  }

  /* ---------- budget ---------- */
  const bud = object(report.budget, "budget");
  for (const k of ["kicker", "title", "intro", "excluded"]) text(bud, k, "budget");
  for (const [i, v] of array(bud, "rows", "budget", 1).entries()) {
    const p = "budget.rows[" + i + "]";
    const x = object(v, p);
    text(x, "label", p);
    text(x, "detail", p);
    const lo = number(x, "low", p, { min: 0 });
    const hi = number(x, "high", p, { min: 0 });
    if (hi < lo) errors.push(p + ".high 不能小于 low");
    status(x, p, ["verified", "estimate"]);
  }
  const tot = object(bud.total, "budget.total");
  number(tot, "bufferPct", "budget.total", { min: 0, max: 100 });
  text(tot, "note", "budget.total");

  /* ---------- hotels ---------- */
  const ht = object(report.hotels, "hotels");
  for (const k of ["kicker", "title", "intro", "query", "note"]) text(ht, k, "hotels");
  for (const [i, v] of array(ht, "items", "hotels", 1).entries()) {
    const p = "hotels.items[" + i + "]";
    const x = object(v, p);
    for (const k of ["name", "role", "priceNote", "ratingSource", "opening", "address", "distance", "room", "cancel"]) {
      text(x, k, p);
    }
    number(x, "price", p, { min: 0 });
    number(x, "rating", p, { min: 0 });
    if (x.image !== undefined) {
      const img = object(x.image, p + ".image");
      image(img, "src", p + ".image", { assetOnly: true });
      text(img, "alt", p + ".image");
      text(img, "caption", p + ".image");
    }
    if (x.href !== undefined) {
      const href = text(x, "href", p);
      if (href && !/^https?:\/\/\S+$/i.test(href)) errors.push(p + ".href 只接受 http(s) 链接");
    }
    optionalText(x, "hrefLabel", p);
  }

  /* ---------- checklist ---------- */
  const ck = object(report.checklist, "checklist");
  for (const k of ["kicker", "title", "intro", "note"]) text(ck, k, "checklist");
  const checkIds = new Set();
  for (const [i, v] of array(ck, "groups", "checklist", 1).entries()) {
    const p = "checklist.groups[" + i + "]";
    const g = object(v, p);
    text(g, "label", p);
    text(g, "tag", p);
    for (const [j, iv] of array(g, "items", p, 1).entries()) {
      const q = p + ".items[" + j + "]";
      const x = object(iv, q);
      text(x, "title", q);
      text(x, "detail", q);
      const id = text(x, "id", q);
      if (id) {
        if (checkIds.has(id)) errors.push(q + ".id 重复：" + id);
        checkIds.add(id);
      }
    }
  }

  /* ---------- evidence remaining ---------- */
  for (const k of ["kicker", "title", "intro", "updatedAt", "pendingTitle", "pendingSub", "logTitle", "logSub", "methodNote"]) {
    text(ev, k, "evidence");
  }
  for (const [i, v] of array(ev, "rows", "evidence", 1).entries()) {
    const p = "evidence.rows[" + i + "]";
    const x = object(v, p);
    status(x, p, ["verified", "pending"]);
  }
  for (const [i, v] of array(ev, "pending", "evidence", 0).entries()) {
    const p = "evidence.pending[" + i + "]";
    const x = object(v, p);
    text(x, "title", p);
    text(x, "text", p);
  }
  for (const [i, v] of array(ev, "log", "evidence", 0).entries()) {
    const p = "evidence.log[" + i + "]";
    const x = object(v, p);
    text(x, "time", p);
    text(x, "text", p);
  }

  /* ---------- colophon ---------- */
  const co = object(report.colophon, "colophon");
  for (const k of ["kicker", "title", "seal", "metaLeft", "metaRight"]) text(co, k, "colophon");
  for (const [i, p] of array(co, "paragraphs", "colophon", 1).entries()) {
    if (typeof p !== "string" || !p.trim()) errors.push("colophon.paragraphs[" + i + "] 应为非空字符串");
  }
  for (const [i, v] of array(co, "aside", "colophon", 0).entries()) {
    const p = "colophon.aside[" + i + "]";
    const x = object(v, p);
    text(x, "label", p);
    text(x, "text", p);
  }

  // `attach` keeps older JS engines from tree-shaking oddities and documents intent.
  void attach;
  return { valid: errors.length === 0, errors };
}

/**
 * P34: offline self-containment gate. Checks a rendered HTML string for any
 * external resource load (link/script/img/@import). http(s) hyperlinks in
 * <a href> are allowed — they are citations, not resource loads.
 */
export function validateExternalRefs(html) {
  const external = [];
  if (typeof html !== "string") return { ok: false, external: ["HTML 不是字符串"] };
  const patterns = [
    /<link\b[^>]*\bhref\s*=\s*["']\s*https?:\/\//gi,
    /<script\b[^>]*\bsrc\s*=\s*["']\s*https?:\/\//gi,
    /<img\b[^>]*\bsrc\s*=\s*["']\s*https?:\/\//gi,
    /@import\s+(?:url\()?\s*["']?\s*https?:\/\//gi,
    /<iframe\b[^>]*\bsrc\s*=\s*["']\s*https?:\/\//gi,
  ];
  for (const re of patterns) {
    for (const m of html.matchAll(re)) external.push(m[0].slice(0, 160));
  }
  return { ok: external.length === 0, external };
}
