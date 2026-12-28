# Changelog

All notable changes to `dsh-travel-planner` are documented here. Dates use Asia/Shanghai.

## 1.3.0 — 2026-12-28

### Added
- **DIY settings page** at **Settings → 旅行规划** (`client.js`, `settings.section` + `settings.section.icon`): default departure city, budget tier, travel pace, "下一轮建议" toggle, and on/off switches for the `travel-plan` and `meituan-travel` skills.
- Same-origin `/api/dsh-travel-planner/settings` route backed by `$DSH_HOME/plugin-settings/dsh-travel-planner.json` with cross-site rejection and validation; defaults are injected into the system prompt only when the user has not specified them in the current conversation.
- `package.json` now declares `dsh.client` for the Web client; `test/settings.test.mjs` and `test/ui-check.mjs` added (React + jsdom mount check).

## 1.2.0 — 2026-12-28 (GitHub release)

### Added
- Public, machine-independent repository: portable `cordis.patch.template.yml`, `scripts/setup.mjs`, MIT `LICENSE`, `.gitignore`, `CONTRIBUTING.md`, `CHANGELOG.md`, GitHub Actions CI.
- Removed all developer-specific absolute paths, local credentials, raw Meituan outputs and generated HTML from the published tree.
- `npm run test` / `npm run smoke` / `npm run validate` scripts for one-command verification.
- Companion-aware pacing (`meta.companions` / `--companions`): 亲子 / 银发 / 徒步 adjust daily rhythm, timeline spacing, checklist chapter position and dedicated preparation items (P35).
- `scripts/report/osm-basemap.mjs`: reusable Overpass fetcher with bbox+zones hash cache (365-day TTL, `--refresh-osm` to force refresh), real-coordinate OSM vector basemap derived from cached JSON; `writeReportAsync()` / `prepareBasemap()` integrate it into rendering (P36).
- `docs/PITFALLS.md` expanded to 36 documented pitfalls with code-level defences; smoke test expanded to 35 assertions.

## 1.1.0 — 2026-12-28

### Added
- `scripts/report/adapt.mjs`: journey-adaptive report engine — 5 themes, 3 densities, content-driven chapter ordering, gallery columns, destination watermark and lining temperature numerals.
- `route.map.inlineSvg`: self-contained, real-coordinate vector basemap (OSM/ODbL) with no external tiles.
- `validateExternalRefs()` in `writeReport()`: hard gate rejecting any external resource in the offline HTML (P34).
- `docs/PITFALLS.md`: 34 documented pitfalls with code-level defences; `docs/UPGRADE-1.1.md` migration notes.
- `scripts/report/smoke-adapt.mjs`: end-to-end smoke test for adaptation, inline SVG, chapter order, watermark and external-ref blocking.

### Fixed
- Hardcoded `data-watermark="西湖"` replaced with `meta.destination` (P16).
- Old-style Georgia temperature figures replaced with lining sans-serif numerals (P25).
- Missing `paths`/`stops` in vector-only route maps no longer crash `renderMap`.

## 1.0.0 — 2026-12-27

- Initial DSH bundle: `travel-plan` and `meituan-travel` skills, three MCP data connections (12306, Open-Meteo, Amap), and the offline single-file HTML report engine (`scripts/report`).
