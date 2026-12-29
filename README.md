# Workspace Explorer

[简体中文](README.zh-CN.md) · [Changelog](CHANGELOG.md) · [Security and privacy](SECURITY.md)

Browse projects above and recent conversations below in one resizable Orca sidebar. Star a worktree, a Bot or an individual chat, then organize those shortcuts in your own folders. The panel supports English and Simplified Chinese.

![Workspace Explorer 0.5.16 sample showing projects and conversations](images/cover.jpg)

## Install

**Workspace Explorer 0.5.17** is independently maintained. The images show synthetic data from 0.5.16. Group chats, Bot portraits and the full tab layout shown there are unavailable in 0.5.17.

Requires Orca Desktop 1.4.321 or later. macOS is the primary platform. Isolated tests ran on macOS with Orca 1.4.326. Windows and Linux have simulated coverage for paths, CLI lookup and selected fallbacks. Both still need desktop testing. The native workspace dialog is available only on macOS. In the commands below, use `orca-ide` on Linux. The `orca` command may start the GNOME screen reader.

**Review the [security notes](SECURITY.md) before approving the plugin.** Its trusted worker runs with your OS account's access. It uses the Orca CLI and configured paired hosts. Workspace actions can change or delete real worktrees. Agent prompts pass through process arguments. Keep secrets out of them. Agent initials are drawn locally. External project icon requests are separate and disabled by default.

### What the panel can open

Version 0.5.17 uses public Host APIs and the official Orca CLI. It does not read Orca’s internal runtime credential, connect to private IPC or query `profile-state.db`. Colors follow the panel theme. Earlier permissions for Floating navigation and private data are ignored. The external project icon option remains separate.

- A Bot chat click sends `orca bot chats open` for that chat ID on the original host. This can reopen a closed chat. **Requested** means Orca accepted the command. Check the selected chat in Orca.
- Local project conversations, including Bot-owned projects, open the known workspace. Select the original chat there. The plugin can focus a live local terminal by its handle. A paired terminal switch is reported as a request. Check the pane in Orca.
- The panel lists Floating chats returned by `orca agent list`. Open them in Orca’s Threads. Chat settings control tab layout and filters.
- The panel does not list file or browser tabs, group rooms or topics. It skips member sessions and uses initials and host folders instead of uploaded portraits and native Bot folders. Saved filters and favorite keys are preserved. A missing target appears unavailable. See [Security and privacy](SECURITY.md#inventory-and-navigation).

### Workspace creation

On macOS, **Create new workspace** asks before each use. Cancel to stay in the current workspace. **Allow once** lets the worker read `~/.orca/keybindings.json` and send the configured shortcut to the local app via `orca computer hotkey --environment local` using macOS Accessibility. The CLI response can include window text. The plugin discards it after checking delivery and requests no screenshot. A receipt confirms only the shortcut request. Check that the dialog opened before retrying. Use Orca directly on other systems.

When you start from a project menu, the plugin switches to that project before sending the shortcut. If the shortcut fails or you cancel in Orca’s own dialog, the plugin leaves that project selected. Review the project and branch before creating a workspace.

### From GitHub

Install the 0.5.17 tag from this repository.

```sh
orca plugin install qbosen/orca-workspace-explorer@v0.5.17
```

Check the repository and permissions in the CLI prompt before approving. Then select **Workspace Explorer** on the right or run `orca plugin open qbosen.workspace-explorer`.

### From a local folder

Use a checkout of `v0.5.17` or download the [0.5.17 source ZIP and checksum](https://github.com/qbosen/orca-workspace-explorer/releases/tag/v0.5.17), verify the checksum and extract the ZIP. In the directory containing `orca-plugin.json`, run the following commands.

```sh
orca plugin validate .
orca plugin install .
```

After approval, run `orca plugin open local.workspace-explorer`. To update this installation after changing the folder contents, run `orca plugin update local.workspace-explorer`.

GitHub and local installations have separate Orca stores but share [backups](#local-preferences) in the same Orca profile. Keep only one active. Use `orca plugin list` to check the installed key.

## Interface language

Open **Display options → Language** at the top right and select **中文** or **English**. In Chinese, use **显示设置 → 界面语言**. The first visit follows Orca’s language. A manual choice takes effect immediately and is saved in the local backup. Project, conversation, Bot and folder names stay as entered. External tools may report errors in their own language.

## Local preferences

Workspace Explorer uses Orca's own store for normal operation. With no saved settings or backup it starts with compact rows, a 60/40 split, Bots grouped by paired host and empty favorites.

The worker saves shared preferences under `~/.config/workspace-explorer/<profile>/config.json`. Since 0.5.16 it keeps tab rules and row breaks in `tabs/config.json` within that directory. Each file has up to 20 historical snapshots. Clearing all favorites preserves the previous shared settings in `before-clear.json`. Startup fills missing keys only. An intentionally empty list stays empty.

Before upgrading or rolling back, disable the plugin and make a private copy of the entire backup directory.

**Rolling back to 0.5.16 restores the older access model.** That version reads Orca’s internal runtime credential, calls private IPC to change the active session or layout and reads the profile database for sidebar colors. It can send the macOS workspace shortcut without asking on every use. Review those permissions before installing an older tag.

Version 0.5.16 imports inline tab settings from development builds on startup. Let that migration finish before returning to the original 0.5.15 package. That package restores shared settings and ignores the separate tab folder. On upgrade, missing tab settings are restored from the folder.

To migrate to a fresh profile, copy both configuration files with their directory structure before starting the plugin with empty storage. Manual edits invalidate the checksums. See [security and retention](SECURITY.md).
In **Display options** at the top right, enable **Show favorites in the main pane** to keep Favorites above Bots in the same scrolling pane. Turn it off to restore separate tabs.

Open **Chat settings** next to the lower search field to add, edit, hide or remove tabs. Select any number of sources and statuses. A chat must match at least one selected source and at least one selected status. The editor counts chats that match the tab rules, ignoring the search field. It flags incomplete results and updates when the chat list changes. **All** includes the floating workspace even when the **Floating chats** tab is hidden. The lower search stays in effect across tabs until cleared with Esc or the panel reloads.

Choose **Insert row break** and drag the divider before the first tab of the next row. Drag tabs across rows or use Alt + Up / Down on a settings handle. Empty rows appear during dragging. Each row has its own **…** menu. Tab rules, order, breaks, visibility and selection are saved locally and included in backups. Search text and one-time shortcut consent stay out of backups.

## Using the sidebar

Local and paired Bots use colored initials. Paired Bots appear under their server name. Project conversations inherit their project’s icon, and Agent badges use locally drawn initials.

**Groups** and the **Groups and topics** switch remain visible for compatibility with saved layouts. The public inventory supplies no rooms or topics, so changing this switch cannot reveal them. **Sessions and tabs** shows listed sessions and terminal panes only.

| Action | Result |
| --- | --- |
| Drag the divider, or focus it and use ↑ or ↓ | Resize the two panes. Double-click or press Enter to reset to 60/40. |
| Click the double arrow next to the tabs or the filter | Collapse or reopen the main sections together, including Favorites when shown there. Nested folder states and the conversation filter stay intact. Clear search to use the button. |
| Click a section title or its double arrow | Fold the section or all its folders independently. |
| Switch between Main and Favorites | Keep the main tree and your personal folders separate while the conversation pane stays open. |
| Star an item or drag it to Favorites | Save a shortcut to a workspace, Bot or conversation. |
| Click a Bot or server count | Filter the bottom pane. Clear the filter with ×. |
| Click a project or workspace count | Inspect worktrees, sessions and terminal splits. A project count includes the main checkout. `2/5` means two running among five listed sessions and terminals. |
| Use a row's arrow | Expand its children in place. Click the branch button beside search to collapse the upper branches. Click **Undo** to return to the previous expansion. |
| Open **Display options → Expandable items** | Choose separately for Bot conversations, project worktrees and sessions inside a worktree. Enabled items can expand above. Counts always show details below. |
| Hover a project row | The star and menu share the activity time slot. The count and expansion arrow stay in place. |
| Click a conversation | Request a Bot chat, focus a connected local terminal or open a known local workspace and choose the original conversation there. |

Hover over a row for its destination. A workspace switch leaves tab selection to Orca. Chats without a tab do not start a new session. Favorites follow the same rules.

The lower pane orders visible conversations by recent activity. It counts the same conversation once across views. The source filters may overlap. A question mark means information is missing. A ≥ sign gives the confirmed minimum. Historical Threads entries and some paired-host chats may be unavailable. See [data sources and limitations](docs/sessions.md) (Chinese).

In the conversation pane, the spinning ring indicates active work. A blue dot marks an unread conversation. The timestamp stays visible beside the indicator when available. Hover for the full status or enter `Unread` in the lower search field to see only unread conversations in the feed.

## Organize favorites

A conversation star saves that conversation alone. Project, worktree and Bot stars save their respective shortcuts. Hover the star to see its scope. Renaming a conversation preserves its shortcut while its host and session ID remain the same. Older shortcuts keyed by a server name may appear unavailable after the switch to environment IDs. Their saved keys are retained.

Workspace marks use Orca’s sidebar status when available. Session rows use the native Agents list verdict and task title, with manual titles taking priority. Hover a workspace for the running agents and tasks. Monitoring and connected shells do not count as running conversations.

Open the **Favorites** tab or expand its section and use the folder-plus button to create a folder. Each folder has a menu for subfolders, rename, move and removal. Removing a folder promotes its contents to the parent.

Drag a shortcut or a folder onto a folder's center to nest it. Drop near the top or bottom edge to reorder, or on the root drop area to move out. You can drag conversations directly from the lower pane. A move button also offers full destination paths. Clear search to resume drag sorting.

New stars appear at the root until you move them. Folders and the active tab are stored locally. Moving a shortcut leaves projects, bots and files in their original locations.

## Development

Orca loads the TypeScript source directly. Generate the local SDK types before running the checks. Tested developer tools are [Node.js 24.14.1](https://nodejs.org/), [TypeScript 7.0.2](https://www.npmjs.com/package/typescript/v/7.0.2), [Playwright 1.66.0](https://www.npmjs.com/package/playwright/v/1.66.0), [esbuild 0.28.2](https://www.npmjs.com/package/esbuild/v/0.28.2), [Google Chrome 159.0.8154.113](https://www.google.com/chrome/) and [Python 3.14.7](https://www.python.org/downloads/). Use the CLI shipped with [Orca Desktop](https://orca.dev). For UI tests, provide the Node packages via your development environment or `NODE_PATH` and use the installed Chrome channel. Set `TSC` to the compiler executable for `scripts/check.sh`. [Asset provenance](THIRD_PARTY_NOTICES.md) lists the optional regeneration inputs.

```sh
orca plugin types . --json
scripts/check.sh
orca plugin validate . --json
orca plugin inspect . --json
orca plugin check . --json
```

- `node scripts/panel-smoke.cjs` uses Playwright, Chrome and esbuild with synthetic data. `scripts/screenshots.sh` rebuilds the artwork from the same fixture.
- `node scripts/panel-actions.cjs` tests the HTML panel and worker against synthetic CLI and Host API results. It checks requested Bot chats, terminal handles, workspace-only navigation, platform controls, failed actions, delayed replies and retained favorites.
- `python3 scripts/source-archive.py` checks the release inputs and creates a standalone source ZIP in `dist/`. [Upstream tracking](docs/upstream.md) records the exact base and how to compare revisions.

## Credits and license

Workspace Explorer is an independent fork of [Orca Project Explorer v0.1.12](https://github.com/sbalyakin/orca-project-explorer/tree/7c96a0a9798de3dbf12daa9e586d56e6d1beb954) by [@sbalyakin](https://github.com/sbalyakin). Thank you for the original project tree, workspace actions and display controls. Workspace Explorer adds a split conversation view, multi-source session indexing, paired-host folders and shared favorites.

The fork is maintained independently of the original author and the Orca team. The software is available under the [MIT License](LICENSE). The bundled font and icons retain their own licenses. Include [third-party notices](THIRD_PARTY_NOTICES.md) and the [license files](licenses/) with redistributions.
