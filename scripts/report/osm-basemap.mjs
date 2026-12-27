/**
 * Reusable OSM Overpass basemap cache for real-coordinate vector route maps.
 * Fetches base geographic geometry once per bounding box, caches raw Overpass
 * JSON + derived SVG under cacheDir, and reuses it on later renders.
 *
 * No API key needed; Overpass data is ODbL (OpenStreetMap contributors).
 * Override endpoint with OSM_OVERPASS_URL; force refresh with --refresh-osm.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const BASEMAP_CACHE_VERSION = 1;
export const DEFAULT_TTL_DAYS = 365;
const ENDPOINTS = [
  process.env.OSM_OVERPASS_URL,
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.nchc.org.tw/api/interpreter",
].filter(Boolean);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const keyOf = (bounds, zones) => crypto.createHash("sha1")
  .update(BASEMAP_CACHE_VERSION + "|" + JSON.stringify([bounds, zones])).digest("hex").slice(0, 16);

export function cachePaths(cacheDir, bounds, zones) {
  const dir = path.resolve(cacheDir || path.join(process.cwd(), ".osm-basemap-cache"));
  const key = keyOf(bounds, zones);
  return { dir, key, json: path.join(dir, `osm-${key}.json`), svg: path.join(dir, `basemap-${key}.svg`) };
}

function loadJson(p) {
  try {
    const obj = JSON.parse(fs.readFileSync(p, "utf8"));
    return obj && obj.version === BASEMAP_CACHE_VERSION && Array.isArray(obj.elements) ? obj : null;
  } catch { return null; }
}

function saveJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data), "utf8");
}

/** Build an Overpass QL query for roads, water, parks and named landmarks in bbox. */
export function buildOverpassQuery(bounds) {
  const [s, w, n, e] = bounds.map((v) => Number(v));
  const bbox = `${s},${w},${n},${e}`;
  return `[out:json][timeout:90];\n(\n` +
    `  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian|service|footway|path|cycleway)$"](${bbox});\n` +
    `  way["natural"="water"](${bbox});\n` +
    `  way["waterway"~"^(river|stream|canal)$"](${bbox});\n` +
    `  way["leisure"~"^(park|garden|nature_reserve)$"](${bbox});\n` +
    `  way["landuse"~"^(forest|grass|recreation_ground|village_green)$"](${bbox});\n` +
    `  node["place"~"^(city|town|village|suburb)$"](${bbox});\n` +
    `  node["tourism"~"^(attraction|museum|viewpoint)$"]["name"](${bbox});\n` +
    `);\nout geom qt;`;
}

async function fetchOverpass(bounds, signal) {
  const query = buildOverpassQuery(bounds);
  let lastErr;
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", "User-Agent": "dsh-travel-planner/1.2 (ODbL basemap cache)" },
        body: "data=" + encodeURIComponent(query),
        signal,
      });
      if (!res.ok) throw new Error("HTTP " + res.status + " from " + url);
      const data = await res.json();
      if (!data || !Array.isArray(data.elements)) throw new Error("invalid Overpass response from " + url);
      return data;
    } catch (err) { lastErr = err; }
  }
  throw new Error("Overpass 请求全部失败：" + (lastErr?.message || "unknown"));
}

/** Equirectangular projection with cos(latitude) aspect correction. */
function makeProjector(bounds, width, height, pad = 0) {
  const [south, west, north, east] = bounds;
  const midLat = (south + north) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const spanX = (east - west) * kx;
  const spanY = north - south;
  const availW = width - pad * 2;
  const availH = height - pad * 2;
  const scale = Math.min(availW / spanX, availH / spanY);
  const offX = (width - spanX * scale) / 2;
  const offY = (height - spanY * scale) / 2;
  return {
    scale,
    project: (lon, lat) => [offX + (lon - west) * kx * scale, offY + (north - lat) * scale],
  };
}

const ROAD_WIDTH = {
  motorway: 3.2, trunk: 2.8, primary: 2.4, secondary: 1.8, tertiary: 1.4,
  residential: 1.0, unclassified: 0.9, living_street: 0.8, pedestrian: 0.8,
  service: 0.6, footway: 0.45, path: 0.45, cycleway: 0.5,
};

function elementBounds(el) {
  const pts = el.geometry || (el.nodes ? el.nodes.map((n) => ({ lon: n.lon, lat: n.lat })) : []);
  if (!pts.length) return null;
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const p of pts) {
    if (!Number.isFinite(p.lon) || !Number.isFinite(p.lat)) continue;
    minLon = Math.min(minLon, p.lon); maxLon = Math.max(maxLon, p.lon);
    minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
  }
  return Number.isFinite(minLon) ? [minLat, minLon, maxLat, maxLon] : null;
}

function overlaps(a, b) {
  if (!a || !b) return false;
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
}

/** Render cached Overpass elements into one or more panel SVGs (base geography only). */
export function basemapSvgFromOverpass(cache, opts = {}) {
  const {
    width = 2000, height = 1200, pad = 24,
    zones = [{ id: "main", title: "", bounds: cache.bounds, width, height }],
    palette = {},
  } = opts;
  const p = {
    land: "#101c1b", water: "#1a3a3c", river: "#27565a", park: "#1c3327",
    roadMajor: "#3a524d", roadMinor: "#263b37", roadFoot: "#2f4540",
    label: "#b7c8c0", ...palette,
  };
  const els = cache.elements || [];
  const polygons = [], lines = [], labels = [];
  for (const el of els) {
    const t = el.tags || {};
    const eb = elementBounds(el);
    if (!eb) continue;
    const geom = el.geometry || (el.nodes || []).map((n) => ({ lon: n.lon, lat: n.lat }));
    if (t.natural === "water" || t.landuse === "forest" || t.leisure === "park" || t.leisure === "garden" || t.leisure === "nature_reserve" || t.landuse === "grass" || t.landuse === "recreation_ground") {
      const isWater = t.natural === "water";
      const isPark = !isWater;
      if (isWater || isPark) polygons.push({ eb, geom, cls: isWater ? "water" : "park" });
      if (t.name) labels.push({ lon: (eb[1] + eb[3]) / 2, lat: (eb[0] + eb[2]) / 2, name: t.name, cls: isWater ? "place" : "poi" });
    }
    if (t.waterway) lines.push({ eb, geom, cls: "river", width: t.waterway === "river" ? 5.5 : 2.2 });
    if (t.highway) {
      const major = ["motorway", "trunk", "primary", "secondary", "tertiary"].includes(t.highway);
      const foot = ["footway", "path", "pedestrian", "cycleway"].includes(t.highway);
      lines.push({ eb, geom, cls: major ? "major" : foot ? "foot" : "minor", width: ROAD_WIDTH[t.highway] || 0.8 });
    }
    if (el.type === "node" && t.name && (t.place || t.tourism)) {
      labels.push({ lon: el.lon, lat: el.lat, name: t.name, cls: t.place ? "place" : "poi" });
    }
  }
  const totalW = zones.length * width;
  const panelSvgs = zones.map((z, i) => {
    const zb = z.bounds || cache.bounds;
    const w = z.width || width, h = z.height || height;
    const { project } = makeProjector(zb, w, h, pad);
    const pts = (geom) => geom.map((g) => project(g.lon, g.lat).map((v) => v.toFixed(1)).join(",")).join(" ");
    const poly = polygons.filter((x) => overlaps(x.eb, zb))
      .map((x) => `<polygon class="${x.cls}" points="${pts(x.geom)}"/>`).join("");
    const road = lines.filter((x) => overlaps(x.eb, zb))
      .sort((a, b) => (a.cls === "river" ? -1 : b.cls === "river" ? 1 : 0) + (a.cls === "major" ? -1 : b.cls === "major" ? 1 : 0))
      .map((x) => `<polyline class="${x.cls}" stroke-width="${x.width}" points="${pts(x.geom)}"/>`).join("");
    const lab = labels.filter((l) => l.lon >= zb[1] && l.lon <= zb[3] && l.lat >= zb[0] && l.lat <= zb[2])
      .slice(0, 40)
      .map((l) => {
        const [x, y] = project(l.lon, l.lat);
        return `<text class="${l.cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${esc(l.name)}</text>`;
      }).join("");
    return `<g transform="translate(${(i * w).toFixed(1)},0)"><rect class="land" width="${w}" height="${h}"/>` +
      `<g class="polygons">${poly}</g><g class="lines">${road}</g><g class="labels">${lab}</g>` +
      (z.title ? `<text class="panel-title" x="${pad}" y="${h - 34}">${esc(z.title)}</text>` : "") +
      `<text class="credit" x="${w - pad}" y="${h - 20}" text-anchor="end">© OpenStreetMap contributors (ODbL)</text></g>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${height}" width="${totalW}" height="${height}" role="img" aria-label="真实坐标矢量底图">` +
    `<style>.land{fill:${p.land}}.water{fill:${p.water};stroke:${p.river};stroke-width:.8}.park{fill:${p.park}` +
    `}.river{fill:none;stroke:${p.river};stroke-linecap:round;stroke-linejoin:round}.major{fill:none;stroke:${p.roadMajor}` +
    `;stroke-linecap:round;stroke-linejoin:round}.minor{fill:none;stroke:${p.roadMinor};stroke-linecap:round}.foot{fill:none;stroke:${p.roadFoot}` +
    `;stroke-dasharray:2 2}.place{fill:${p.label};font:600 18px sans-serif}.poi{fill:${p.label};font:13px sans-serif;opacity:.8}` +
    `.panel-title{fill:${p.label};font:600 22px sans-serif}.credit{fill:${p.label};font:11px sans-serif;opacity:.6}</style>` +
    panelSvgs + "</svg>";
}

/**
 * Ensure a real-coordinate basemap SVG exists, using disk cache first.
 * @param {object} opts { bounds, zones, cacheDir, ttlDays, refresh, width, height, palette }
 * @returns {{ svg: string, fromCache: boolean, cachePath: string, ageDays: number }}
 */
export async function ensureBasemap(opts = {}) {
  const { bounds, cacheDir, ttlDays = DEFAULT_TTL_DAYS, refresh = false } = opts;
  if (!Array.isArray(bounds) || bounds.length !== 4) throw new Error("basemap 需要 bounds: [south,west,north,east]");
  const zones = opts.zones || [{ id: "main", bounds, width: opts.width || 2000, height: opts.height || 1200 }];
  const cp = cachePaths(cacheDir, bounds, zones);
  let cache = loadJson(cp.json);
  let fromCache = false;
  let ageDays = 0;
  if (cache && !refresh) {
    ageDays = Math.floor((Date.now() - Date.parse(cache.fetchedAt || 0)) / 86400000);
    if (ageDays <= ttlDays) fromCache = true;
    else cache = null;
  }
  if (!cache) {
    const raw = opts.stubData ? { elements: opts.stubData.elements || [] } : await fetchOverpass(bounds);
    cache = {
      version: BASEMAP_CACHE_VERSION,
      fetchedAt: new Date().toISOString(),
      bounds, zones,
      query: buildOverpassQuery(bounds),
      source: "OpenStreetMap Overpass (ODbL)",
      elements: raw.elements || [],
    };
    saveJson(cp.json, cache);
    fromCache = false;
    ageDays = 0;
  }
  const svg = basemapSvgFromOverpass(cache, opts);
  if (fromCache && fs.existsSync(cp.svg)) {
    try { return { svg: fs.readFileSync(cp.svg, "utf8"), fromCache, cachePath: cp.json, ageDays }; } catch { /* regenerate */ }
  }
  fs.mkdirSync(cp.dir, { recursive: true });
  fs.writeFileSync(cp.svg, svg, "utf8");
  return { svg, fromCache, cachePath: cp.json, ageDays };
}

export function clearBasemapCache(cacheDir) {
  const dir = path.resolve(cacheDir || path.join(process.cwd(), ".osm-basemap-cache"));
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const f of fs.readdirSync(dir)) {
    if (/^(osm|basemap)-[0-9a-f]+\.(json|svg)$/.test(f)) { fs.unlinkSync(path.join(dir, f)); n++; }
  }
  return n;
}
