# Workspace Explorer

This directory is the standalone source root. The [upstream notes](docs/upstream.md) distinguish the imported base from newer tags. Preserve the original MIT notice and each [third-party license](THIRD_PARTY_NOTICES.md).

- Before editing data ingestion, permissions or session navigation, read [SECURITY.md](SECURITY.md) and [docs/sessions.md](docs/sessions.md). Add requests to `src/protocol.ts` before wiring worker and panel. Keep local runtime methods bounded and never send credentials to the panel.
- For workspace behavior, consult [host APIs](docs/host-api.md), [data](docs/host-data.md) and [launching](docs/launching.md). Earlier upstream observations are dated and may describe older builds.
- For layout changes, check [tree](docs/tree.md), [display controls](docs/display-options.md), [menus](docs/menu.md) and [theme](docs/theme-font.md). For SDK and packaging questions, check [platform](docs/platform.md).
- For a new feature, read the earlier [design decisions](docs/decisions.md) and check which still apply. Document behavior that cannot be inferred from the code.
- Run `orca plugin types . --json` in a fresh checkout, then `scripts/check.sh`, `orca plugin validate . --json` and `orca plugin check . --json`. Add tests for state changes. For panel changes run `node scripts/panel-smoke.cjs` and `node scripts/panel-actions.cjs`. For navigation, report the observed destination and distinguish simulated state from desktop verification.
- Produce public artwork only with `scripts/screenshots.sh` and its isolated data. Keep real chat titles, paths and runtime metadata private. Do not launch, close or mutate real user sessions during tests.
- Regenerate icon shapes and the fallback font only from a reviewed Orca checkout with its local Lucide dependency. Run `ORCA_SRC=/path/to/orca python3 build.py` and verify the notices. Normal use requires no generation.
- Keep the explicit file list in `scripts/source-files.txt` current. Build a source archive with `python3 scripts/source-archive.py`. Validate its extracted directory in isolation before publishing.
