import { GEIST_URL } from './font-data'

// Styled only from Orca's `--orca-*` theme variables, so a theme change needs no reload.
// Orca's own font (Geist) is bundled: the host does not pass `--font-sans` to panels.
export const CSS = `
@font-face { font-family: 'Geist'; src: url('${GEIST_URL}') format('woff2'); font-weight: 100 900; font-display: block; }
/* --panel-bg and --panel-accent come from index.html. */
* { box-sizing: border-box; }
html, body { height: 100%; margin: 0; }
body {
  display: flex; flex-direction: column;
  background: var(--panel-bg); color: var(--orca-foreground);
  font: 12px/1.4 var(--orca-font-sans, 'Geist', -apple-system, BlinkMacSystemFont, sans-serif); user-select: none; overflow: hidden;
  letter-spacing: 0.01em; -webkit-font-smoothing: antialiased; /* as Orca's body */
}
.toolbar { display: flex; gap: 4px; align-items: center; padding: 8px 8px 6px; }
/* Mirrors Orca's sidebar Search button: bg foreground/5, px-2 py-1.5, 13px medium, rounded-md (0.8 radius), icon 16px at foreground/30. */
.search-box {
  flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 6px 8px;
  background: color-mix(in srgb, var(--orca-foreground) 5%, transparent); border-radius: calc(var(--orca-radius) * 0.8);
  transition: background-color .15s;
}
.search-box:hover { background: color-mix(in srgb, var(--orca-foreground) 8%, transparent); }
.search-box:focus-within { box-shadow: inset 0 0 0 1px var(--orca-ring); }
.search-clear {
  display: grid; place-items: center; flex: none; width: 16px; height: 16px; margin: -2px -2px -2px 0; padding: 0;
  color: var(--orca-muted-foreground); background: none; border: 0; border-radius: 4px; cursor: pointer;
}
.search-clear:hover { color: var(--orca-foreground); background: color-mix(in srgb, var(--orca-foreground) 8%, transparent); }
.search-box .search-clear svg { width: 12px; height: 12px; color: inherit; }
.search-box svg { width: 16px; height: 16px; flex: none; color: color-mix(in srgb, var(--orca-foreground) 30%, transparent); }
.search, .conversation-search {
  flex: 1; min-width: 0; padding: 0; border: 0; outline: none; background: none; appearance: none;
  font-family: inherit; font-size: 13px; font-weight: 500; line-height: 1.25rem; letter-spacing: -0.025em;
  color: var(--orca-foreground);
}
.search::placeholder, .conversation-search::placeholder { color: color-mix(in srgb, var(--orca-foreground) 60%, transparent); opacity: 1; }
.search::-webkit-search-cancel-button, .conversation-search::-webkit-search-cancel-button { display: none; }
.tool {
  display: grid; place-items: center; width: 26px; height: 26px; padding: 0; flex: none;
  color: var(--orca-muted-foreground); background: none; border: 0; border-radius: var(--orca-radius); cursor: pointer;
}
.toolbar .tool:disabled { opacity:.4; cursor:default; }
.tool:hover { background: var(--panel-accent); color: var(--orca-accent-foreground); }
.tool svg { width: 15px; height: 15px; }
.header { display: flex; align-items: center; gap: 2px; padding: 2px 8px 2px 12px; min-height: 30px; }
/* Matches Orca's SidebarHeader: text-xs font-semibold text-muted-foreground/80. */
.header-title { color: color-mix(in oklab, var(--orca-muted-foreground) 80%, transparent); font-size: 12px; font-weight: 600; line-height: 16px; }
.header-fold { margin-left: 4px; opacity: .65; transition: opacity .12s; }
.header:hover .header-fold, .header-fold:focus-visible { opacity: 1; }
.header-actions { display: flex; gap: 2px; margin-left: auto; }
.explorer-split { flex: 1; display:flex; flex-direction:column; min-height:0; }
.upper-pane { display:flex;flex-direction:column; flex:var(--upper) 1 0; min-height:min(58px,30%); }
.upper-pane .scroll, .upper-pane .fav-tree { flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; }
.upper-nav { display:flex; align-items:center; margin:0 8px 3px; border-bottom:1px solid var(--orca-border); gap:4px; flex:none; }
.upper-pane.combined { display:block; overflow:auto; overscroll-behavior:contain; }
.upper-pane.combined > :is(.scroll, .fav-tree) { overflow:visible; }
.combined .fav-tree { padding-block:0 2px; }
.combined .favorite-empty { padding:4px 12px 8px; }
.favorites-header .drop-target { outline:1px solid var(--orca-ring); border-radius:4px; }
.upper-tabs { display:flex; align-items:center; gap:6px; min-width:0; }
.upper-tabs button { position:relative; display:flex; gap:5px; align-items:center; padding:0 7px; height:28px; border:none; font:inherit; font-weight:500; cursor:pointer; background:transparent; color:var(--orca-muted-foreground); white-space:nowrap; }
.upper-tabs button[aria-selected=true] { color:var(--orca-foreground); font-weight:600; }
.upper-tabs button[aria-selected=true]::after { content:''; position:absolute; bottom:-1px; left:3px; right:3px; height:2px; background:currentColor; border-radius:2px; }
.upper-tabs button svg { width:13px;height:13px; }
.upper-tabs button:hover,.bookmark-folder:hover { background:var(--panel-accent); color:var(--orca-accent-foreground); border-radius:5px; }
.upper-tabs .section-count,.bookmark-toggle .section-count { color:var(--orca-muted-foreground); font-size:11px; font-weight:400; font-variant-numeric:tabular-nums; }
.upper-tools { display:flex; margin-left:auto; }
.upper-tools .tool { width:24px; height:23px; }
.upper-tools .tool:disabled { cursor:default; opacity:.32; }
.upper-tools .tool svg { width:14px; height:14px; }
.bookmark-block { position:relative; padding-left:min(calc(var(--nest)*15px),30%); }
.bookmark-block.nested::before { content:"";position:absolute; left:calc(min(calc(var(--nest)*15px),30%) - 1px); top:0; bottom:0; width:1px; background:var(--orca-border); }
.bookmark-folder { display:flex; align-items:center; margin:0 4px; height:var(--row-height); position:relative; min-width:0; }
.bookmark-toggle { min-width:0; flex:1; display:flex; gap:5px; height:100%; padding:0 4px; align-items:center; background:none; border:none; font:inherit; font-size:13px; font-weight:550; color:inherit; cursor:pointer; }
.bookmark-toggle svg { width:14px;height:14px;flex:none;color:var(--orca-muted-foreground); }
.bookmark-toggle svg:first-child { width:11px;height:11px; }
.bookmark-name { overflow:hidden;text-overflow:ellipsis;white-space:nowrap; }
.bookmark-folder .tool, .fav-tree .tool.bookmark-move { flex:none; width:19px; height:20px; opacity:0; }
.bookmark-folder .tool[hidden] { display:none; }
.bookmark-folder:is(:hover,:focus-within) .tool, .fav-tree :is(.row,.shortcut):is(:hover,:focus-within) .bookmark-move { opacity:1; }
.fav-tree .session-line .tool.bookmark-move { justify-content:center; color:var(--orca-muted-foreground); }
.bookmark-folder .tool svg, .tool.bookmark-move svg { width:13px; height:13px; }
.upper-tabs button:focus-visible, .bookmark-toggle:focus-visible, .bookmark-folder button:focus-visible { outline:1px solid var(--orca-ring); outline-offset:-1px; }
.bookmark-folder .bookmark-toggle:disabled { cursor:default; }
.bookmark-menu { max-height:calc(100vh - 30px); overflow:auto; }
.bookmark-menu .menu-item { overflow-wrap:anywhere; }
.favorite-empty { color:var(--orca-muted-foreground); font-size:12px; padding:16px 20px; display:flex; align-items:flex-start; gap:8px;line-height:1.6; }
.favorite-empty svg { flex:none;width:15px;height:15px;margin-top:2px; }
[data-bookmark] { position:relative; }
[data-bookmark].dragging { opacity:.45; }
[data-bookmark].bookmark-inside,.upper-tabs .drop-target { outline:1px solid var(--orca-ring); background:color-mix(in srgb,var(--orca-ring) 14%,transparent); }
[data-bookmark].bookmark-before::before,[data-bookmark].bookmark-after::after { position:absolute; content:""; left:4px;right:4px; height:2px; background:var(--orca-ring); border-radius:2px; z-index:3;pointer-events:none; }
.bookmark-before::before { top:0; }
.bookmark-after::after { bottom:0; }
.root-drop { display:none; }
.sorting .root-drop { display:block; position:sticky; bottom:0; z-index:3; border:1px dashed var(--orca-border); color:var(--orca-muted-foreground); background:var(--panel-bg);margin:4px 8px;padding:5px;text-align:center;border-radius:5px; }
.bookmark-inside .root-drop { border-color:var(--orca-ring);color:var(--orca-foreground); }
@media (max-width:270px) {
  .upper-tabs { gap:1px; }
  .upper-tabs button { padding:0 4px; }
  .upper-tabs button svg { display:none; }
}
.chats-pane { display:flex; flex-direction:column; min-height:min(86px,44%); flex:var(--lower) 1 0; }
.split-handle { position:relative; height:10px; flex:none; cursor:row-resize; touch-action:none; display:grid; place-items:center; }
.split-handle::before, .split-handle::after { content:''; position:absolute; background:var(--orca-border); width:100%; height:1px; }
.split-handle::after { width:30px; height:3px; border-radius:3px; background:var(--orca-muted-foreground); opacity:.6; }
.split-handle:is(:hover,:focus-visible,:active)::after { opacity:1; background:var(--orca-ring); }
.explorer-split[data-mode="main"] .upper-pane, .explorer-split[data-mode="chats"] .chats-pane { flex:1; }
.explorer-split[data-mode="main"] .chats-pane { flex:none; min-height:0; border-top:1px solid var(--orca-border); }
.explorer-split[data-mode="main"] :is(.session-nav,.session-list), .explorer-split:not([data-mode="both"]) .split-handle,
.explorer-split[data-mode="chats"] .upper-pane { display:none; }
.section-toggle {
  border:0; background:none; font-family:inherit; display:flex; gap:5px; align-items:center; cursor:pointer; min-width:0;
  color:var(--orca-muted-foreground); text-align:left;
}
.section-toggle { padding:0; min-height:24px; flex:1; }
.header:has(.section-toggle) { padding-left:8px; }
.section-toggle svg { width:13px; height:13px; flex:none; }
.header .tool { width:23px; height:23px; }
.header .tool:disabled { opacity:.22; cursor:default; }
.header .tool.header-fold:disabled { visibility:hidden; }
.header .section-count, .session-caption { font-size:11px; font-weight:400; color:var(--orca-muted-foreground); }
.section-toggle:enabled:hover { color:var(--orca-foreground); }
.directory.tree { padding-block:0; }
.directory-header .bot-sort { margin-left:auto; }
.session-line .entry-star { justify-content:center; width:18px; height:19px; color:var(--orca-muted-foreground); flex:none; opacity:0; }
.session-line:is(:hover,:focus-within) .entry-star, .entry-star[aria-pressed=true] { opacity:1; }
.session-line .entry-star svg { width:13px; height:13px; }
.session-line .entry-star[aria-pressed=true] svg { fill:currentColor; }
/* Favorite shortcuts share the project row's gutter, status column and icon slot. */
.fav-tree .entry-favorite { position:relative; padding-left:4px; }
.entry-favorite .session-gap { width:var(--row-pad); }
.fav-tree .entry-favorite .session-item { padding-left:0; gap:4px; }
.fav-tree .row[aria-level="1"] > .glyph,
.fav-tree .row[aria-level="1"] > .glyph > .project-badge,
.entry-favorite .session-icon > :is(.bot-face, .project-badge) { width:20px; height:20px; }
.entry-favorite.dragging { opacity:.4; }
.session-line .shortcut-count { flex:none; padding:0 4px; height:20px; font-size:11px; min-width:28px; justify-content:center; }
.session-line .shortcut-count[aria-pressed=true] { background:var(--panel-accent); }
.shortcut .session-title { font-weight:500; }
.shortcut .session-detail { flex:0 1 auto; max-width:38%; }
.shortcut .session-state { margin-left:0; }
.session-list .session-detail { flex:0 1 auto; max-width:33%; margin-left:auto; }
.session-list .session-detail + :is(.session-state,.session-ratio) { margin-left:2px; }
.session-list .thread-meta { display:inline-flex; align-items:center; flex:none; gap:6px; margin-left:auto; }
.session-list :is(.session-brand, .session-detail) + .thread-meta { margin-left:2px; }
.thread-meta .age { margin:0; color:var(--orca-muted-foreground); font-size:11px; }
.thread-mark { display:inline-grid; place-items:center; flex:none; width:12px; height:12px; }
.thread-mark .dot.unread { width:6px; height:6px; }
.thread-mark .permission-mark { transform:none; }
.thread-unread .session-title { font-weight:550; }
.session-list .session-line:has(.thread-meta):not(:has(.entry-star)) { padding-right:23px; }
.session-list .session-item .session-title { text-align:left; }
.session-list .session-gap { width:16px; }
.session-list .session-line { padding-left:min(calc(5px + var(--level) * 13px), 24%); }
.scroll.drop-remove {
  background: color-mix(in srgb, var(--orca-destructive) 5%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--orca-destructive) 45%, transparent);
}
.hidden-section { border-radius:8px; }
.hidden-section.drop-reveal { margin: 2px 4px 4px; border: 1px dashed color-mix(in srgb, var(--orca-border) 75%, transparent); }
.hidden-section.drop-target {
  background: color-mix(in srgb, var(--orca-ring) 12%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--orca-ring) 55%, transparent);
}
.hidden-header { gap: 5px; cursor: pointer; }
.hidden-header .section-count { font-size: 11px; }
.hidden-status { display: inline-flex; align-items: center; justify-content: center; margin-left: auto; width: 14px; height: 14px; }
.hidden-status:empty { display: none; }
.fav-tree, .hidden-tree { padding: 2px 0 0; }
.tree { padding: 1px 0 6px; outline: none; }
.toolbar { padding: 5px 8px 3px; }
.search-box { padding-block: 4px; }
.header { min-height: 24px; padding-block: 0; }
.header-title, .row .detail, .row .age { color: var(--orca-muted-foreground); }
.chats-header { flex:none; min-height:30px; }
.chat-controls { display:contents; }
.chats-header .section-toggle { flex:none; white-space:nowrap; }
.chats-header .search-box { gap:4px; padding:2px 6px; margin:0 4px; }
.chats-header .search-box svg { width:13px; height:13px; }
.conversation-search { font-size:12px; }
.chats-header .session-caption { margin-right:5px; }
@media (max-width:420px) { .chats-header .session-caption { display:none; } }
@media (max-width:290px) {
  .chats-header .section-toggle { gap:2px; font-size:11px; }
  .chats-header .search-box { margin:0 1px; padding-inline:3px; gap:2px; }
}
.session-nav {
  display:flex; flex-direction:column; margin:0 8px 3px; padding-block:2px; gap:2px;
  flex:none; max-height:max(28px, 48%); overflow-y:auto; border-bottom:1px solid var(--orca-border);
}
.conversation-row { flex:none; display:flex; align-items:center; gap:3px; min-width:0; }
.conversation-row.empty-row { display:none; }
.sorting .empty-row { display:flex; justify-content:center; height:23px; color:var(--orca-muted-foreground); border:1px dashed var(--orca-border); }
.session-nav .measure .session-tab { flex:none; width:max-content; }
.session-nav .conversation-row .session-tab { display:block; overflow:hidden; text-overflow:ellipsis; padding:0 6px; }
.session-nav .conversation-row .conversation-more { flex:0 0 23px; }
.conversation-more svg, .tab-config svg, .tab-action svg { width:14px; height:14px; flex:none; }
.tab-target { box-shadow:inset 0 0 0 1px var(--orca-ring); }
.popover:has(.conversation-overflow) { max-height:calc(100vh - 16px); overflow:auto; width:min(230px,100vw - 16px); }
.session-nav .session-scope { flex:none; }
.session-nav button, .session-line button, .session-count {
  display: inline-flex; align-items: center; gap: 4px; min-width: 0;
  color: inherit; font: inherit; border: 0; background: transparent; padding: 0;
  border-radius: 5px; cursor: pointer; white-space: nowrap;
}
.session-nav button { justify-content: center; height: 23px; flex: auto; font-size: 12px; font-weight: 500; }
.session-nav .section-count { font-size: 11px; font-variant-numeric: tabular-nums; }
.chats-header .session-retry { flex: 0 0 16px; font-weight: 700; color: var(--orca-destructive); }
.session-nav button[aria-pressed=true], .session-count[aria-pressed=true], .inline-toggle[aria-expanded=true] {
  background: color-mix(in srgb, var(--orca-foreground) 8%, transparent);
}
.session-nav button:enabled:hover, .session-line button:enabled:hover, .session-count:enabled:hover {
  color: var(--orca-accent-foreground); background: var(--panel-accent);
}
.session-nav button:focus-visible, .session-line button:focus-visible, .session-count:focus-visible {
  outline: 1px solid var(--orca-ring); outline-offset: -1px;
}
.session-nav button:disabled, .session-line button:disabled, .session-count:disabled { cursor: default; }
.session-list { flex:1; min-height:0; overflow:auto; }
.session-nav .session-scope { justify-content:space-between; padding:0 6px; background:var(--panel-accent); }
.session-scope svg { width:13px; height:13px; flex:none; }
.session-heading { display: block; margin: 4px 12px; color: var(--orca-muted-foreground); }
.session-branch { margin: 0 4px 0 min(calc(var(--indent) + 12px), 29%); border-left: 1px solid var(--orca-border); }
.session-line { display: flex; align-items: center; height: min(var(--row-height), 26px); padding: 0 5px 0 min(calc(4px + var(--level) * 13px), 24%); }
.session-line .session-toggle, .session-gap { display:inline-flex; align-items:center; flex: none; width: 16px; height: 20px; color: var(--orca-muted-foreground); }
.session-line .session-toggle { justify-content: center; }
.session-line .session-item { flex: 1; padding: 0 5px 0 2px; gap: 5px; height: 100%; }
.session-icon { display: inline-flex; flex: none; align-items:center; justify-content:center; width:20px; height:20px; color: var(--orca-muted-foreground); }
.session-brand { display:inline-flex; align-items:center; flex:none; color:var(--orca-muted-foreground); }
.session-brand .agent-icon { width:12px; height:12px; }
.session-list .session-brand { margin-left:auto; }
.session-list .session-brand + .session-detail { margin-left:0; }
.session-icon .bot-face { display:grid; place-items:center; width:19px; height:19px; border-radius:5px; font-size:11px; font-weight:600; line-height:1; overflow:hidden; background:var(--mark-bg-light); color:var(--mark-fg-light); }
html.dark .bot-face { background:var(--mark-bg-dark); color:var(--mark-fg-dark); }
.bot-face img { width:100%; height:100%; object-fit:cover; display:block; }
.bot-face.emoji { font-size:14px; }
.group-face { width:20px; height:20px; display:block; position:relative; }
.group-face .bot-face { position:absolute; width:13px; height:13px; border-radius:50%; font-size:8px; box-shadow:0 0 0 1px var(--panel-bg); }
.group-face .bot-face:first-child { top:0; right:0; }
.group-face .bot-face:nth-child(2) { bottom:0; left:0; }
.group-face .bot-face:only-child { top:1px; left:0; width:16px; height:16px; font-size:10px; }
.session-icon .group-face svg { position:absolute; bottom:0; right:0; width:11px; height:11px; color:var(--orca-foreground); background:var(--panel-bg); border-radius:50%; }
.session-icon svg, .session-icon .agent-icon { width: 14px; height: 14px; }
.agent-icon { flex:none; }
.row .inline-toggle, .session-line .inline-toggle {
  display:grid; place-items:center; flex:none; width:17px; height:20px; padding:0; margin-left:-2px;
  color:var(--orca-muted-foreground); border:0; border-radius:4px; background:none; cursor:pointer;
}
.inline-toggle:enabled:hover { background:var(--panel-accent); color:var(--orca-foreground); }
.inline-toggle:focus-visible { outline:1px solid var(--orca-ring); }
.inline-toggle:disabled { cursor:default; }
.inline-toggle svg, .session-toggle svg, .session-count svg { width: 11px; height: 11px; }
.session-title, .session-detail { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.session-title { font-size: 12px; }
.session-detail { font-size: 11px; color: var(--orca-muted-foreground); flex: 1 1 18%; text-align: left; }
.session-state, .session-ratio, .session-count {
  margin-left: auto; flex: none; color: var(--orca-muted-foreground); font-size: 11px; font-variant-numeric: tabular-nums;
}
.session-count { height: 20px; padding: 0 3px; gap: 2px; margin-right: 2px; }
.session-ratio.busy, .session-count.busy, .session-state.working { color: var(--spin); font-weight: 600; }
.session-state.blocked, .session-state.waiting, .session-state.failed { color: var(--orca-destructive); }
@media (max-width: 320px) {
  .row:has(.session-count) { padding-left: min(var(--row-pad), 30%) !important; overflow: hidden; }
  .session-branch { margin-left: min(calc(var(--indent) + 8px), 22%); }
  .session-line .session-item { gap: 3px; }
  .session-list .session-detail { max-width: 25%; flex-shrink: 3; }
  .session-list .session-brand + .session-detail { max-width: 21%; }
}
@media (prefers-reduced-motion: reduce) { .row .dot.working { animation: none; } }
.tree[data-density="compact"] { --row-height: 24px; }
.tree[data-density="comfort"] { --row-height: 28px; }
.tree[data-density="spacious"] { --row-height: 32px; }
.message { padding: 16px 12px; color: var(--orca-muted-foreground); }
.message.error { color: var(--orca-destructive); }
/* Rows are cards as in Orca's sidebar: 4px side margin, rounded-lg. GUTTER in layout.ts and this padding allow for the margin. */
.row {
  position: relative; display: flex; align-items: center; gap: 4px; height: var(--row-height); margin: 0 4px; padding-right: 4px;
  border-radius: 8px; cursor: pointer; white-space: nowrap;
}
/* Two states that must not look alike: hover (as Orca's sidebar rows) and the open workspace. */
.row:hover, .row.menu-target { background: color-mix(in srgb, var(--panel-accent) 55%, transparent); }
html.dark .row:hover, html.dark .row.menu-target { background: color-mix(in srgb, var(--orca-foreground) 3.5%, transparent); }
.row.dragging { opacity: 0.4; }
.drag-chip {
  position: fixed; top: -9999px; left: 0; display: inline-flex; align-items: center; gap: 6px;
  width: fit-content; max-width: 220px; padding: 4px 8px; border-radius: var(--orca-radius);
  background: var(--orca-popover); color: var(--orca-popover-foreground); border: 1px solid var(--orca-border);
  font: inherit; font-size: 13px; font-weight: 500; line-height: 16px; white-space: nowrap;
  pointer-events: none; transform: translateZ(0);
}
:is(.row,.entry-favorite).drop-before::before, :is(.row,.entry-favorite).drop-after::after {
  content: ''; position: absolute; left: var(--drop-line-left, var(--row-pad, 8px)); right: 8px; height: 2px; border-radius: 1px;
  background: var(--orca-ring); pointer-events: none; z-index: 2;
}
:is(.row,.entry-favorite).drop-before::before { top: -1px; }
:is(.row,.entry-favorite).drop-after::after { bottom: -1px; }
.row.drop-into { outline: 1.5px solid var(--orca-ring); background: color-mix(in srgb, var(--orca-ring) 10%, transparent); }
.row.drop-create-group .slot { display: none; }
.drop-hint {
  display: inline-flex; align-items: center; gap: 3px; flex: none; margin: 0 8px 0 4px; padding: 2px 6px;
  border-radius: var(--orca-radius); background: var(--orca-ring);
  font-size: 10px; line-height: 14px; font-weight: 500; color: var(--orca-primary-foreground); pointer-events: none;
}
.drop-hint svg { width: 12px; height: 12px; flex: none; }
/* Orca's active card (main.css, data-worktree-card-active='primary'): a 1px border in the theme's --worktree-sidebar-active-border
   over the --worktree-sidebar-active wash. Without those tokens Orca derives them from the text colour, as below. Twice, since
   the dark hover rule above is more specific and would otherwise win over the wash. */
.row.current {
  background: var(--panel-active, color-mix(in srgb, var(--orca-foreground) 8%, transparent));
  box-shadow: inset 0 0 0 1px var(--panel-active-border, color-mix(in srgb, var(--orca-border) 40%, transparent)), 0 1px 2px color-mix(in srgb, var(--orca-foreground) 4%, transparent);
}
html.dark .row.current {
  background: var(--panel-active, color-mix(in srgb, var(--orca-foreground) 10%, transparent));
  box-shadow: inset 0 0 0 1px var(--panel-active-border, color-mix(in srgb, var(--orca-foreground) 18%, var(--orca-border))), 0 1px 2px color-mix(in srgb, var(--orca-foreground) 3%, transparent);
}
/* Orca's project header label (SectionHeader.tsx): text-[13px] font-semibold leading-4, in the sidebar foreground. */
.row.group { font-size: 13px; font-weight: 600; line-height: 16px; }
/* Orca's workspace card title (WorktreeTitleInlineRename): text-[13px] leading-5, normal weight, semibold while unread. */
.row.workspace .label { font-size: 13px; line-height: 20px; font-weight: 400; }
.row.workspace.unread .label { font-weight: 600; }
.guide { position: absolute; top: 0; bottom: 0; width: 1px; pointer-events: none; }
.guide.visible { background: color-mix(in srgb, var(--orca-foreground) 22%, transparent); }
.guide.subtle { background: color-mix(in srgb, var(--orca-foreground) 8%, transparent); }
.twistie, .glyph { display: grid; place-items: center; flex: none; width: 16px; height: 16px; }
.twistie { color: var(--orca-muted-foreground); }
.twistie svg { width: 12px; height: 12px; transition: transform .1s; }
.twistie.open svg { transform: rotate(90deg); }
.glyph { color: var(--orca-muted-foreground); }
.glyph svg { width: 15px; height: 15px; }
.row.group .glyph { color: #737373; } /* Orca's default project badge colour (DEFAULT_REPO_BADGE_COLOR) */
/* A coloured user group's name: Orca's soft-mark foreground shade per theme, set inline by view.ts (group-color.ts). */
.label.group-colored { color: var(--group-name-light); }
html.dark .label.group-colored { color: var(--group-name-dark); }
.project-badge { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 16px; height: 16px; border-radius: 4px; overflow: hidden; }
.project-badge .project-icon { width: 14px; height: 14px; }
.project-badge .project-image { width: 100%; height: 100%; object-fit: contain; }
.project-badge .project-emoji { font-size: 11px; line-height: 1; }
.project-badge.project-letters { font-weight: 600; line-height: 1; border-radius: 22%; background: var(--mark-bg-light); color: var(--mark-fg-light); }
html.dark .project-badge.project-letters { background: var(--mark-bg-dark); color: var(--mark-fg-dark); }
.row-text { display: flex; align-items: baseline; gap: 4px; flex: 1; min-width: 0; }
.label { overflow: hidden; text-overflow: ellipsis; flex: 0 1 auto; min-width: 0; }
.detail { overflow: hidden; text-overflow: ellipsis; flex: 1 1 0; min-width: 0; font-size: 10px; line-height: 14px; color: color-mix(in srgb, var(--orca-muted-foreground) 65%, transparent); }
.spacer { flex: 1; }
/* Orca's card time (WorktreeCardSlot): text-3xs (10px, checked against the user's screenshot 2026-11-19), min-w-[22px], right-aligned; colour as the text after the name (.detail); it ends 16px inside the card. */
.age { flex: none; min-width: 22px; margin: 0 12px 0 4px; text-align: right; font-size: 10px; line-height: 14px; font-variant-numeric: tabular-nums; color: color-mix(in srgb, var(--orca-muted-foreground) 65%, transparent); } /* same colour as .detail */
/* Time and actions share a fixed footprint. Counts and toggles stay under the pointer. */
.slot { position:relative; display:flex; align-items:center; gap:2px; flex:none; }
.slot .age { position:absolute; right:0; margin:0; max-width:100%; overflow:hidden; pointer-events:none; }
.row:is(:hover,:focus-within,.menu-target) .slot .age { visibility:hidden; }
@media (max-width:320px) {
  .slot { gap:0; }
  .row .slot .tool { width:17px; }
}
/* Orca's --agent-question (orange-600, orange-500 in dark; not passed to plugins) on its MessageCircleQuestion glyph. */
.outcome-mark { width:12px; height:12px; color:var(--orca-muted-foreground); }
.outcome-mark.failed { color:var(--orca-destructive); }
.outcome-mark.unconfirmed, .session-state.unconfirmed { color:var(--spin); }
.permission-mark { width: 12px; height: 12px; transform: translateX(2px); color: oklch(64.6% 0.222 41.116); }
/* Orca's Activity glyph for a monitoring agent, in --agent-working-text like the spinner (--spin below). */
.monitoring-mark { width: 12px; height: 12px; color: var(--spin); }
html.dark .permission-mark { color: oklch(70.5% 0.213 47.604); }
.dot { width: 7px; height: 7px; border-radius: 50%; }
/* Orca's --unread (blue-500, blue-400 in dark) is not passed to plugins. */
.dot.unread { background: oklch(62.3% 0.214 259.815); }
html.dark .dot.unread { background: oklch(70.7% 0.165 254.624); }
/* Orca's AgentWorkingSpinner (1.4.300): a 25% track with a solid top arc, turning once a second, in --agent-working-text
   (amber-700, yellow-400 in dark; not passed to plugins). Its sidebar size is 8px with a 1.5px border. */
html { --spin: #b75000; }
html.dark { --spin: #fac800; }
.dot.working {
  box-sizing: border-box; width: 10px; height: 10px; background: none;
  border: 1.5px solid color-mix(in srgb, var(--spin) 25%, transparent); border-top-color: var(--spin);
  animation: spin 1s linear infinite;
}
@keyframes spin { to { transform: rotate(1turn); } }
/* Frozen, the ring is closed so it still reads as a mark (as Orca does, #9515). */
@media (prefers-reduced-motion: reduce) { .dot.working { animation: none; border-color: var(--spin); } }
/* Air between status sections; the first one sits at the top as it did. */
.row.section:not(:first-child) { margin-top: 10px; }
.section-count { flex: none; color: var(--orca-muted-foreground); font-weight: 400; }
.worktrees-mark { display: grid; place-items: center; flex: none; color: var(--orca-muted-foreground); }
.worktrees-mark svg { width: 13px; height: 13px; }
.status { position: absolute; top: 0; bottom: 0; display: grid; place-items: center; pointer-events: none; }
.fav, .more { width: 20px; height: 20px; visibility: hidden; }
.row:is(:hover,:focus-within,.menu-target) .slot .tool { visibility:visible; }
.fav svg, .more svg { width: 14px; height: 14px; }
.fav.active svg { fill: currentColor; }
/* Orca's tooltip (ui/tooltip.tsx): bg-foreground, text-background, rounded-md, text-xs, px-3 py-1.5, a 10px arrow. */
.tooltip {
  position: fixed; z-index: 90; width: fit-content; max-width: calc(100vw - 8px); padding: 6px 12px; pointer-events: none;
  background: var(--orca-foreground); color: var(--orca-background); border-radius: 6px;
  font-size: 12px; line-height: 16px; text-wrap: balance; animation: tooltip-in .12s ease-out;
}
.tooltip-arrow {
  position: absolute; width: 10px; height: 10px; margin-left: -5px; background: var(--orca-foreground);
  border-radius: 2px; transform: rotate(45deg);
}
.tooltip-arrow.below-bubble { bottom: -3px; }
.tooltip-arrow.above-bubble { top: -3px; }
.tooltip.rich {
  width: min(300px, calc(100vw - 16px)); padding: 10px 12px; text-wrap: initial;
  background: var(--orca-popover); color: var(--orca-popover-foreground);
  border: 1px solid rgb(0 0 0 / .07); border-radius: 10px;
  box-shadow: 0 1px 2px rgb(0 0 0 / .04), 0 8px 24px rgb(0 0 0 / .08);
}
html.dark .tooltip.rich { border-color: rgb(255 255 255 / .09); box-shadow: 0 12px 32px rgb(0 0 0 / .45); }
.tooltip.rich .tooltip-arrow { background: var(--orca-popover); border: 1px solid rgb(0 0 0 / .07); }
html.dark .tooltip.rich .tooltip-arrow { border-color: rgb(255 255 255 / .09); }
.tooltip.rich .tooltip-arrow.below-bubble { bottom: -5px; border-top: 0; border-left: 0; }
.tooltip.rich .tooltip-arrow.above-bubble { top: -5px; border-right: 0; border-bottom: 0; }
.tip-card { display: flex; flex-direction: column; gap: 4px; }
.tip-head { display: flex; align-items: center; gap: 6px; min-width: 0; }
.tip-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 600; line-height: 18px; }
.tip-meta { display: flex; align-items: center; gap: 5px; min-width: 0; color: var(--orca-muted-foreground); font-size: 11px; line-height: 15px; }
.tip-branch { display: inline-flex; align-items: center; gap: 3px; min-width: 0; flex: 0 1 auto; }
.tip-branch svg { flex: none; width: 11px; height: 11px; }
.tip-branch-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tip-dot { flex: none; opacity: .6; }
.tip-tabs { min-width:0; white-space:pre-line; overflow-wrap:anywhere; }
.tip-meta:has(.tip-tabs) { align-items:baseline; }
.tip-meta .tip-branch { max-width:42%; }
.tip-folder { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--orca-muted-foreground); font-size: 11px; line-height: 14px; opacity: .8; }
.tip-sep { height: 1px; margin: 4px -12px; background: rgb(0 0 0 / .07); }
html.dark .tip-sep { background: rgb(255 255 255 / .1); }
.tip-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 600; line-height: 16px; color: var(--orca-popover-foreground); }
.tip-message {
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 5; overflow: hidden;
  font-size: 12px; line-height: 16px; color: color-mix(in srgb, var(--orca-popover-foreground) 80%, transparent); overflow-wrap: anywhere;
}
.tip-time { color: var(--orca-muted-foreground); font-size: 11px; line-height: 14px; }
@keyframes tooltip-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .tooltip { animation: none; } }
.footer { display: flex; align-items: flex-start; gap: 6px; padding: 4px 10px; min-height: 22px; color: var(--orca-muted-foreground); }
.footer.error { color: var(--orca-destructive); }
.footer-text { flex: 1; min-width: 0; overflow-wrap: anywhere; user-select: text; }
.footer .tool { width: 16px; height: 16px; border-radius: 4px; }
.footer .tool svg { width: 12px; height: 12px; }
/* The menu follows Orca's new-tab menu: same sizes, radii and states, on the panel's own theme variables. */
.popover {
  position: fixed; z-index: 10; width: min(288px, calc(100vw - 16px)); min-width: 11rem; padding: 6px;
  background: var(--orca-popover); color: var(--orca-popover-foreground);
  border: 1px solid rgb(0 0 0 / .07); border-radius: 12px; font-size: 13px; line-height: 16px;
  box-shadow: 0 1px 2px rgb(0 0 0 / .04), 0 8px 24px rgb(0 0 0 / .08);
}
html.dark .popover { border-color: rgb(255 255 255 / .09); box-shadow: 0 12px 32px rgb(0 0 0 / .45); }
.popover.picker { padding: 0; overflow: hidden; display: flex; flex-direction: column; max-height: calc(100vh - 16px); }
.menu svg:not(.agent-icon) { stroke-width: 1.5; }
.omnibox { display: flex; align-items: center; height: 36px; margin: -4px -4px 0; padding: 0 12px; font-size: 12px; }
.omnibox-input {
  flex: 1; min-width: 0; height: 36px; padding: 0; color: var(--orca-foreground); font: inherit; font-size: 12px;
  background: transparent; border: 0; outline: none; user-select: text;
}
.omnibox-input::placeholder, .cmd-field::placeholder, .composer-input::placeholder { color: var(--orca-muted-foreground); }
.menu-separator { height: 1px; margin: 6px -6px; background: rgb(0 0 0 / .07); }
.menu-separator.flush { margin: 0 -6px 6px; }
html.dark .menu-separator { background: rgb(255 255 255 / .1); }
.icon-row { display: flex; gap: 2px; }
.icon-button {
  display: grid; place-items: center; flex: none; width: 36px; height: 28px; padding: 0; color: var(--orca-muted-foreground);
  background: none; border: 0; border-radius: 7px; outline: none; cursor: pointer;
}
.icon-button svg { width: 16px; height: 16px; }
.icon-button:hover, .icon-button:focus-visible { color: var(--orca-foreground); background: rgb(0 0 0 / .08); }
html.dark .icon-button:hover, html.dark .icon-button:focus-visible { background: rgb(255 255 255 / .14); }
.launch-row { display: flex; border-radius: 7px; }
.launch-row:hover, .launch-row:focus-within, .launch-row.open { color: var(--orca-accent-foreground); background: var(--orca-accent); }
.launch-main {
  display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; height: 36px; padding: 0 8px;
  color: var(--orca-foreground); font: inherit; font-weight: 500; text-align: left; background: none; border: 0;
  border-radius: 7px 0 0 7px; outline: none; cursor: pointer;
}
.launch-row:hover .launch-main, .launch-row:focus-within .launch-main, .launch-row.open .launch-main { color: var(--orca-accent-foreground); }
.launch-main .agent-icon { width: 14px; height: 14px; }
/* Mirrors Orca's menuItemVariants (ui/menu-item.ts): 26px row (py-[5px] px-2.5), rounded-md, 13px/16px normal, 15px muted icon, black/8 (white/14 dark) hover. */
.menu-item {
  display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 10px; color: var(--orca-foreground);
  font: inherit; font-weight: 400; text-align: left; background: none; border: 0; border-radius: 6px; outline: none; cursor: default;
}
.omnibox.after-field { margin-top: 0; }
.project-mark { display: grid; place-items: center; flex: none; width: 15px; height: 15px; }
.project-mark > * { max-width: 15px; max-height: 15px; }
.project-field .menu-item > svg:last-child { margin-left: auto; width: 14px; height: 14px; color: currentColor; opacity: .7; }
.launch-label.placeholder { color: var(--orca-muted-foreground); }
.menu.no-project .icon-row, .menu.no-project .agent-list { opacity: .4; pointer-events: none; }
.menu-item:hover, .menu-item:focus-visible { background: rgb(0 0 0 / .08); }
html.dark .menu-item:hover, html.dark .menu-item:focus-visible { background: rgb(255 255 255 / .14); }
.menu-item.open { background: rgb(0 0 0 / .08); }
html.dark .menu-item.open { background: rgb(255 255 255 / .14); }
.menu-item[aria-haspopup] > svg:last-child { width: 14px; height: 14px; }
/* The Move to group submenu: as wide as its group names, like Orca's submenus; the agent flyout keeps its fixed width. */
.popover.submenu { width: max-content; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); overflow-y: auto; }
.menu-item:disabled { opacity: .4; pointer-events: none; }
.menu-item svg { flex: none; width: 15px; height: 15px; color: var(--orca-muted-foreground); }
.menu-item.destructive { color: color-mix(in srgb, var(--orca-destructive) 78%, black); }
html.dark .menu-item.destructive { color: var(--orca-destructive); }
.menu-item.destructive svg { color: currentColor; }
.menu-item.destructive:hover, .menu-item.destructive:focus-visible { background: color-mix(in srgb, var(--orca-destructive) 10%, transparent); }
html.dark .menu-item.destructive:hover, html.dark .menu-item.destructive:focus-visible { background: color-mix(in srgb, var(--orca-destructive) 20%, transparent); }
.launch-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sort-radio { display: grid; place-items: center; flex: none; width: 12px; height: 12px; }
.sort-radio.on::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--orca-foreground); }
.sort-radio svg { width: 12px; height: 12px; }
.launch-segment {
  display: grid; place-items: center; flex: none; align-self: stretch; width: 36px; min-height: 24px; padding: 0; color: inherit;
  background: none; border: 0; border-left: 1px solid var(--orca-border); border-radius: 0 7px 7px 0; outline: none; cursor: pointer;
}
.launch-segment svg { width: 14px; height: 14px; }
/* Orca's "Workspace options" popover: a 16px title; the section label is MENU_LABEL_CLASS (px-2.5 pt-[5px] pb-[3px] text-2xs
   semibold muted); the segmented control is SidebarGroupByToggle (ToggleGroup outline, sm, h-6, text-[10px]) in a px-2 pt-0.5 pb-1 box. */
.popover:has(.options) { max-height:calc(100vh - 16px); overflow-y:auto; }
.popover:has(.conversation-settings) { width:min(360px,100vw - 16px); }
.conversation-settings { display:flex; flex-direction:column; gap:5px; padding:4px; font-size:12px; }
.tab-heading, .tab-buttons, .tab-config, .tab-summary, .tab-action { display:flex; align-items:center; gap:4px; }
.tab-heading { justify-content:space-between; }
.tab-heading strong, .tab-editor strong { font-size:15px; line-height:24px; padding-inline:3px; }
.tab-buttons { flex-wrap:wrap; }
.tab-note { color:var(--orca-muted-foreground); line-height:16px; font-size:11px; padding-inline:3px; overflow-wrap:anywhere; }
.tab-action, .tab-summary { background:none; font:inherit; color:inherit; border:0; border-radius:5px; cursor:pointer; }
.tab-action { padding:4px 7px; justify-content:center; border:1px solid var(--orca-border); min-height:25px; }
.tab-action:hover, .tab-summary:hover, .tab-config:hover { background:var(--panel-accent); }
.conversation-settings > .tab-buttons .tab-action { flex:1 0 auto; }
@media(max-width:310px) {
  .conversation-settings > .tab-buttons .tab-action { padding-inline:3px; }
  .conversation-settings .tab-summary small { white-space:normal; overflow-wrap:anywhere; }
}
.tab-action[aria-pressed=true], .save-tab { background:color-mix(in srgb,var(--orca-foreground) 13%,transparent); font-weight:600; border-color:var(--orca-muted-foreground); }
.tab-config { min-height:32px; border-radius:5px; }
.tab-config .tool { width:22px; height:23px; }
.tab-config .tool:disabled { opacity:.35; cursor:default; }
.tab-config .tab-grip { font-size:15px; cursor:grab; }
.tab-config .tab-grip:active { cursor:grabbing; }
.tab-summary { flex:1; min-width:0; padding:6px 2px; gap:7px; }
.tab-summary span, .tab-summary small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.tab-summary span { font-weight:500; max-width:50%; }
.tab-summary small { color:var(--orca-muted-foreground); margin-left:auto; font-size:11px; }
.tab-summary svg { color:var(--orca-muted-foreground); }
.tab-hidden .tab-summary { opacity:.55; }
.tab-break { color:var(--orca-muted-foreground); }
.tab-break span { display:flex; align-items:center; gap:6px; flex:1; }
.tab-break span::after { content:''; flex:1; border-top:1px dashed currentColor; opacity:.5; }
.tab-editor { display:flex; flex-direction:column; gap:8px; min-width:0; }
.tab-editor .edit-input { min-width:0; width:100%; border:1px solid var(--orca-input,var(--orca-border)); }
.tab-preview { padding:7px 3px 0; border-top:1px solid var(--orca-border); line-height:1.5; overflow-wrap:anywhere; }
.tab-preview .tab-note { padding:3px 0; }

.clear-chat-query { margin-left:6px; cursor:pointer; color:var(--orca-foreground); background:none; padding:2px; border:0; font:inherit; text-decoration:underline; }
.tab-actions { justify-content:flex-end; }
.tab-actions .remove-tab { color:var(--orca-destructive); margin-right:auto; }
.conversation-settings .options-toggle { padding:4px 2px; margin:0; }
@media(max-width:340px) {
  .tab-summary { display:grid; grid-template-columns:minmax(0,1fr) auto; text-align:left; gap:1px 4px; padding:3px 0; }
  .tab-summary span { max-width:none; }
  .tab-summary small { grid-row:2; margin-left:0; }
  .tab-summary svg { grid-row:1/3; grid-column:2; }
  .tab-config { gap:2px; }
  .tab-action { padding-inline:5px; }
}
.options-title { padding: 6px 8px 4px; font-size: 16px; font-weight: 600; line-height: 24px; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.options-subtitle { padding: 4px 10px 2px; font-size: 12px; font-weight: 600; line-height: 16px; color: var(--orca-foreground); }
.options-section { padding: 5px 10px 3px; color: var(--orca-muted-foreground); font-size: 11px; font-weight: 600; line-height: 16px; }
.options-group {
  display: flex; width: calc(100% - 16px); height: 24px; margin: 2px 8px 4px; border-radius: calc(var(--orca-radius) * 0.8);
  box-shadow: 0 1px 2px 0 rgb(0 0 0 / .05);
}
.segment {
  flex: 1 1 0; min-width: 0; height: 24px; padding: 0 4px; color: var(--orca-foreground); font: inherit; font-size: 10px; font-weight: 500;
  line-height: 20px; white-space: nowrap; background: transparent; border: 1px solid var(--orca-input); border-left-width: 0; border-radius: 0;
  outline: none; cursor: pointer; transition: color .15s, box-shadow .15s;
}
.segment:first-child { border-left-width: 1px; border-radius: calc(var(--orca-radius) * 0.8) 0 0 calc(var(--orca-radius) * 0.8); }
.segment:last-child { border-radius: 0 calc(var(--orca-radius) * 0.8) calc(var(--orca-radius) * 0.8) 0; }
.segment:hover { color: var(--orca-accent-foreground); background: var(--orca-accent); }
.segment:focus-visible { position: relative; z-index: 1; border-color: var(--orca-ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--orca-ring) 50%, transparent); }
.segment.on, .segment.on:hover { font-weight: 600; color: var(--orca-foreground); background: color-mix(in srgb, var(--orca-foreground) 10%, transparent); }
/* Mirrors Orca's FilterToggleRow + compact SwitchIndicator (FilterToggleRow.tsx, ui/switch.tsx). */
.options-toggle {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; margin-top: 6px; padding: 6px 8px;
  color: var(--orca-foreground); font: inherit; font-size: 12px; font-weight: 500; line-height: 16px; text-align: left;
  background: transparent; border: 0; border-radius: 5px; outline: none; cursor: pointer;
}
.expansion-options > button > svg { width:13px; height:13px; flex:none; color:var(--orca-muted-foreground); }
.expansion-options > button[aria-expanded=true] > svg { transform:rotate(90deg); }
.expansion-summary { font-size:10px; color:var(--orca-muted-foreground); margin-left:auto; white-space:nowrap; }
.expansion-body { margin:3px 7px 6px 14px; padding:1px 0 2px 8px; border-left:1px solid var(--orca-border); }
.expansion-note { font-size:11px; color:var(--orca-muted-foreground); line-height:16px; white-space:normal; padding:2px 6px 4px; }
.expansion-body .options-toggle { margin-top:0; padding:5px 6px; }
.toolbar .tool.restore-children { font:inherit; font-size:11px; font-weight:550; white-space:nowrap; background:var(--panel-accent); color:var(--orca-foreground); }
.options-toggle:hover { background: var(--orca-muted, var(--orca-accent)); }
.options-toggle:focus-visible { box-shadow: 0 0 0 1px var(--orca-ring); }
.options-toggle-main { display: inline-flex; align-items: center; gap: 8px; min-width:0; }
.options-toggle-label { white-space:normal; }
.conversation-settings .options-toggle-main { flex-wrap:wrap; gap:4px; }
.options-experimental { font-size:10px; line-height:14px; font-weight:500; color:var(--orca-muted-foreground); padding:0 4px; border:1px solid var(--orca-border); border-radius:4px; white-space:nowrap; }
.options-title + .options-toggle { margin-top:0; }
.options-toggle-icon { display: inline-flex; color: var(--orca-muted-foreground); }
.options-toggle-icon svg { width: 14px; height: 14px; }
.switch {
  position: relative; display: inline-flex; align-items: center; flex: none; width: 24px; height: 14px; padding: 2px; border-radius: 999px;
  background: color-mix(in srgb, var(--orca-muted-foreground) 30%, transparent); transition: background-color .15s;
}
.options-toggle.on .switch { background: var(--orca-primary, var(--orca-foreground)); }
.switch-thumb {
  display: block; width: 10px; height: 10px; border-radius: 50%;
  background: var(--orca-background); box-shadow: 0 1px 2px rgb(0 0 0 / .08); transition: transform .15s;
}
.options-toggle.on .switch-thumb { transform: translateX(10px); }
.menu-empty { padding: 5px 10px; opacity: .4; }
.edit-form { display: flex; flex-direction: column; gap: 8px; padding: 0 2px 2px; }
.edit-label { display: flex; flex-direction: column; gap: 4px; padding: 0 6px; color: var(--orca-muted-foreground); font-size: 11px; font-weight: 600; }
.edit-input {
  height: 32px; padding: 0 8px; color: var(--orca-foreground); font: inherit; font-size: 13px; font-weight: 400; user-select: text;
  background: transparent; border: 1px solid var(--orca-input); border-radius: 7px; outline: none;
}
.edit-input:focus-visible { border-color: var(--orca-ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--orca-ring) 50%, transparent); }
.confirm-text { padding: 0 8px; color: var(--orca-muted-foreground); font-size: 12px; line-height: 16px; }
.confirm-failure { max-height: 160px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.confirm-actions { display: flex; justify-content: flex-end; gap: 6px; padding: 4px 6px 2px; }
.btn.destructive, html.dark .btn.destructive { color: #fff; background: var(--orca-destructive); border-color: transparent; box-shadow: none; }
.btn.destructive:hover, html.dark .btn.destructive:hover { background: color-mix(in srgb, var(--orca-destructive) 90%, transparent); }
.edit-save { align-self: flex-end; margin: 0 6px 4px; }
.edit-save:disabled { opacity: .5; pointer-events: none; }
/* Group colour swatches, after Orca's RepositoryIconColorSection (gap-2, ring-2 ring-foreground ring-offset-2 when selected,
   hover:ring-1 muted-foreground) but round, and neutral a plain grey circle. */
.swatches { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 2px; }
.swatch {
  width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%; outline: none; cursor: pointer; transition: box-shadow .15s;
}
.swatch:hover { box-shadow: 0 0 0 2px var(--orca-popover), 0 0 0 3px var(--orca-muted-foreground); }
.swatch[aria-checked='true'] { box-shadow: 0 0 0 2px var(--orca-popover), 0 0 0 4px var(--orca-foreground); }
.swatch:focus-visible { box-shadow: 0 0 0 2px var(--orca-popover), 0 0 0 4px var(--orca-foreground), 0 0 0 7px color-mix(in srgb, var(--orca-ring) 50%, transparent); }
.setup { display: flex; flex-direction: column; width: 100%; min-height: 0; }
.cmd-input { display: flex; align-items: center; flex: none; height: 40px; padding: 0 10px; border-bottom: 1px solid var(--orca-border); }
.cmd-input svg { flex: none; width: 14px; height: 14px; margin-right: 8px; opacity: .5; }
.cmd-back {
  display: grid; place-items: center; flex: none; width: 24px; height: 24px; margin: 0 4px 0 -4px; padding: 0;
  color: var(--orca-muted-foreground); background: none; border: 0; border-radius: 6px; outline: none; cursor: pointer;
}
.cmd-back:hover, .cmd-back:focus-visible { color: var(--orca-foreground); background: color-mix(in srgb, var(--orca-foreground) 8%, transparent); }
.cmd-input .cmd-back svg { margin: 0; opacity: 1; }
.cmd-field {
  flex: 1; min-width: 0; height: 100%; padding: 0; color: inherit; font: inherit; font-size: 13px;
  background: transparent; border: 0; outline: none; user-select: text;
}
.cmd-list { flex: 0 1 auto; min-height: 0; max-height: 224px; padding: 4px; overflow: auto; }
.cmd-item { display: flex; align-items: center; gap: 8px; min-height: 30px; padding: 0 8px; border-radius: 6px; cursor: default; }
.cmd-item.active { background: color-mix(in srgb, var(--orca-foreground) 12%, var(--orca-popover)); }
html.dark .cmd-item.active { background: color-mix(in srgb, var(--orca-foreground) 8%, var(--orca-popover)); }
.cmd-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cmd-check { display: grid; place-items: center; flex: none; width: 14px; height: 14px; color: var(--orca-muted-foreground); }
.cmd-check svg { width: 14px; height: 14px; }
.setup-note { flex: none; padding: 6px 10px; color: var(--orca-muted-foreground); font-size: 12px; user-select: text; }
.setup-efforts {
  display: flex; flex-wrap: wrap; align-items: center; gap: 2px; flex: none; min-height: 36px; padding: 6px 10px;
  border-top: 1px solid var(--orca-border);
}
.seg {
  height: 24px; min-width: 24px; padding: 0 8px; color: var(--orca-muted-foreground); font: inherit; font-size: 12px; font-weight: 500;
  white-space: nowrap; background: transparent; border: 0; border-radius: 6px; outline: none; cursor: pointer;
}
.seg:hover, .seg:focus-visible { color: var(--orca-foreground); }
.seg.on { color: var(--orca-foreground); background: color-mix(in srgb, var(--orca-foreground) 12%, transparent); }
html.dark .seg.on { background: var(--orca-accent); }
.setup-prompt { flex: none; padding: 8px; }
.composer {
  padding: 6px; background: var(--orca-background); border: 1px solid color-mix(in srgb, var(--orca-foreground) 10%, transparent);
  border-radius: 12px; box-shadow: 0 1px 2px rgb(0 0 0 / .05);
}
html.dark .composer { background: color-mix(in srgb, var(--orca-foreground) 4%, transparent); }
.composer-input {
  display: block; width: 100%; min-height: 28px; max-height: calc(6 * 20px + 8px); padding: 4px 8px; overflow-y: auto; resize: none;
  color: inherit; font: inherit; font-size: 14px; line-height: 20px; background: transparent; border: 0; outline: none; user-select: text;
}
.setup-actions { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 8px; flex: none; padding: 0 8px 8px; }
.btn {
  display: flex; align-items: center; gap: 6px; min-width: 0; height: 32px; padding: 0 12px; color: var(--orca-foreground);
  font: inherit; font-size: 14px; font-weight: 500; line-height: 20px; white-space: nowrap; background: var(--orca-background);
  border: 1px solid var(--orca-border); border-radius: 6px; box-shadow: 0 1px 2px rgb(0 0 0 / .05); outline: none; cursor: pointer;
}
html.dark .btn { background: color-mix(in srgb, var(--orca-input) 30%, transparent); border-color: var(--orca-input); }
.btn:hover, html.dark .btn:hover { color: var(--orca-accent-foreground); background: var(--orca-accent); }
.btn:focus-visible { border-color: var(--orca-ring); box-shadow: 0 0 0 3px color-mix(in srgb, var(--orca-ring) 50%, transparent); }
.btn.primary, html.dark .btn.primary { color: var(--orca-primary-foreground); background: var(--orca-primary); border-color: transparent; box-shadow: none; }
.btn.primary:hover, html.dark .btn.primary:hover { color: var(--orca-primary-foreground); background: color-mix(in srgb, var(--orca-primary) 90%, transparent); }
.btn svg { flex: none; width: 16px; height: 16px; }
.btn-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; text-align: left; }
.keys { display: inline-flex; align-items: center; gap: 2px; flex: none; font-size: 11px; line-height: 1; opacity: .6; }
.keys svg { width: 12px; height: 12px; }
[hidden] { display: none !important; }
`
