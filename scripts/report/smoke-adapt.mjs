/**
 * 自适应引擎冒烟测试（无外部网络、无真实生成调用）。
 * 用法：node scripts/report/smoke-adapt.mjs [fixtureReport.json] [fixtureAssetsDir]
 * 默认读取随包 examples/hangzhou.json；换成任意一份 report.json 也能跑。
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { renderReport, writeReport } from "./render.mjs";
import { validateReport, validateExternalRefs, REPORT_VERSION } from "./validate.mjs";
import { buildAdaptation } from "./adapt.mjs";
import { ensureBasemap, clearBasemapCache, buildOverpassQuery } from "./osm-basemap.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const defaults = path.resolve(here, "../../examples");
const fixture = process.argv[2] || path.join(defaults, "hangzhou.json");
const assetDir = path.resolve(process.argv[3] || path.join(defaults, "assets"));
const report = JSON.parse(fs.readFileSync(fixture, "utf8"));

const assert = (cond, msg) => {
  if (!cond) throw new Error("FAIL: " + msg);
  console.log("  ok  " + msg);
};

console.log("REPORT_VERSION = " + REPORT_VERSION);
console.log("fixture = " + fixture);
const base = validateReport(report);
assert(base.valid, "样本 report.json 通过 v1.1 校验" + (base.valid ? "" : " -> " + base.errors.join("; ")));

// 1) 自动推断
const auto = buildAdaptation(report);
console.log("  auto profile:", auto.theme, auto.density, auto.season, auto.tone, auto.chapterOrder.join(" > "));
assert(auto.theme && auto.density && auto.chapterOrder.length >= 8, "自动推断出主题/密度/章节顺序");

// 2) 显式 profile 覆盖 + 自包含矢量地图（inlineSvg）
const tuned = structuredClone(report);
const svgFile = path.join(assetDir, "map-two-cities-vector.svg");
if (fs.existsSync(svgFile)) {
  delete tuned.route.map.src;
  tuned.route.map.inlineSvg = fs.readFileSync(svgFile, "utf8");
}
const html = renderReport(tuned, {
  assetDir,
  theme: "urban-ink",
  density: "compact",
  galleryCols: 4,
  chapterOrder: ["opening", "days", "route", "gallery", "weather", "sights", "food", "budget", "hotels", "checklist", "evidence", "colophon"],
});
assert(html.includes('data-theme="urban-ink"'), "显式主题生效");
assert(html.includes('data-density="compact"'), "显式密度生效");
assert(html.includes("--gallery-cols: 4"), "显式图册列数生效");
assert(html.indexOf('id="days"') < html.indexOf('id="route"'), "显式章节顺序生效（days 在 route 前）");
assert(html.includes("data-watermark=\"" + tuned.meta.destination + "\""), "水印由目的地派生，非写死「西湖」");
assert(!html.includes('data-watermark="西湖"'), "无硬编码西湖水印");
if (tuned.route.map.inlineSvg) {
  assert(html.includes('src="data:image/svg+xml;charset=utf-8,'), "inlineSvg 内联矢量底图生效");
}
const ext = validateExternalRefs(html);
assert(ext.ok, "离线自包含校验通过（0 外部资源）" + (ext.ok ? "" : " -> " + ext.external.join("; ")));
assert((html.match(/data:image\//g) || []).length >= 10, "图片全部内嵌为 data URI");

// 3) 外部资源硬拦截
const gate = validateExternalRefs('<!doctype html><html><head><link rel="stylesheet" href="https://cdn.example.com/a.css"></head><body><img src="https://cdn.example.com/b.png"></body></html>');
assert(!gate.ok && gate.external.length === 2, "P34 外部 CDN 拦截生效");

// 4) writeReport 端到端
const tmp = path.join(os.tmpdir(), "dsh-travel-planner-smoke-" + Date.now() + ".html");
const res = writeReport(report, tmp, { assetDir });
assert(fs.existsSync(tmp) && res.bytes > 100000, "writeReport 端到端落盘成功（" + Math.round(res.bytes / 1024 / 1024 * 10) / 10 + " MB）");
assert(res.profile.theme === auto.theme, "writeReport 返回 profile");
fs.unlinkSync(tmp);

// 5) 同行人标签（亲子 / 银发 / 徒步）：节奏 + 清单章节联动
for (const [tag, label] of [["family", "亲子"], ["senior", "银发"], ["hiking", "徒步"]]) {
  const r = structuredClone(report);
  r.meta.companions = [label];
  const a = buildAdaptation(r);
  assert(a.companions.includes(tag), "识别同行人标签 " + label);
  assert(a.pace && a.pace.id === tag, "节奏切换为 " + tag + "（" + a.pace.label + "）");
  assert(a.chapterOrder.indexOf("checklist") < a.chapterOrder.indexOf("colophon"), "清单章节保留且前置（" + label + "）");
  const h = renderReport(r, { assetDir, validate: false });
  assert(h.includes('data-pace="' + tag + '"'), "HTML 标记 data-pace=" + tag);
  assert(h.includes(a.pace.rhythm), "HTML 注入「" + label + "」节奏提示");
  assert(validateExternalRefs(h).ok, "「" + label + "」版离线自包含");
}

// 6) Overpass 矢量底图缓存（用本地 fixture 验证命中，不依赖外网）
const bounds = [25.0, 102.7, 25.05, 102.75];
const q = buildOverpassQuery(bounds);
assert(q.includes("[out:json]") && q.includes("way"), "Overpass QL 查询构造正常");
const stub = {
  elements: [
    { type: "way", id: 1, tags: { natural: "water", name: "滇池" }, geometry: [{ lat: 25.0, lon: 102.7 }, { lat: 25.05, lon: 102.72 }] },
    { type: "way", id: 2, tags: { highway: "primary", name: "环湖路" }, geometry: [{ lat: 25.01, lon: 102.7 }, { lat: 25.04, lon: 102.73 }] },
    { type: "node", id: 3, lat: 25.02, lon: 102.71, tags: { name: "海埂公园", leisure: "park" } },
  ],
};
const cacheDir = path.join(os.tmpdir(), "dsh-travel-planner-basemap-smoke-" + Date.now());
const cfg = { bounds, zones: [{ id: "main", bounds, width: 1200, height: 800 }] };
const first = await ensureBasemap({ ...cfg, cacheDir, stubData: stub });
const second = await ensureBasemap({ ...cfg, cacheDir, stubData: stub });
assert(first.svg.includes("<svg") && first.svg.includes("滇池"), "Overpass 派生 SVG 含地名与真实几何");
assert(second.fromCache === true, "二次调用命中本地缓存（零网络下载）");
assert(fs.existsSync(first.cachePath), "缓存文件已落盘");
assert(clearBasemapCache(cacheDir) === 2, "clearBasemapCache 清理缓存");
console.log("ALL PASS");
