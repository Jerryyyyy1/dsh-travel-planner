# Contributing

Contributions are welcome. Please keep the project portable, offline-first and evidence-first.

## Local verification

```bash
npm run test                       # syntax + spec validation + smoke test
node scripts/report/cli.mjs examples/hangzhou.json --validate-only
node scripts/report/smoke-adapt.mjs examples/hangzhou.json examples/assets
```

No API keys or tokens are needed to run the report tests. The MCP data connections do require credentials (see README) and are not exercised by CI.

## Ground rules

1. **Never commit secrets** — keys, tokens, personal config files, or machine-specific absolute paths (`C:\Users\...`, `D:\...`). Use DSH credentials (`${credential:AMAP_MAPS_API_KEY}`) and portable relative paths.
2. **Offline HTML must stay self-contained** — `writeReport()` rejects external resources; add new features through `asset:` or `data:` URIs.
3. **Truthfulness over decoration** — every time-sensitive fact needs a `status` and an evidence id; do not invent tickets, prices, opening hours, or ratings.
4. **Consult `docs/PITFALLS.md`** before changing the workflow or renderer; new pitfalls should be added with a concrete defence.
5. **Keep adaptation data-driven** — destination-specific text, colours and layout belong in `adapt.mjs` inference, not hardcoded literals in `render.mjs`.

## Pull requests

Open an issue first for substantial changes. Include the command you ran and the observed output (with any credentials redacted), plus desktop/mobile screenshots for visual changes.
