# Display options

The gear window's settings and what each does. Rows and the checks for a changed tree are in `tree.md`. Moved here from `menu.md` on 2026-11-19; facts keep their dates. Nothing here is checked on the live panel unless it says so.

## Adding a setting

Add its key to `DisplayOptions`, a title to `SETTING_TITLES` (`display.ts`; the compiler asks for it), a `###` heading below whose text is the title in backticks (`docs.test.ts` fails without it), and make `parseDisplay` handle old stored values.

## Panel layout

### `Language`

Choose 中文 or English in Display options. The panel starts in Orca’s language when available. A manual selection takes effect immediately, survives restarts and is included in the local backup as `language:v1`. Project names, chat titles, bot names and saved folder names stay unchanged.

### `在主面板显示收藏`

Off by default. With `favoritesInMain:v1` enabled, the same favorites tree appears above Bots. All sections share the upper scroll area. The collapse-all button beside the filter also folds Favorites, leaving its folders intact. Turning the switch off restores the previously selected upper tab.

### `主面板展开选项`

Expand this section to choose which Bot conversations, project worktrees and workspace sessions can expand inline. All four switches start enabled. **Groups and topics** preserves a layout preference, but the public inventory has no rooms or topics to expand. **Sessions and tabs** includes listed chats and terminal panes. It omits file and browser tabs. Each available count opens its details below, even when its inline arrow is off. The local backup includes `inlineChildren:v1` with boolean fields `bots`, `groups`, `worktrees` and `sessions`. Earlier boolean values are applied to every field.

The branch button temporarily collapses open worktrees and sessions above, preserving folders and the lower pane. Click **恢复** to show those branches again. The panel keeps this temporary state in memory. Search disables both actions.

### Chat settings

Use the settings button beside the lower search field. Each tab has a stable ID, an optional custom name, sources, statuses and visibility. An empty selection means all. A conversation must match a selected source and a selected status. An unread running conversation appears once. Opening counts in the main pane temporarily replaces these tabs with a scope. Clearing the scope returns to the selected tab.

**Insert row break** appends a movable separator. Drag a separator or a tab in settings, or focus its handle and use Alt + Up / Down. Tabs can also move directly across visible rows. While dragging, empty rows accept drops. Each row has its own overflow menu, keeping its selected tab visible. Hiding or removing the selected tab selects the first remaining visible tab. The final visible tab cannot be hidden or removed. These edits preserve empty rows and the order of hidden tabs.

The plugin stores the ordered entries and active ID together under `conversationTabs:v1`. Since 0.5.16 the worker writes that key to a separate `tabs/config.json` to keep shared settings readable by the original 0.5.15 build. The editor updates its count on inventory refresh, ignores temporary search text and distinguishes unknown counts from an empty result. Old `showFloating:v1 = false` hides the initial Floating tab only. All still includes Floating chats returned by the CLI. The plugin keeps saved shortcuts and shows unavailable entries as placeholders. Use Orca’s Threads to open Floating chats. The lower search is temporary and independent of the main filter. Legacy navigation settings have no effect. Saved group filters remain available, but public inventories omit rooms and topics.

## External icons

The 加载外部项目图标 switch is off by default. It controls requests to selected GitHub and Google icon endpoints. See [network and cache behavior](../SECURITY.md).

## Local configuration

`createLocalConfig()` in [local-config.ts](../src/panel/local-config.ts) generates a fresh configuration from defaults. `loadLocalConfig()` requests the same plugin's saved preference keys through `orca.storage`. Missing or invalid fields fall back independently. A user change saves just the affected preference. Project caches, agent choices and font assets are separate from these settings.

## The window

The toolbar gear (to the right of the filter field, since options apply to both `Favorites` and `Projects`) opens a popover titled `Display options` (`src/panel/options-menu.ts`), drawn after Orca's "Workspace options". Not compared pixel by pixel. The user checked the `Title` mode live on 2026-11-18 and it works.

- Every setting is Orca's segmented control: `SidebarGroupByToggle.tsx` (`ToggleGroup` outline, `sm`, `h-6`, `text-[10px]`, selected `bg-foreground/10 font-semibold`) in a `px-2 pt-0.5 pb-1` box under a `MENU_LABEL_CLASS` label (`ui/menu-item.ts`, `text-2xs` = 11px per `assets/main.css`). Full names are the tooltip and `aria-label`. The window stays open after a pick, as Orca's does.
- A submenu design (one row with a value and a flyout) was tried and replaced at the user's request, so `menu.ts` has no flyout extension for it.
- Storage: `orca.storage` key `display:v1` (`parseDisplay`, `display.ts`); an unknown value gives the setting's default. Titles come from `SETTING_TITLES`.

### `Group by`

2026-11-18, user request; first section, `GroupMode`, stored as `group`, default `Folder`. Not checked on the live panel.

- `None`: flat list by name. `Folder`: the worker's tree. `Status`: sections `Permission`, `Unread`, `Working`, `Monitoring`, `Idle` by the strongest `Attention` in each project, empty ones hidden, projects by name.
- The panel regroups the worker's tree in `groupTree` (`grouping.ts`); the worker is untouched. Worktrees stay under their project in every mode.
- A section is a `group` node with `section: true`, drawn `title count chevron` (chevron right folded, down open; no folder mark, no status dot). Its folded state is in `collapsed` under `status:<level>`. 10px of margin separates sections.
- The filter never matches a section by its title (`filterNodes`), only the projects below it.
- In `None` and `Status` the folders above a project go into its tooltip (`folder`, set by `groupTree`).
- In `None` the list starts at 24 px, not 8 (`rowLayout(depth, flat)`, 2026-11-19, user report): projects sit at depth 0 with no folder above, and the 8 px gutter squeezed the status mark to 8 px at `left: 0`. `Folder` mode still has this at depth 0 for a folded top-level folder; not changed, nobody reported it. Checked by node test only, not on the live panel.
- `Folders` and `Tree guides` show only for `Folder`; guides are also forced off in the other modes.
- Board status (`todo`, `in-review`) is not used (see `host-data.md`, `Agent status`).

## Sort button

2026-11-19, user request: a separate header button (`ArrowUpDown`) to the left of `Display options` opens a compact `Sort by` menu (`buildSortMenu`, `options-menu.ts`), stored in `display:v1` as `sort` (`SortMode`, default `name`) and `sortDir` (`SortDirection`, default `asc` for `name`, `desc` for `recent` and `status`). Menu UI checked on the live panel 2026-11-19.

- Items `Name`, `Recent`, `Status`, `Manual`. Picking an inactive item applies its default direction; clicking an active directional item toggles `asc` / `desc` (`ArrowUp` / `ArrowDown` on the right) and keeps the menu open.
- `Name`: alphabetical by label (`Intl.Collator`), reversed in `desc`.
- `Recent`: by `activeAt` (`lastActivityAt`; max across a project's worktrees); rows without `activeAt` always stay last by `Name`, even in `asc`.
- `Status`: by strongest `Attention` (`permission` → `unread` → `working` → `monitoring` → `none`, reversed in `asc`), ties broken by `Recent` (`desc`), then `Name`.
- `Manual` (2026-11-19, user request): drag-and-drop project rows within their current container (folders stay above projects alphabetically; worktrees stay alphabetical; drop on worktree rows is ignored; dragging is disabled while a filter is active; in `Group by: None`, dragging a project into or out of a user group also works in every other sort mode without writing `manualOrder`). No direction arrow or toggle. Stored in `orca.storage` under `manualOrder:v1` as two buckets: `folder` for `Folder` grouping and `flat` shared by `None` and `Status`. Unseen projects fall to the end alphabetically; temporarily missing projects retain their saved positions. `Reset manual order` (with `ListX` icon) always appears under a separator in the `Sort by` menu, disabled when the current bucket has no saved order, and clears that bucket at once. Checked live by the user 2026-11-19 (the always-visible `Reset manual order` item not re-checked).
- In `Folder` mode, folders stay above projects in alphabetical order; projects inside each folder and linked worktrees inside each project are sorted by the active rule (except `Manual`, where linked worktrees stay alphabetical), while `primary` always stays first (user request 2026-11-24).

### `Details`

Segments `None`, `Branch` (default), `Title`, `Message`. Text for a workspace row only.

- `Title` and `Message` read the agents' words (checked 2026-11-18). The host's `agents.list` leaves out native chats, so `agents.text` (`src/titles.ts`) reads `orca agent list --json`, which has terminal agents and chats with `title`, `lastAssistantMessage` and `updatedAt`.
- Matching: its `worktreeId` is `<repo id>::<path>`; the path is matched to `workspace.list` rows (the panel's ids are `identity:...`) after `realPath` on both sides (`fs.realpath`, about 17 µs a call, measured 2026-11-18; symlinks such as `/tmp` -> `/private/tmp` are resolved; a folder that is gone keeps its path with trailing `/` removed by `normalizePath`). The symlink case has a node test with a real symlink; not checked on the live panel.
- Folder workspaces (2026-11-19, user report: `MMM1` showed no title): several can share one folder, e.g. `hacks` and `MMM1`. The CLI tells them apart only by a suffix: `worktreeId` is `<repo id>::<path>::workspace:<uuid>`, and the host id is the same string; both have `path` equal to the plain folder. So the key is the real path plus `::workspace:<uuid>` (`agentKey`, `workspaceSuffix` in `titles.ts`); matching by path alone gave `MMM1` nothing. Checked on the live `orca agent list` and `orca worktree list` 2026-11-19; the panel itself not re-checked.
- Which agent wins: the one that changed last. Terminal agents often have an empty reply and chats usually have one (CLI, 2026-11-18), so the title and the reply are each taken from the newest agent that has one.
- `Message` shows the reply as one line (`oneLine`: line breaks to spaces, `*` and backticks dropped, cut at 240 characters; the row's ellipsis does the rest). `oneLine` also drops real `*` characters (`2 * 3` shows as `2 3`); a known cosmetic limit.
- `Message` needs the CLI. Without it the worker falls back to `agents.list` per workspace, which has titles only, so the column is empty. Orca's plugin API has no "active tab" flag, so an idle shell tab gives nothing (not checked). Events `agent.status.changed` also set a title at once; the next `tree.load` replaces them.
- Workspace Explorer keeps this detail in memory. Mode changes invalidate pending reads. Only Message mode returns reply previews to the panel. The old `texts:v1` cache is left untouched.
- The names `loadTitles`, `titles`, `recordTitle`, `titleSeq` and `TITLES_MIN_MS` predate `Message` and cover both fields; renaming was left for later.

### `Folders`

2026-11-18, user request: what marks a group row. Segments `None`, `Arrows` (default), `Icons`, `Both` (`FolderMark`). It only touches group rows.

- A hidden chevron or icon leaves no cell (user request 2026-11-18), so the folder's name moves left: `Arrows` and `Icons` by one cell, `None` by two.
- The indent per level is 20 for folders and projects in every mode (`INDENT` in `layout.ts`, user 2026-11-18), with no extra pull for projects in `None` (a 12 px pull was tried and dropped by the user).
- Not checked: `Both`, `Arrows`, `Icons` on the live panel (see `Before you change it`).

### `Tree guides`

`none` (default), `subtle`, `visible`: a vertical line through the indent of each ancestor level (`.guide`, `pointer-events: none`). Read from code, not checked on the live panel.

- One line per ancestor level at `GUIDE_CENTER` (8 px) under that ancestor's first mark, so lines of touching rows join up (`layout.ts`).
- A nested row's status mark is centred on its parent's guide line, whether guides show or not.
- The 8 px assumes every ancestor has a 16 px mark cell. With `Folders: None` there is no cell, so the line may fall under empty space; open question.

### `Density`

`compact` / `comfort` (label `Normal`) / `spacious` set the row height through `--row-height` on `.tree[data-density]` in `src/panel/style.ts`: 24 / 28 / 32 px (2026-11-18). Workspace Explorer defaults to `compact` (24 px) and uses the locally saved density when present.

### `Show activity time`

The switch defaults to `show`. Activity time shares a fixed slot with the favorite and menu actions. Hovering a workspace reveals the actions in that slot. Hiding the time keeps the same space for actions, so the adjacent count and arrow never move on hover.
