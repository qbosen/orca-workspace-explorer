# Workspace Explorer

[简体中文](README.zh-CN.md) · [Changelog](CHANGELOG.md) · [Security and privacy](SECURITY.md)

Browse a worktree above while keeping recent conversations in view below. This independent Orca desktop plugin brings projects, bots, group chats and Floating conversations into one resizable sidebar. The panel uses Chinese and English labels.

![Workspace Explorer with a sample project tree and recent conversations](images/cover.jpg)

## Choose an edition

[Compare Community and Dev features on Windows, Linux and macOS](docs/features.md)

Use **Community** for catalog updates and navigation through public Orca interfaces. Choose **Dev** if you need native Bot portraits and folders, group rooms or a shortcut to an existing tab. Both editions support project trees, favorites, search and chat filters. Neither guarantees that a paired Bot chat becomes visible on this computer.

| | Community | Dev (this branch) |
| --- | --- | --- |
| Install source | [Orca community catalog](https://orca.dev/plugins/qbosen/orca-workspace-explorer) | GitHub branch `develop` or a local folder |
| Installed key | `qbosen.workspace-explorer` | `qbosen.workspace-explorer-dev` from Git, `local.workspace-explorer-dev` from a folder |
| Project chat | Open the workspace, then select the chat | Select the original tab or try to restore an eligible chat |
| Bots and Floating | Initials and host groups. Open Floating chats in Threads. | Native data when available. Optional macOS Accessibility for Threads. |
| Local backups | `~/.config/workspace-explorer/` | `~/.config/workspace-explorer-dev/` |

### Before approving Dev

Dev runs a trusted worker with your OS account’s privileges. It reads Orca’s internal runtime credential and makes private IPC calls to inspect Bots, activate tabs, restore sessions and change layouts. These writes fall outside the [community review requirements](https://github.com/qbosen/orca-workspace-explorer/issues/1). On macOS it also reads `profile-state.db` for sidebar colors. The native workspace shortcut uses Accessibility without a separate confirmation each time. Optional Floating navigation can read window text. See [Dev access and privacy](SECURITY.md) and the [Community 0.5.17 security notes](https://github.com/qbosen/orca-workspace-explorer/blob/v0.5.17/SECURITY.md).

### Install Dev from GitHub

Use Orca Desktop 1.4.321 or later. On Linux substitute `orca-ide` for `orca`. Check that the repository offers `develop` and that its [manifest](orca-plugin.json) declares `workspace-explorer-dev`. Without a ref, Orca prefers the latest stable tag. The historical 0.5.16 tag has a different ID.

```sh
orca plugin install qbosen/orca-workspace-explorer@develop --json
```

Review the source, commit and access request. Use Orca’s approval command only if you trust this revision. After installation, verify the key and source, then open the panel.

```sh
orca plugin list --json
orca plugin open qbosen.workspace-explorer-dev
```

`orca plugin update qbosen.workspace-explorer-dev` follows the branch and may retain approval. To stay on a reviewed revision, replace `develop` in the install command with its full commit SHA. For Community, use `orca plugin install qbosen.workspace-explorer --catalog community`.

### Bring Community settings into Dev

1. In Community, save your settings. Back up both directories first. The old 0.5.16 folder build also wrote to the Community directory, so check the source if you used both.
2. In Dev under the same Orca profile, open **Display options → Import community settings**. Review the counts. **Cancel** leaves Dev unchanged.
3. Choose **Import** to replace matching settings once. Favorites and folders, project groups, sorting, display options, language and chat tabs are copied when present. **An empty favorites list clears existing favorites.** Missing keys, permissions, message preview mode and model choices stay unchanged.

The source files stay untouched. There is no background sync. Community 0.5.17 can supply a backup but cannot import Dev settings. Git and folder installations of Dev use the same backup directory, so choose one. If Orca restores another panel for a folder, disable the unused edition in Settings → Plugins. Uninstalling removes its Orca store.

## Local development and platform support

**Full development build (`develop`).** This checkout uses internal Orca interfaces to select existing tabs, restore chats and open group topics. Updates to Orca may change that behavior.

Requires Orca Desktop 1.4.321 or later. macOS is the primary platform. Isolated tests ran on macOS with Orca 1.4.326. Windows and Linux have simulated coverage for paths, CLI lookup and selected fallbacks. Both still need desktop testing. Sidebar color matching, the native workspace dialog and Floating chat navigation require macOS. On other platforms, use Orca directly to create a workspace or open Threads. In the commands below, use `orca-ide` on Linux. The `orca` command may start the GNOME screen reader.

On Windows, run the commands in PowerShell with `orca.exe`. Check `Get-Command orca.exe` to verify that it resolves to the CLI in Orca’s `resources\bin` directory. If PowerShell cannot find it, enable the CLI in Orca and reopen PowerShell. Use **New tab** to open a terminal or choose an agent. The Windows menu asks Orca which agents and models run in the selected workspace, including WSL.

**Review the [security notes](SECURITY.md) before approving the plugin.** Its trusted worker runs with your OS account's access. It uses the Orca CLI, the local runtime connection and configured paired hosts. Workspace actions can change or delete real worktrees. Agent prompts pass through process arguments. Keep secrets out of them. Agent initials are drawn locally. External project icon requests are separate and disabled by default.

On macOS the worker reads sidebar colors locally from the default profile’s `profile-state.db` using `sqlite3 -readonly`. **Create new workspace** uses macOS Accessibility through `orca computer hotkey --environment local` to open Orca’s native dialog. The project menu switches to that project first. Canceling in Orca or a failed shortcut can leave that project selected.

### Install Dev from a folder

For local development, run `orca plugin validate .` and `orca plugin install .` in a dedicated `develop` checkout. Review access and open **Workspace Explorer (Dev)** with the D icon. The folder key is `local.workspace-explorer-dev`. Verify `source.reference` and the branch before running `orca plugin update local.workspace-explorer-dev`.

## Interface language

Open **Display options → Language** at the top right and select **中文** or **English**. In Chinese, use **显示设置 → 界面语言**. The first visit follows Orca’s language. A manual choice takes effect immediately and is saved in the local backup. Project, conversation, Bot and folder names stay as entered. External tools may report errors in their own language.

## Local preferences

Workspace Explorer uses Orca's own store for normal operation. With no saved settings or backup it starts with compact rows, a 60/40 split, native bot groups and empty favorites.

The worker saves shared preferences under `~/.config/workspace-explorer-dev/<profile>/config.json`. On Windows, look under `%USERPROFILE%\.config\workspace-explorer-dev\`. Keep this folder private using Windows access controls. Version 0.5.16 keeps tab rules and row breaks in `tabs/config.json` within that directory. Each file has up to 20 historical snapshots. Clearing all favorites preserves the previous shared settings in `before-clear.json`. Startup fills missing keys only. An intentionally empty list stays empty.

Before migrating from an older folder install, check the key and `source.reference` with `orca plugin list --json`. Updating `local.workspace-explorer` cannot migrate its Orca store to the new Dev key. Keep the old installation and backups, disable its panel, install Dev separately and check favorites and tabs after import. If you used the experimental `~/.config/workspace-explorer-local/` directory, keep its snapshots. Dev does not read that directory automatically.

To migrate to a fresh profile, copy both configuration files with their directory structure before starting the plugin with empty storage. Manual edits invalidate the checksums. See [security and retention](SECURITY.md).

**Optional macOS navigation.** To select an existing Floating chat, expand Threads in Orca's left sidebar and click the chat here. On first use you can enable **Open floating chats**. This lets the plugin read Orca accessibility controls, which may include chat text, and press the matching native Threads button. Orca may display the panel and mark the chat read. Turn it off in **Chat settings → Open floating chats**. Requires one visible Orca window and a unique live row with a matching title and agent. See [Security](SECURITY.md).

In **Display options** at the top right, enable **Show favorites in the main pane** to keep Favorites above Bots in the same scrolling pane. Turn it off to restore separate tabs.

Open **Chat settings** next to the lower search field to add, edit, hide or remove tabs. Select any number of sources and statuses. A chat must match at least one selected source and at least one selected status. The editor counts chats that match the tab rules, ignoring the search field. It flags incomplete results and updates when the chat list changes. **All** includes the floating workspace even when the **Floating chats** tab is hidden. The lower search stays in effect across tabs until cleared with Esc or the panel reloads.

Choose **Insert row break** and drag the divider before the first tab of the next row. Drag tabs across rows or use Alt + Up / Down on a settings handle. Empty rows appear during dragging. Each row has its own **…** menu. Tab rules, order, breaks, visibility and selection are saved locally and included in backups. Search text and navigation consent stay out of backups.

## Using the sidebar

The directory, conversation list and favorites share the same pictures. Local bots use their uploaded portrait, built-in mascot or emoji. A group and its topics show the first two members together. Project conversations inherit the project icon, including linked worktrees. Missing pictures use a colored initial or project monogram. Agent initials appear beside the details. No external icon requests are needed for Bot pictures.

| Action | Result |
| --- | --- |
| Drag the divider, or focus it and use ↑ or ↓ | Resize the two panes. Double-click or press Enter to reset to 60/40. |
| Click the double arrow next to the tabs or the filter | Collapse or reopen the main sections together, including Favorites when shown there. Nested folder states and the conversation filter stay intact. Clear search to use the button. |
| Click a section title or its double arrow | Fold the section or all its folders independently. |
| Switch between Main and Favorites | Keep the main tree and your personal folders separate while the conversation pane stays open. |
| Star an item or drag it to Favorites | Save a shortcut to a workspace, bot, room, topic or conversation. |
| Click a bot, bot folder or room count | Scope the bottom pane to that selection. Clear the filter with ×. |
| Click a project or workspace count | Inspect worktrees or session tabs in the bottom pane. A branch count includes the main checkout. `2/5` means two running among five sessions and terminals. |
| Use a row's arrow | Expand its children in place. Click the branch button beside search to collapse the upper branches. Click **Undo** to return to the previous expansion. |
| Open **Display options → Expandable items** | Choose separately for Bot conversations, group topics, project worktrees and sessions inside a worktree. Enabled items can expand above. Counts always show details below. |
| Hover a project row | The star and menu share the activity time slot. The count and expansion arrow stay in place. |
| Click a conversation | Request its original tab, terminal, room or bot chat when the host supports it. |

The lower pane orders visible conversations by recent activity. It counts the same conversation once across views. The source filters may overlap. A question mark means information is missing. A ≥ sign gives the confirmed minimum. Historical Threads entries, some paired-host chats and exact focus within a room can be unavailable. See [data sources and limitations](docs/sessions.md) (Chinese).

In the conversation pane, the spinning ring indicates active work. A blue dot marks an unread conversation. The timestamp stays visible beside the indicator when available. Hover for the full status or enter `Unread` in the lower search field to see only unread conversations in the feed.

## Organize favorites

A conversation star saves that conversation alone. Project, worktree and Bot stars save their respective shortcuts. Hover the star to see its scope. Renaming a conversation preserves its shortcut while its host and session ID remain the same.

Workspace marks use Orca’s sidebar status when available. Session rows use the native Agents list verdict and task title, with manual titles taking priority. Hover a workspace for the running agents and tasks. Monitoring and connected shells do not count as running conversations.

Open the **Favorites** tab or expand its section and use the folder-plus button to create a folder. Each folder has a menu for subfolders, rename, move and removal. Removing a folder promotes its contents to the parent.

Drag a shortcut or a folder onto a folder's center to nest it. Drop near the top or bottom edge to reorder, or on the root drop area to move out. You can drag conversations directly from the lower pane. A move button also offers full destination paths. Clear search to resume drag sorting.

New stars appear at the root until you move them. Folders and the active tab are stored locally. Moving a shortcut leaves projects, bots and files in their original locations.

## Development

Orca loads the TypeScript source directly. Generate the local SDK types before running the checks. Tested developer tools are [Node.js 24.14.1](https://nodejs.org/), [TypeScript 7.0.2](https://www.npmjs.com/package/typescript/v/7.0.2), [Playwright 1.66.0](https://www.npmjs.com/package/playwright/v/1.66.0), [esbuild 0.28.2](https://www.npmjs.com/package/esbuild/v/0.28.2), [Google Chrome 159.0.8154.113](https://www.google.com/chrome/), [Python 3.14.7](https://www.python.org/downloads/) and [Bun 1.3.11](https://bun.sh/). Use the CLI shipped with [Orca Desktop](https://orca.dev). For UI tests, provide the Node packages via your development environment or `NODE_PATH` and use the installed Chrome channel. Set `TSC` to the compiler executable for `scripts/check.sh`. [Asset provenance](THIRD_PARTY_NOTICES.md) lists the optional regeneration inputs.

```sh
orca plugin types . --json
scripts/check.sh
orca plugin validate . --json
orca plugin inspect . --json
orca plugin check . --json
```

- `node scripts/panel-smoke.cjs` uses Playwright, Chrome and esbuild with synthetic data. `scripts/screenshots.sh` rebuilds the artwork from the same fixture.
- `node scripts/panel-actions.cjs` drives the HTML panel and worker together. An isolated host records workspace, chat, room, tab and pane selections. The test covers keyboard navigation, stale targets, refused actions, favorites after refresh, project menus and launch controls. It cannot start a real agent or delete a worktree.
- `bun scripts/audit-floating.ts --caller-only` checks live accessibility matches for open Floating chats on macOS. It never clicks. Exit code 2 means there were no open chats.
- `bun scripts/audit-live.ts --local-only` checks the current route map against local inventory without activating any destination. Omit the flag to include paired hosts. Output contains counts only.
- `python3 scripts/source-archive.py` checks the release inputs and creates a standalone source ZIP in `dist/`. [Upstream tracking](docs/upstream.md) records the exact base and how to compare revisions.

## Credits and license

Workspace Explorer is an independent fork of [Orca Project Explorer v0.1.12](https://github.com/sbalyakin/orca-project-explorer/tree/7c96a0a9798de3dbf12daa9e586d56e6d1beb954) by [@sbalyakin](https://github.com/sbalyakin). Thank you for the original project tree, workspace actions and display controls. Workspace Explorer adds a split conversation view, multi-source session indexing, native bot folders and shared favorites.

The fork is maintained independently of the original author and the Orca team. The software is available under the [MIT License](LICENSE). The bundled font and icons retain their own licenses. Include [third-party notices](THIRD_PARTY_NOTICES.md) and the [license files](licenses/) with redistributions.
