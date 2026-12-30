# Workspace Explorer features by edition and platform

[简体中文](features.zh-CN.md) · [Choose and install an edition](../README.md#choose-an-edition)

**Community** means [0.5.17](https://github.com/qbosen/orca-workspace-explorer/tree/v0.5.17), the release from `official` listed in Orca’s community catalog. **Dev** covers the cross-platform changes on `develop` starting at `087dbd9`. This project maintains both editions independently of Orca. The last column identifies the native control, data source or plugin setting involved.

Read the edition column first. **Both** means each edition works as described in its own column. A specific platform condition takes precedence. For example, Dev on Windows can target the original project chat tab, but you still select Floating chats manually in Threads.

> Requires Orca Desktop 1.4.321 or later. The tables describe implementation. Tests used an isolated panel on macOS and simulated Windows and Linux environments. No platform has a complete live desktop focus check. Use the OS running the plugin worker, including the Windows column for WSL workspaces on Windows.

[Projects and worktrees](#projects-and-worktrees) · [Favorites and layout](#favorites-and-layout) · [Search and filters](#search-and-filters) · [Chats and bots](#chats-and-bots) · [Terminals and agents](#terminals-and-agents) · [Appearance and language](#appearance-and-language) · [Settings and access](#settings-and-access) · [Platforms and paths](#platforms-and-paths)

## Projects and worktrees

| Feature | Community 0.5.17 | Dev | Windows | Linux | macOS | Orca control or source |
| --- | --- | --- | --- | --- | --- | --- |
| Projects, main and linked worktrees | Yes | Yes | Both | Both | Both | Workspace sidebar |
| Group by folder, status or neither | Yes | Yes | Both | Both | Both | Paths and status |
| Create, color and dissolve project groups | Panel only | Panel only | Both | Both | Both | Panel setting |
| Sort by name, activity, status or drag order | Yes | Yes | Both | Both | Both | Panel setting |
| Hide and restore projects | Panel only | Panel only | Both | Both | Both | Separate host visibility |
| Open a workspace | Switch | Switch | Both | Both | Both | `workspace.open` |
| Rename a workspace | Renames in Orca | Renames in Orca | Both | Both | Both | `workspace.rename` |
| Mark read or unread | Yes | Yes | Both | Both | Both | `worktree set` |
| Remove a linked worktree or non-root folder workspace | Confirm first | Confirm first | Both | Both | Both | `worktree rm` |
| Show the native creation dialog | Ask each time | Send shortcut | Use Orca | Use Orca | Accessibility required | New workspace |

## Favorites and layout

| Feature | Community 0.5.17 | Dev | Windows | Linux | macOS | Orca control or source |
| --- | --- | --- | --- | --- | --- | --- |
| Star projects, groups, worktrees, bots and individual chats | Yes | Yes | Both | Both | Both | Plugin favorites |
| Star rooms and topics | Keep old keys only | Yes | Dev only | Dev only | Dev only | Groups |
| Nested folders, drag sorting and Move menu | Yes | Yes | Both | Both | Both | Plugin favorites |
| Deduplicate chats and retain missing targets | Yes | Yes | Both | Both | Both | Host and session IDs |
| Separate favorites tab or inline section | Switchable | Switchable | Both | Both | Both | Panel setting |
| Scroll panes independently, resize or reset | Yes | Yes | Both | Both | Both | Panel layout |
| Collapse or maximize the chat pane | Yes | Yes | Both | Both | Both | Panel layout |
| Expand children, collapse temporarily and restore | Yes | Yes | Both | Both | Both | Panel setting |

## Search and filters

| Feature | Community 0.5.17 | Dev | Windows | Linux | macOS | Orca control or source |
| --- | --- | --- | --- | --- | --- | --- |
| Search projects, branches, bots, chats and status | Yes | Yes | Both | Both | Both | Panel index |
| Search the lower pane and clear with Esc | Yes | Yes | Both | Both | Both | Panel index |
| Filter the lower pane by clicking a count | Yes | Yes | Both | Both | Both | Panel index |
| Merge recent chats by activity | Public inventory | Also native tabs | Both | Both | Both | Threads |
| Combine source and status filters with live counts | Yes | Yes | Both | Both | Both | Panel setting |
| Create, rename, hide or delete filter tabs | Yes | Yes | Both | Both | Both | Panel setting |
| Wrap, reorder by mouse or keyboard, open overflow menu | Yes | Yes | Both | Both | Both | Panel setting |
| Running, unread, minimum counts and missing data | Yes | Yes | Both | Both | Both | Workspace activity |
| Complete Threads archive in native order | No | No | No | No | No | Use Threads |

## Chats and bots

| Feature | Community 0.5.17 | Dev | Windows | Linux | macOS | Orca control or source |
| --- | --- | --- | --- | --- | --- | --- |
| Project chat | Workspace only | Target original tab | Dev targets tab | Dev targets tab | Dev targets tab | Chat tab |
| Bot-linked project chat | Known workspace only | Verify and target tab | Dev targets tab | Dev targets tab | Dev targets tab | Project chat tab |
| Open a favorite chat | Same limits by type | Same limits by type | Both | Both | Both | Original session |
| Recover a project chat with no tab | Manual | Request if eligible | Dev only | Dev only | Dev only | Chat history |
| File and browser tabs | Not listed | Target known tabs | Dev only | Dev only | Dev only | Editor and browser |
| Local terminals and split panes | Focus live handle | Handle or original pane | Both | Both | Both | Terminals and splits |
| Paired terminal | Request switch | Request switch | Both | Both | Both | `terminal switch` |
| Child agents and task status | Reported items | Reported items | Both | Both | Both | Agent activity |
| Local bot chat | Request open | Open and check tab | Both | Both | Both | Bot chats |
| Paired-host bot chat | Request on source host | Request on source host | Both | Both | Both | Paired device controls focus |
| Match bots to project tasks | Partial public links | Host and dispatch links | Both | Both | Both | Task ownership |
| Group bots | By host | Local folders and hosts | Both | Both | Both | Bot folders |
| Bot avatars | Initials | Local images, emoji or initials | Dev portraits | Dev portraits | Dev portraits | Bot profile |
| Group rooms, members and topics | Not listed | Open room, topic focus varies | Dev only | Dev only | Dev only | Group rooms |
| List and star Floating chats | Public inventory | Tabs and inventory | Both | Both | Both | Threads |
| Select an existing Floating chat | Manual | Optional Accessibility | Manual | Manual | Dev opt-in only | Threads |

## Terminals and agents

| Feature | Community 0.5.17 | Dev | Windows | Linux | macOS | Orca control or source |
| --- | --- | --- | --- | --- | --- | --- |
| Create and focus a terminal | Yes | Yes | Both | Both | Both | `terminal.create` / `terminal.focus` |
| Launch an agent in chat or a terminal | Yes | Yes | Both | Both | Both | `agent launch` |
| Supply a launch prompt | Optional, visible in process arguments | Optional, visible in process arguments | Both | Both | Both | `agent launch` |
| Model list, custom ID and reasoning effort | Agent dependent | Agent dependent | Both | Both | Both | `agent models` |
| Look up agents and models per workspace | Default environment | Windows only | Dev separates Windows and WSL caches | Default environment | Default environment | CLI `--worktree` |
| Launch a terminal from the prompt field | Yes | Yes | Ctrl+Enter | Ctrl+Enter | ⌘+Enter | Panel shortcut |

## Appearance and language

| Feature | Community 0.5.17 | Dev | Windows | Linux | macOS | Orca control or source |
| --- | --- | --- | --- | --- | --- | --- |
| Follow Orca or switch between English and Chinese | Yes | Yes | Both | Both | Both | `orca.locale` |
| Density, guides, folder markers and activity time | Adjustable | Adjustable | Both | Both | Both | Panel setting |
| Workspace details | Branch, title, message or none | Branch, title, message or none | Both | Both | Both | Inventory and preview |
| Light and dark themes and plugin fonts | Yes | Yes | Both | Both | Both | Theme and fonts |
| Match native sidebar colors | Panel theme | Read local theme | Panel theme | Panel theme | Dev reads theme database | Native sidebar |
| Project icons and fallback initials | Yes | Yes | Both | Both | Both | Project metadata |
| External project icons | Off by default | Off by default | Both | Both | Both | GitHub / Google |

## Settings and access

| Feature | Community 0.5.17 | Dev | Windows | Linux | macOS | Orca control or source |
| --- | --- | --- | --- | --- | --- | --- |
| Install and update source | Community catalog | Git branch or pinned commit | Both | Both | Both | `plugin install` |
| Declared capabilities | 5 | 5 | Both | Both | Both | Manifest |
| Save preferences and separate backups | `workspace-explorer` | `workspace-explorer-dev` | `%USERPROFILE%\.config` | `$HOME/.config` | `$HOME/.config` | Plugin storage and files |
| Settings, tab layout and recovery | Up to 20 each | Up to 20 each | Both | Both | Both | Local files |
| Import Community settings into Dev | Backup source | Preview and confirm | Community → Dev | Community → Dev | Community → Dev | Same profile |
| Import Dev settings into Community | No import action | No automatic sync | No | No | No | Plugin setting |
| Sync favorites or settings in the background | No | No | No | No | No | Plugin setting |
| Use internal credentials and connect directly | No | Yes | Dev only, local named pipe | Dev only, Unix socket | Dev only, Unix socket | Local runtime |

## Platforms and paths

| Feature | Community 0.5.17 | Dev | Windows | Linux | macOS | Orca control or source |
| --- | --- | --- | --- | --- | --- | --- |
| Desktop CLI | Host setting first | Host setting first | `orca.exe` | `orca-ide` | `orca` | `ORCA_CLI_COMMAND` |
| Search CLI directories | OS delimiter | Also quoted Windows paths | `Path` / `;` | `PATH` / `:` | `PATH` / `:` | `PATH` |
| Match project paths and titles | Drives and separators | Also extended paths | Drives, UNC, WSL | Case preserved | Case preserved | Workspace IDs unchanged |
| Launcher, profile and font paths | Active profile | Check local paths | Dev requires drive-qualified paths | Absolute paths | Absolute paths | Active profile |

## Limits and permissions

- **Identify your install.** Check `pluginKey` and `source.resolvedCommit` in `orca plugin list --json`. The catalog installs `qbosen.workspace-explorer`. Git Dev installs `qbosen.workspace-explorer-dev` and still reports 0.5.16. Dev commit `c892c61` lacks the Windows workspace lookups and updated launcher discovery described here. Install from the catalog or `develop`. The `main` branch retains older code.
- **Check the selected tab.** With “Workspace only”, select the tab yourself. A request can succeed while a paired device keeps its previous selection. Dev targets existing tabs through internal interfaces and needs valid IDs and a compatible host. Child tasks without their own target show status only.
- **Windows and Linux.** Check the launcher with `Get-Command orca.exe` in PowerShell or `command -v orca-ide` on Linux. Linux’s `orca` may run the GNOME screen reader. Windows Dev can display UNC projects but requires local drive paths for the launcher, profile and fonts. If agent discovery fails, you can still open a terminal. Reopen the menu to retry.
- **Access and privacy.** Both editions declare `workspace:read`, `workspace:write`, `terminal:send`, `agent:read` and `storage:own`. Workers run with the broader permissions of your OS account. Dev reads internal credentials and can activate tabs, restore sessions and change layouts. On macOS, optional Floating navigation can read window text and mark chats as read. External icons may reveal a repository owner, domain or IP to third parties. The panel receives the latest reply preview only in Message mode.
- **Back up before importing.** The import replaces the entire favorites list and folder layout. An empty list clears existing favorites. It skips permissions, preview mode, model choices, caches and chat content. Disk backups survive uninstall.

[Community guide](https://github.com/qbosen/orca-workspace-explorer/blob/v0.5.17/README.md) · [Community security](https://github.com/qbosen/orca-workspace-explorer/blob/v0.5.17/SECURITY.md) · [Dev guide](https://github.com/qbosen/orca-workspace-explorer/blob/develop/README.md) · [Dev security](https://github.com/qbosen/orca-workspace-explorer/blob/develop/SECURITY.md) · [Orca host API](https://github.com/stablyai/orca/blob/v1.4.327/docs/reference/plugin-host-api.md)
