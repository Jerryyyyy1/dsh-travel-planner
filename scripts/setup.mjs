#!/usr/bin/env node
/**
 * Portable one-command setup for dsh-travel-planner.
 *
 *   npm run setup                 # install MCP deps into ./runtime, generate cordis.patch.yml
 *   npm run setup -- --skip-npm   # only generate cordis.patch.yml (deps already installed)
 *
 * The generated cordis.patch.yml is machine-local and gitignored.
 * Amap key is read from DSH credentials (AMAP_MAPS_API_KEY), never written here.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RUNTIME = path.join(ROOT, "runtime");
const TEMPLATE = path.join(ROOT, "cordis.patch.template.yml");
const OUT = path.join(ROOT, "cordis.patch.yml");
const skipNpm = process.argv.includes("--skip-npm");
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

const tpl = fs.readFileSync(TEMPLATE, "utf8");
const abs = (p) => path.join(RUNTIME, p).split(path.sep).join("/");
const patch = tpl
  .replace(/^(\s*)command: node$/gm, "$1command: " + nodeBin.split(path.sep).join("/"))
  .replace(/^(\s*)- \.\/runtime\/node_modules\//gm, "$1- " + abs("node_modules/"))
  .replace(/^(\s*)cwd: \.\/runtime$/gm, "$1cwd: " + RUNTIME.split(path.sep).join("/"));

fs.writeFileSync(OUT, patch, "utf8");
console.log("Wrote " + OUT + " (node=" + nodeBin + ")");
console.log("Next: install this folder as a DSH bundle; set the AMAP_MAPS_API_KEY credential in DSH.");
