#!/usr/bin/env node
/**
 * Portable one-command setup for dsh-travel-planner.
 *
 *   npm run setup                 # install MCP deps into ./runtime
 *   npm run setup -- --local      # also generate cordis.patch.local.yml with absolute paths
 *   npm run setup -- --skip-npm   # skip npm install (generate local patch only when --local)
 *
 * cordis.patch.yml is committed with portable relative paths; the generated
 * cordis.patch.local.yml is machine-local and gitignored. Amap key is read
 * from DSH credentials (AMAP_MAPS_API_KEY), never written here.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RUNTIME = path.join(ROOT, "runtime");
const TEMPLATE = path.join(ROOT, "cordis.patch.template.yml");
const OUT = path.join(ROOT, "cordis.patch.local.yml");
const skipNpm = process.argv.includes("--skip-npm");
const local = process.argv.includes("--local");
const nodeBin = process.execPath;

const DEPS = [
  "12306-mcp@0.3.11",
  "open-meteo-mcp-server@2.5.8",
  "@amap/amap-maps-mcp-server@0.0.8",
];

if (!skipNpm) {
  fs.mkdirSync(RUNTIME, { recursive: true });
  const pkgPath = path.join(RUNTIME, "package.json");
  if (!fs.existsSync(pkgPath)) {
    fs.writeFileSync(pkgPath, JSON.stringify({ name: "dsh-travel-planner-runtime", private: true, type: "module" }, null, 2));
  }
  console.log("Installing MCP runtime packages into " + RUNTIME + " …");
  execFileSync("npm", ["install", "--no-audit", "--no-fund", ...DEPS], { cwd: RUNTIME, stdio: "inherit" });
}

if (local) {
  const tpl = fs.readFileSync(TEMPLATE, "utf8");
  const abs = (p) => path.join(RUNTIME, p).split(path.sep).join("/");
  const patch = tpl
    .replace(/^(\s*)command: node$/gm, "$1command: " + nodeBin.split(path.sep).join("/"))
    .replace(/^(\s*)- \.\/runtime\/node_modules\//gm, "$1- " + abs("node_modules/"))
    .replace(/^(\s*)cwd: \.\/runtime$/gm, "$1cwd: " + RUNTIME.split(path.sep).join("/"));

  fs.writeFileSync(OUT, patch, "utf8");
  console.log("Wrote " + OUT + " (node=" + nodeBin + ")");
  console.log("If relative paths in cordis.patch.yml fail in your DSH profile, replace it with this local patch.");
} else {
  console.log("Ready: cordis.patch.yml in this folder uses portable relative paths; no patch file was overwritten.");
}
console.log("Next: install this folder as a DSH bundle; set the AMAP_MAPS_API_KEY credential in DSH.");
