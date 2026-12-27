#!/usr/bin/env node
/**
 * dsh-travel-planner editorial report renderer.
 *
 * Usage:
 *   node scripts/report/cli.mjs <report.json> [-o <report.html>] [--validate-only] [--theme ...] [--density ...]
 *
 * report.json's `assetRoot` is resolved relative to the JSON file, so examples
 * stay portable. The HTML is always fully self-contained (no network needed).
 */
import fs from "node:fs";
import path from "node:path";
import { writeReportAsync, validateReport, ReportValidationError } from "./render.mjs";

function fail(message, code = 1) {
  process.stderr.write(message + "\n");
  process.exitCode = code;
}

const args = process.argv.slice(2);
let specPath = null;
let outPath = null;
let validateOnly = false;
let refreshOsm = false;
const profile = {};

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === "-h" || arg === "--help") {
    process.stdout.write(
      "用法：node scripts/report/cli.mjs <report.json> [-o report.html] [--validate-only]\n" +
        "\n" +
        "  -o, --out        输出 HTML；缺省写到规格同目录的 report.html\n" +
        "  --validate-only  只检查 JSON 规格，不写文件\n" +
        "  --theme          覆盖自适应主题：tropical-botanical / alpine-frost / urban-ink / heritage-jade / sunlit-ochre\n" +
        "  --density        覆盖密度：compact / balanced / airy\n" +
        "  --gallery-cols   覆盖图册列数：2 / 3 / 4\n" +
        "  --chapter-order  逗号分隔章节顺序，如 opening,days,route,gallery\n" +
        "  --companions     同行人标签：亲子 / 银发 / 徒步（自动调节每日节奏与清单章节）\n" +
        "  --refresh-osm    强制刷新 OSM Overpass 矢量底图缓存（默认 365 天复用）\n" +
        "  -h, --help       显示本帮助\n" +
        "\n" +
        "JSON 里的 assetRoot 相对于规格文件所在目录解析；版式默认由旅程内容自动推断，图片按魔数嵌入 HTML。\n",
    );
    process.exit(0);
  }
  if (arg === "--validate-only") {
    validateOnly = true;
    continue;
  }
  if (arg === "--refresh-osm") { refreshOsm = true; continue; }
  if (["--theme", "--density", "--gallery-cols", "--chapter-order", "--companions"].includes(arg)) {
    const value = args[i + 1];
    if (!value || value.startsWith("-")) {
      fail("错误：" + arg + " 后面需要参数值。", 2);
      process.exit(2);
    }
    i += 1;
    if (arg === "--theme") profile.theme = value;
    if (arg === "--density") profile.density = value;
    if (arg === "--gallery-cols") profile.galleryCols = Number(value);
    if (arg === "--chapter-order") profile.chapterOrder = value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    if (arg === "--companions") profile.companions = value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    continue;
  }
  if (arg === "-o" || arg === "--out") {
    outPath = args[i + 1];
    if (!outPath) {
      fail("错误：-o/--out 后面需要 HTML 输出路径。", 2);
      process.exit(2);
    }
    i += 1;
    continue;
  }
  if (arg.startsWith("-")) {
    fail("错误：未知参数 " + arg + "（--help 查看用法）", 2);
    process.exit(2);
  }
  if (specPath) {
    fail("错误：只接受一个规格 JSON 路径。", 2);
    process.exit(2);
  }
  specPath = arg;
}

if (!specPath) {
  fail("错误：缺少 report.json。用法：node scripts/report/cli.mjs <report.json> [-o report.html]", 2);
  process.exit(2);
}

const absSpec = path.resolve(specPath);
let report;
try {
  report = JSON.parse(fs.readFileSync(absSpec, "utf8"));
} catch (error) {
  fail("错误：无法读取/解析规格 " + absSpec + "\n" + (error && error.message ? error.message : error), 2);
  process.exit(2);
}

const result = validateReport(report);
if (!result.valid) {
  fail(
    "规格校验失败（" +
      result.errors.length +
      " 项）：\n" +
      result.errors.map((e) => "  - " + e).join("\n"),
    1,
  );
  process.exit(1);
}

if (validateOnly) {
  process.stdout.write("规格有效：" + absSpec + "\n");
  process.exit(0);
}

const assetDir = path.resolve(path.dirname(absSpec), report.assetRoot || ".");
const absOut = path.resolve(outPath || path.join(path.dirname(absSpec), "report.html"));

async function main() {
  try {
    const res = await writeReportAsync(report, absOut, { assetDir, validate: false, refreshOsm, ...profile });
    const html = fs.readFileSync(absOut, "utf8");
    const images = (html.match(/data:image\//g) || []).length;
    process.stdout.write(
      "已生成：" + absOut + "\n" +
        "大小：" + (res.bytes / 1024).toFixed(1) + " KB · 内嵌图片：" + images + " · 外部加载：0\n" +
        "自适应：" + [res.profile.themeLabel, res.profile.density, res.profile.tone, res.profile.season, res.profile.days + " 天 / " + res.profile.cities + " 城", "图册 " + res.profile.galleryCols + " 列", "节奏 " + res.profile.pace].join(" · ") + "\n" +
        "章节顺序：" + res.profile.chapterOrder.join(" > ") + "\n",
    );
    if (res.basemap?.used) {
      process.stdout.write("矢量底图：" + (res.basemap.fromCache ? "命中缓存" : "Overpass 新抓取并缓存") + " · " + res.basemap.cachePath + "\n");
    }
  } catch (error) {
    if (error instanceof ReportValidationError) {
      fail("规格校验失败：\n" + error.message, 1);
    } else {
      fail("渲染失败：" + (error && error.stack ? error.stack : error), 1);
    }
  }
}
main();
