# Panel theme, colours and font

How the panel gets Orca's look when the plugin API gives it almost nothing. Moved out of `platform.md` on 2026-11-19; facts keep their original dates, and those dated 2026-11-17 were checked on Orca 1.4.261.

## Theme tokens

- Orca gives frames `--orca-*` CSS variables and a `light` or `dark` class on `<html>`. `orca.on('theme')` fires after both changed. Without a `font-family` the panel renders in a serif font.
- This build uses public panel colors and stylesheet fallbacks. Custom sidebar colors and tint can differ from the panel. It ignores any earlier sidebar color cache.
- `--unread`, `--agent-working` and `--agent-question` are not passed either, so `style.ts` hardcodes them (see `Colours copied from Orca`).


## Colours copied from Orca

- Unread dot: blue as in Orca's sidebar (`bg-unread`: `--color-blue-500` light, `--color-blue-400` dark, `renderer/src/assets/main.css`), hardcoded as Tailwind's oklch values. Red was dropped: Orca keeps red for failures (comment in `WorktreeCardSlot.tsx`). Checked 2026-11-17.
- Row hover: `worktree-sidebar-accent/55`, dark `foreground/[0.035]` (`worktree-card-compact-agents.tsx`, 2026-11-17).
- Folder icons of folders and uncoloured groups: `#737373`, Orca's `DEFAULT_REPO_BADGE_COLOR` (`repo-badge-color.ts`), the colour of a default project icon in the left list (user request 2026-11-17).
- User group colours (2026-12-10): Orca's `REPO_COLORS` (`src/shared/repository/appearance/repo-badge-color.ts`): `#737373` neutral (= no colour), `#ef4444`, `#f97316`, `#eab308`, `#22c55e`, `#14b8a6`, `#8b5cf6`, `#ec4899`; copied into `GROUP_COLORS` (`src/panel/group-color.ts`). Recheck after an Orca update.
  - Icon: the raw colour. Name: `groupNameShade`: start at the raw colour (shift 0) and move it toward black (light) or white (dark) in 0.05 steps only until contrast >= 4.5 (WCAG AA) against the plain row surface, Orca's sidebar card `--worktree-sidebar-accent` (`#eaeaea` light, `#353535` dark), no wash compositing. A colour already >= 4.5 stays raw (yellow, green, teal in dark). E.g. red `#bf3636` light (shift 0.2), `#f47c7c` dark.
  - Rejected 2026-12-10: Orca's badge-letter rule `softMarkColors(...).foreground` (start shift 0.6, contrast 6 against the soft wash); on the live panel names came out almost black (red `#601b1b`).
  - Scheme comes from the `dark` class on `<html>` via CSS, so a theme switch needs no rebuild. The row draws only the shade, not Orca's wash.
- Agent status glyphs and colours are in `host-data.md`, `Agent status`.

## Font

The panel uses `var(--orca-font-sans)` (2026-11-18). `--orca-font-mono` exists too.

- Orca gives frames the variable since 1.4.262 (PR [stablyai/orca#43282](https://github.com/stablyai/orca/pull/43282), merge `f7ddbb6`) and updates it in place with the `theme` event. Checked in the installed app's `plugin-panel-design-tokens.js`; not yet seen in our live panel.
- On 1.4.261 the variable is empty and the stylesheet falls back to `'Geist'`, then system fonts. `engines.orca` for Workspace Explorer is `>=1.4.321`.
- Orca's own Geist is not in frames, so the panel ships it: `build.py` -> `src/panel/font-data.ts` as a data URI (CSP allows `font-src data:` only). Without it the default setting would render as the fallback. Orca's body also sets `letter-spacing: 0.01em` and `-webkit-font-smoothing: antialiased`; the panel copies both (not checked on the live panel).

### A font a plugin contributes

- Orca names it `<family> (<pluginKey>)` (`plugin-font-contribution.ts`), and the name is missing in frames. Checked 2026-11-18: with `gongxliang.claude-paper` the stack began with `"IBM Plex Mono (gongxliang.claude-paper)"` and the panel drew Geist.
- So the worker's `font.face` (`src/pluginfont.ts`) finds the plugin folder through `plugins.lock.json` and reads the upright faces from `contributes.fonts`, one per reply (a face is about 50 KB, a reply 67 KB, passed on the bridge, checked 2026-11-18). The panel declares them with `@font-face` data URIs (`src/panel/fontload.ts`, on start, on each look and on `theme`).
- Checked 2026-11-18 by `orca plugin shot`: the panel drew IBM Plex Mono. With the system font `SF Pro` chosen it drew that and kept no plugin font.
- A face over 150 KB is skipped, the others still draw.

### The cache

- The last answer is kept in `orca.storage` and drawn before the cached tree. A panel may send the host at most 64 KiB per message (`PANEL_MESSAGE_MAX_BYTES`), and one face is about 67 KB as base64: a single `orca.storage.set` failed with `Error: message too large` (checked 2026-11-18).
- So the cache is written in 40 000-character pieces (`pluginfont:v1:<n>`) and its description (`pluginfont:v1`) last. The cut and the join live in `src/fontcache.ts` (tested).
- Loading starts at once beside the storage reads: without a cache the font came at about 300 ms, with it at about 100 ms, the same moment as the first frame (log times from the panel, 2026-11-18, IBM Plex Mono). The user saw no flash on reopening (2026-11-18).
- Accepted: with a cache hit the files are not read again, so a plugin that updates a font under the same name shows the old one until the font is switched.
- Not checked: a cold worker with no cache, a font with a different weight set.

The worker finds installed fonts under `ORCA_USER_DATA_PATH/plugins` with the standard macOS install directory as a fallback. It does not read the profile database.
