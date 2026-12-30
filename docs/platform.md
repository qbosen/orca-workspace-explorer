# Orca plugin platform: what the host gives and takes

This file records historical upstream platform observations and the current Workspace Explorer integration. For the reviewed versions see [upstream](upstream.md). Recheck dated observations against the target desktop release.

## Limits that shaped the design

- No API for the left project list (row, `+`, `...` menu) and no modal windows. `sidebarCards` is reserved. A plugin draws only inside its own panel.
- Orca's own "Create worktree" window has no host method (only `workspace.create`, no UI; sources read 2026-11-17). The header `+` menu item "Create new workspace" opens it by sending the `workspace.create` shortcut with `orca computer hotkey --app com.stablyai.orca --environment local --key <chord> --no-screenshot` (`src/newworktree.ts`). Fragile: needs the Accessibility permission.
  - The default is `Mod+N` (`window-shortcut-policy.js`). The chord comes from `~/.orca/keybindings.json`: `platforms.darwin` beats `keybindings`, values are string arrays, `[]` means unbound (format read from Orca's `parser.js`, 2026-11-17).
  - Checked 2026-11-17: from a shell with `CmdOrCtrl+N` the window opened with Orca in the background; on the live panel (by the user) `+` works with a rebound shortcut.
  - Punctuation: the CLI takes `CmdOrCtrl+,` and refuses `CmdOrCtrl+Comma` (`unsupported key`), so `KEYS` sends characters (checked 2026-11-17 for `,` only; the other characters in `KEYS` are not checked).
- The menu is a `div` inside the HTML panel. `contextmenu` from the iframe reaches the panel code (2026-11-17, checked on the live panel). A menu cannot leave the panel frame.
- A component panel (`ui: components`) does not fit: its `Tree` has no right-click.
- A plugin cannot open a browser tab (no method).
- The HTML panel cannot fetch remote images. The trusted worker can download selected HTTPS project icons after opt-in. Agent marks use local data independently of the project icon setting.
- The model catalog Orca shows is internal (`agentSession.modelCatalog`). The plugin asks the agents' own CLIs instead (see `launching.md`).

## Panel and worker

- Manifest: `orca-plugin.json`. `id` must be kebab-case (`a-z`, `0-9`, dashes; no dots — Orca adds the `local.` or author prefix itself; checked 2026-11-19). `orca plugin validate .` checks the manifest; `orca plugin test .` does not. Panel `workspace-explorer-dev` is `ui: html` with entry `src/panel/index.html`, which loads `main.ts` as a module; Orca transpiles `.ts`, there is no build step. The worker (`main`) is `trusted-worker`.
- With a `.ts` entry Orca serves a bare page (`<div id="root">` plus the module), so the panel stays white until every module has loaded. `index.html` sets `--panel-bg` and the page background for the first paint (2026-11-17). It needs no `<!doctype html>`: Orca's shell (`buildPluginGuestShellHtml`) puts one before it, and the panel runs in standards mode (`document.compatMode` is `CSS1Compat`, checked 2026-11-17).
- Orca mounts a panel only while its tab is shown (`right-sidebar-panel-content.tsx`): every tab switch is a fresh document, module load and `tree.load` (checked 2026-11-17, Orca 1.4.261).
  - The panel sets `"whenHidden": "keep"` (Orca 1.4.291+): the page usually survives a tab switch, keeping scroll and filter. It is only a hint (Orca keeps a few hidden pages and may close one), so the `tree:v2` cache stays. On becoming visible the page reloads via `visibilitychange` and `pointerenter` (`main.ts`).
  - The panel tab uses a single monochrome SVG path from the folder, message and navigation arrow in `images/icon.svg`.
- Orca stops an idle worker after 5 minutes (`PLUGIN_WORKER_IDLE_REAP_MS`). A cold `tree.load` measured 1.2-1.9 s while it waited for looks, 0.8 s since it does not (worker start alone; checked 2026-11-17); a warm one about 20 ms; modules load in about 90 ms. So the panel draws the last tree from `orca.storage` key `tree:v2` first (shown at about 105 ms, checked 2026-11-17). Panel `orca.storage` is served by Orca's main process, not the worker.
- `orca.storage` limits: 256 KiB per value, 5 MiB total (`plugin-host-api-storage-schemas.ts`). Uploaded project images came at up to 216 KB each (tree 503 KB), so the panel shrinks them to 48 px on a canvas (`thumbs.ts`) before drawing and caching; the cached tree is 40 KB (2026-11-17).
- Timing the panel: `console.warn` from the frame shows in `orca plugin logs`; `orca plugin restart local.workspace-explorer-dev` gives a cold worker; switching to another plugin's panel with `orca plugin open <key>` and back remounts ours.
- The panel imports only `orca`, `orca/*` and relative files. Worker bare imports resolve as Node, but there is no `node_modules`; `orca/worker` is types only.
- Panel and worker talk through `declare module 'orca'` interfaces (`PluginRequests`, `PluginPanelEvents`) in `src/protocol.ts`. Worker side: `orca.panels.handle` and `orca.panels.post`. Panel side: `orca.plugin.request` and `orca.plugin.on`.
- Worker answers must be plain JSON. A key set to `undefined` fails with `answered with a non-JSON value`: leave the key out. Handler literals need `as const` (`{ opened: true as const }`) to satisfy the declared type.
- Module names carry one dot at most. A file named `agent-icons.generated.ts` made the panel blank: `module './icons.ts' does not provide an export named 'icon'`. Orca does not append `.ts` to an import whose name already looks like it has an extension.
- Colours, theme tokens and the font (`theme.get`, `font.face`, Geist) are in `theme-font.md`.

## Capabilities in use

Workspace Explorer requires Orca 1.4.321. See [SECURITY.md](../SECURITY.md) for the manifest capabilities and additional worker access.

## Dev loop

- Development watch reloads changed files. For an installed folder, use `orca plugin update local.workspace-explorer-dev` after verifying the new source.
- `orca plugin dev reload .` printed `already approved` and needed no `--approve` (checked 2026-11-19). On 2026-11-17 it asked for approval on every reload, so the fingerprint may still be needed after the capability set changes: it is in `error.data.approvalFingerprint`, and the call is `--approve <fingerprint>`. `plugin dev watch` streams logs and reloads until Ctrl-C.
- `orca plugin shot` takes the plugin key (`local.workspace-explorer-dev`), not a path, and ignores `--act` for HTML panels. `--theme` needs a hidden window; `--height` and `--in-place` are editor-only.
- `orca plugin dev request . <name> --data '<json>' --json` calls a worker handler directly. Use it to test the worker without the UI.
- `orca plugin logs local.workspace-explorer-dev` shows `[frame]` and worker errors. A blank panel is a module load failure until the log says otherwise.
- Live right-click and hover checks need computer use: pass `target: { scope: "app", pid, target_id }` and the `coordinate_token` from the latest screenshot. `pid` and `target_id` change when Orca restarts.
- A test run leaves tabs behind (`orca agent launch` opens real ones). Close them with `orca terminal close --terminal <handle> --tab`.

## Machine environment

- The worker resolves `ORCA_CLI_COMMAND` first. A missing explicit path stops the request. On macOS a bare `orca` can fall back to the bundled app. On Unix an explicit `orca-dev` stays on the development launcher. Without a configured launcher, macOS checks the bundled app first. Windows looks for `orca.exe` on its semicolon-separated Path. Linux searches for `orca-ide` because `orca` can be the GNOME screen reader. See [Orca’s worker environment](https://github.com/stablyai/orca/blob/v1.4.326/docs/reference/plugin-authoring.md#L226-L234).
- [Path matching](../src/paths.ts) normalizes Windows separators and drive letters for grouping and title lookup. Workspace IDs and folder suffixes stay intact. The worker locates installed fonts under the current profile. Sidebar database reads and the native workspace shortcut run only on macOS.
- The panel requests `platform.get` once at startup, alongside settings recovery. Only the worker decides which native integrations to expose and rechecks availability before executing them. On Windows and Linux the panel skips cached macOS sidebar colors, the workspace dialog and the Accessibility toggle. Orca 1.4.326’s `appearance.read` supplies only a revision. `workspace.create` and `worktree create` directly create a workspace. `floatingWorkspace.maximize` does not address an individual chat. None is a substitute for those native controls.
- On Windows, launcher and profile paths must include a drive letter. Project paths can still be UNC shares. The worker checks the pipe against [Orca’s naming rule](https://github.com/stablyai/orca/blob/v1.4.326/src/main/runtime/rpc/server/runtime-rpc-socket-metadata.ts#L58-L70) and [published runtime identity](https://github.com/stablyai/orca/blob/v1.4.326/src/main/runtime/rpc/server/runtime-metadata-publication.ts#L33-L38). A mismatch stops the internal request. The project tree and SDK terminal commands remain independent.
- The isolated tests simulate Windows and Linux. Verify the installed CLI, workspace selection, active pane and backup permissions on each desktop before claiming support.
- Plugins get only 5 events (`PLUGIN_EVENT_NAMES`, same on 1.4.261; not rechecked on 1.4.263): no event for project add, rename, icon or colour. Orca's own `repos:changed` goes to its window only (checked 2026-11-17).

## Community listing

Use the `official` checkout for the community directory. This `develop` checkout keeps the full navigation behavior under the distinct `workspace-explorer-dev` manifest ID. A Git installation follows the named branch or a pinned commit. Never publish stable tags from this checkout.

Use the [listing instructions](https://onorca.dev/plugins/add/) and [listing policy](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-listing-policy.md) for the candidate revision.

- Keep the format 2 manifest at the root of the public GitHub repository. Verify that the repository is eligible, including the GitHub fork and archive flags, repository ownership and the `orca-plugin` topic. Preserve the original attribution regardless of repository layout.
- Review the exact tracked tree, including hidden files. Keep ZIP files, OS metadata, symlinks and SDK caches outside the tagged commit. The downloadable archive and the Git tree have separate checks.
- Keep one unreleased entry in [CHANGELOG.md](../CHANGELOG.md) until publication. When releasing, date it and use a fresh stable tag matching the manifest version. Do not create tags for local iterations or move a previously published tag.
- Verify `orca plugin validate .` and `orca plugin inspect .`. After committing the reviewed tree, compare the SHA and content hash from `orca plugin release-entry .` with the intended revision. Confirm the published version in the [community catalog](https://github.com/stablyai/orca-community-plugins) and its status record.
