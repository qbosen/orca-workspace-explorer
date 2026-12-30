// The panel: your projects as a folder tree, and a right-click menu to start a terminal or an
// agent in a workspace. Orca wraps this module in a page; there is no build step.
import { savePreference } from './save-preference'
import type {} from 'orca/frame'
import type { PlatformFeatures } from '../protocol'
import { CHANGED_FILES_NOTE, LAUNCH_FAILURE, THREADS_KEY, REMOTE_ICONS_KEY, isOpenable, isProjectFolder, type GroupNode, type InstalledAgent, type ModelCatalog, type ProjectTree, type SidebarLooks, type TreeNode, type WorkspaceNode } from '../types'
import { needsAgentText, pruneTitles, recordTitle, type DisplayOptions, type WorkspaceTexts } from './display'
import { agentLabel, defaultAgents, parseStoredAgents } from './agents'
import { agentIcon, icon, projectIcon, type IconName } from './icons'
import { readPluginFontCache, restorePluginFont, syncPluginFont } from './fontload'
import { buildLauncher, type LauncherChoice } from './launcher'
import { threadsConsent, buildDeleteConfirm, buildEditForm, buildGroupMenu, buildMainMenu, buildMoveToGroupMenu, buildRowMenu, closePopover, openPopover, type Popover } from './menu'
import { buildOptionsMenu, buildSortMenu, confirmImport } from './options-menu'
import { buildProjectPicker } from './project-picker'
import { groupTree } from './grouping'
import { NEUTRAL_GROUP_COLOR } from './group-color'
import { dropBand, dropLineDepth, isProjectRow, projectsDragOptions, resolveDropAction, showsCreateGroupHint, type DragSection, type DragSource, type DropAction, type DropTargetInfo } from './drag-drop'
import { rowLayout } from './layout'
import { addFavorite, buildFavoritesSection, canonicalKey, FAVORITES_SECTION_KEY, isFavoriteCopy, toggleFavorite } from './favorites'
import { FavoritePanel } from './favorite-panel'
import { language, notice, preferredLanguage, setLanguage, t, type Language } from './i18n'
import { createLocalConfig, loadLocalConfig, LANGUAGE_KEY, FAVORITES_IN_MAIN_KEY, INLINE_CHILDREN_KEY, COLLAPSED_KEY, DISPLAY_KEY, MANUAL_ORDER_KEY, FAVORITES_KEY, HIDDEN_KEY } from './local-config'
import {
  GROUPS_STORAGE_KEY,
  createGroup,
  editGroup,
  groupIdFromKey,
  groupKey,
  groupOfProject,
  isUserGroupKey,
  moveProjectToGroup,
  projectGroupMenu,
  removeProjectFromGroup,
  removeProjectFromGroupWithFavorites,
  replaceInManualOrder,
  syncGroupKeys,
  ungroup,
  unhideWithGroups,
  type UserGroup
} from './groups'
import { HIDDEN_SECTION_KEY, hiddenHeaderAttention, hideProject, isHiddenCopy, resolveReveal, splitSections } from './hidden'
import { manualOrderBucket, reorderProjects, type ManualOrder } from './manual-order'
import { MAIN_SECTIONS, mainSectionsCollapsed, toggleMainSections, allCollapsed, containerKeys, worktreeKeys, canRename, filterNodes, keepLooks, navigate, projectOf, projectsOf, toggleAllCollapsed, visibleRows, type NavKey, type Row } from './rows'
import { applyMonitoring, prunePanes, recordPane, workspaceIds, type PaneStates } from './monitoring'
import { lookFor, parseLooks } from './sidebar'
import { CSS } from './style'
import { SessionView } from './session-view'
import { SplitPane } from './split-pane'
import { shrinkImages } from './thumbs'
import { installTooltips, setTip } from './tooltip'
import { createStatusMark, refreshAges, renderMessage, renderRows } from './view'
import { WorkspaceSelection } from './workspace-selection'

/** Bump the version when `ProjectTree` changes shape, so an old cache is not drawn. */
const TREE_KEY = 'tree:v2' // v1 had no primary child under a project with worktrees
const SIDEBAR_KEY = 'sidebar:v1'
const INSTALLED_AGENTS_KEY = 'agents:v1'
const RELOAD_DEBOUNCE_MS = 300
const LOOK_RELOAD_MIN_MS = 5000

type State = {
  tree: ProjectTree | null
  treeSignature: string
  error: string | null
  collapsed: ReadonlySet<string>
  filter: string
  selectedKey: string | null
  menuKey: string | null
  agents: readonly InstalledAgent[]
  display: DisplayOptions
  manualOrder: ManualOrder
  favorites: readonly string[]
  hidden: readonly string[]
  groups: readonly UserGroup[]
}

let state: State = {
  tree: null,
  treeSignature: '',
  error: null,
  ...createLocalConfig().tree,
  filter: '',
  selectedKey: null,
  menuKey: null,
  agents: defaultAgents()
}
let rows: Row[] = []
let favoriteRows: Row[] = []
let pendingReveal: string | null = null
/** What each workspace's latest agent says; shown after the name when the options ask for it. */
const titles: WorkspaceTexts = new Map()

// ---------------------------------------------------------------- page

setLanguage(preferredLanguage(orca.locale))
const style = document.createElement('style')
style.textContent = CSS
document.head.appendChild(style)

const search = document.createElement('input')
search.className = 'search'
search.type = 'search'
const treeEl = document.createElement('div')
treeEl.className = 'tree'
treeEl.tabIndex = 0
treeEl.setAttribute('role', 'tree')
const footer = document.createElement('div')
footer.className = 'footer'
footer.setAttribute('role', 'status')
const footerText = document.createElement('span')
footerText.className = 'footer-text'
const footerClose = toolButton('close', 'Dismiss', () => clearFooter())
footer.append(footerText, footerClose)
// Shown only while there is a message, so an idle panel gives the tree its full height.
footer.hidden = true

function toolButton(name: IconName, label: string, onPress: () => void): HTMLButtonElement {
  const button = document.createElement('button')
  button.className = 'tool'
  button.type = 'button'
  setTip(button, label)
  button.setAttribute('aria-label', label)
  button.appendChild(icon(name))
  button.addEventListener('click', onPress)
  return button
}

/** One button for both directions; its label and icon name what a press will do (see `syncFoldButton`). */
const foldButton = toolButton('collapseAll', '收起所有项目文件夹', () => {
  setCollapsed(toggleAllCollapsed(projectsNodes(), state.collapsed))
})

/** The tree as drawn: the worker's folders, one list, or status sections, per the Group by and Sort by options. */
function activeDisplay(): DisplayOptions {
  return state.tree?.demoDisplay ? { ...state.display, ...state.tree.demoDisplay } : state.display
}

function shownNodes(nodes = sessions.projectTree(state.tree?.nodes ?? [])): TreeNode[] {
  const display = activeDisplay()
  const bucket = manualOrderBucket(display.group)
  return groupTree(nodes, display.group, display.sort, display.sortDir, state.manualOrder[bucket], state.groups)
}

function projectsNodes(): TreeNode[] {
  const raw = state.tree?.nodes ?? []
  const grouped = shownNodes()
  return splitSections(raw, grouped, [], state.hidden, state.groups).mainNodes
}

function syncFoldButton(nodes: readonly TreeNode[]): void {
  const expand = allCollapsed(nodes, state.collapsed)
  const label = t(expand ? '展开所有项目文件夹' : '收起所有项目文件夹')
  setTip(foldButton, label)
  foldButton.setAttribute('aria-label', label)
  foldButton.replaceChildren(icon(expand ? 'expandAll' : 'collapseAll'))
}

const toolbar = document.createElement('div')
toolbar.className = 'toolbar'
// The field is drawn like the left sidebar's Search button (`SidebarNav.tsx`): a Lucide magnifier inside.
const searchBox = document.createElement('label')
searchBox.className = 'search-box'
const searchIcon = icon('filter')
searchIcon.setAttribute('stroke-width', '1.75')
// The native cancel button is hidden by the stylesheet (it ignores the theme), so the field draws its own.
const clearButton = document.createElement('button')
clearButton.className = 'search-clear'
clearButton.type = 'button'
clearButton.hidden = true
clearButton.appendChild(icon('close'))
clearButton.addEventListener('click', () => {
  setFilter('')
  search.focus()
})
searchBox.append(searchIcon, search, clearButton)
const settingsButton = document.createElement('button')
settingsButton.className = 'tool'
settingsButton.type = 'button'
settingsButton.setAttribute('aria-haspopup', 'dialog')
settingsButton.appendChild(icon('settings'))
settingsButton.addEventListener('click', () => showOptions(settingsButton))
let inlineChildren = createLocalConfig().inlineChildren
let branchKeys: string[] = []
// Temporarily mask only previously open worktrees. Folder changes, lower-pane
// navigation and preference backups must never persist this temporary state.
let foldedChildren: { branches: Set<string>; items: string[] } | null = null
const collapseChildren = toolButton('branch', '收起工作树和子会话', () => {
  if (foldedChildren) {
    sessions.restoreInline(foldedChildren.items)
    foldedChildren = null
  } else {
    const branches = new Set(branchKeys.filter(key => !state.collapsed.has(key)))
    foldedChildren = { branches, items: sessions.collapseInline() }
  }
  render()
})
toolbar.append(searchBox, collapseChildren, settingsButton)

// The header under the filter, as Orca's sidebar header: the fold button appears only while the pointer is over it.
const header = document.createElement('div')
header.className = 'header'
const headerTitle = document.createElement('button')
headerTitle.type = 'button'
headerTitle.className = 'section-toggle header-title'
headerTitle.addEventListener('click', () => toggle(MAIN_SECTIONS.projects, state.collapsed.has(MAIN_SECTIONS.projects)))
foldButton.classList.add('header-fold')
const headerActions = document.createElement('div')
headerActions.className = 'header-actions'
// Sort opens the sort menu; `+` opens the create menu.
const headerButtons = new Map<HTMLButtonElement, string>()
for (const [name, label] of [['sort', 'Sort'], ['add', 'Create…']] as const) {
  const button = document.createElement('button')
  button.className = 'tool'
  button.type = 'button'
  button.setAttribute('aria-haspopup', 'menu')
  headerButtons.set(button, label)
  button.appendChild(icon(name))
  if (name === 'add') {
    button.addEventListener('click', () => showAddMenu(button))
  } else {
    button.addEventListener('click', () => showSortMenu(button))
  }
  headerActions.appendChild(button)
}
header.append(headerTitle, foldButton, headerActions)

const hiddenSectionEl = document.createElement('div')
hiddenSectionEl.className = 'hidden-section'
hiddenSectionEl.hidden = true
const hiddenHeader = document.createElement('div')
hiddenHeader.className = 'header hidden-header'
const hiddenTitle = document.createElement('span')
hiddenTitle.className = 'header-title'
const hiddenCount = document.createElement('span')
hiddenCount.className = 'section-count'
const hiddenChevron = document.createElement('span')
hiddenChevron.className = 'worktrees-mark'
const hiddenStatusEl = document.createElement('span')
hiddenStatusEl.className = 'hidden-status'
hiddenHeader.append(hiddenTitle, hiddenCount, hiddenChevron, hiddenStatusEl)
hiddenHeader.addEventListener('click', () => toggle(HIDDEN_SECTION_KEY, state.collapsed.has(HIDDEN_SECTION_KEY)))
const hiddenListEl = document.createElement('div')
hiddenListEl.className = 'tree hidden-tree'
hiddenListEl.setAttribute('role', 'tree')
hiddenSectionEl.append(hiddenHeader, hiddenListEl)

const scrollEl = document.createElement('div')
scrollEl.className = 'scroll'
const mainFoldButton = toolButton('collapseAll', '收起主面板全部分区', () => {
  setCollapsed(toggleMainSections(state.collapsed, library.inMain))
})
const library = new FavoritePanel(scrollEl, () => render(), flash, setFavorites, mainFoldButton, settingsButton, favoriteProjectDrop, () => {
  toggle(FAVORITES_SECTION_KEY, state.collapsed.has(FAVORITES_SECTION_KEY))
})
const split = new SplitPane(library.element, () => render(), flash)
let features: PlatformFeatures | undefined
let nativeThreads = false

function confirmThreads(key?: string): void {
  if (!features?.floatingThreads) return
  const dialog = threadsConsent(!!key, () => popover.close(), () => {
    popover.close()
    void run(async () => {
      await orca.storage.set(THREADS_KEY, true)
      nativeThreads = true
      if (key) await openSession(key)
    })
  })
  const popover = openRowMenu(null, 8, Math.max(8, window.innerHeight / 2 - 112), dialog)
}

const selection = new WorkspaceSelection(() => syncSelection(false))

async function openSession(key: string, source?: HTMLElement): Promise<void> {
  const favorite = !!source && library.list.contains(source)
  const id = sessions.workspaceFor(key)
  if (id) pendingReveal = null
  if (favorite) state = { ...state, selectedKey: null }
  try {
    const result = await selection.openSession(id, favorite, () => orca.plugin.request('sessions.open', { key }))
    if (!result.opened) {
      if (result.askThreads && features?.floatingThreads) confirmThreads(key)
      else if (result.notice) showFooter(notice(result.notice), false)
    }
  } finally {
    sessions.refreshSoon()
  }
}
const sessions = new SessionView(() => render(), (key, source) => void run(() => openSession(key, source)), split, toggleFavoriteKey, setCollapsed, flash, showRowMenu, {
  available: () => features?.floatingThreads === true,
  enabled: () => nativeThreads,
  toggle: (enabled) => {
    closePopover()
    if (enabled) confirmThreads()
    else void run(async () => {
      await orca.storage.set(THREADS_KEY, false)
      nativeThreads = false
    })
  }
})
library.watchSources(sessions.directory)
library.watchSources(sessions.list)
scrollEl.append(sessions.directory, header, treeEl, hiddenSectionEl)
document.body.append(toolbar, split.element, footer)
installTooltips()
// ---------------------------------------------------------------- state

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Each message under the tree gets a number, so a finished action clears only its own. */
let footerOwner = 0
/** The failed reload on screen, cleared by the next good one. */
let loadErrorOwner: number | null = null

function showFooter(text: string, isError: boolean): number {
  footerText.textContent = text
  footer.classList.toggle('error', isError)
  footer.hidden = text === ''
  loadErrorOwner = null
  return ++footerOwner
}

function clearFooter(owner = footerOwner): void {
  if (owner === footerOwner) showFooter('', false)
}

/** Shows a failure under the tree until it is dismissed or the next action starts; the tree itself stays as it was. */
function flash(error: unknown): number {
  return showFooter(notice(errorText(error)), true)
}

/** Runs a host request, saying what is going on under the tree while it takes. */
async function run(action: () => Promise<unknown>, pending = ''): Promise<void> {
  const owner = showFooter(pending, false)
  try {
    await action()
    clearFooter(owner)
  } catch (error: unknown) {
    if (owner === footerOwner) flash(error)
  }
}

type DragState = DragSource & { sourceEl: HTMLElement; revealedHidden: boolean }
type PendingDrop = { action: DropAction; rowEl: HTMLElement | null }
let dragState: DragState | null = null
let pendingDrop: PendingDrop | null = null
let renderDeferred = false
let deferredScrollToSelected = false

function render(scrollToSelected = false): void {
  if (dragState !== null || library.dragging) {
    renderDeferred = true
    if (scrollToSelected) deferredScrollToSelected = true
    return
  }
  renderDeferred = false
  deferredScrollToSelected = false
  const display = activeDisplay()
  const filtering = !state.tree?.demoDisplay && state.filter.trim() !== ''
  const activeFavorites = state.tree?.demoFavorites ?? state.favorites
  sessions.begin(state.filter, display.density, state.collapsed, activeFavorites, state.tree?.nodes ?? [], inlineChildren)
  const expandSections = mainSectionsCollapsed(state.collapsed, library.inMain)
  mainFoldButton.hidden = library.inMain && split.maximized
  const mainAction = t(expandSections ? '展开主面板全部分区' : '收起主面板全部分区')
  mainFoldButton.disabled = filtering
  mainFoldButton.setAttribute('aria-label', mainAction)
  setTip(mainFoldButton, filtering ? t('清空搜索后可折叠分区') : mainAction)
  mainFoldButton.replaceChildren(icon(expandSections ? 'expandAll' : 'collapseAll'))
  const projectsVisible = filtering || !state.collapsed.has(MAIN_SECTIONS.projects)
  headerTitle.setAttribute('aria-expanded', String(projectsVisible))
  headerTitle.replaceChildren(icon(projectsVisible ? 'chevronDown' : 'chevron'), t('项目'))
  headerTitle.disabled = filtering
  foldButton.disabled = filtering || !projectsVisible
  treeEl.hidden = !projectsVisible
  treeEl.dataset.density = display.density
  library.list.dataset.density = display.density
  hiddenListEl.dataset.density = display.density
  if (state.tree?.demoDisplay && search.value !== '') {
    search.value = ''
    clearButton.hidden = true
  }
  const projectNodes = sessions.projectTree(state.tree?.nodes ?? [])
  const grouped = shownNodes(projectNodes)
  const favoritesSet = new Set(activeFavorites)
  const needle = state.tree?.demoDisplay ? '' : state.filter.trim().toLowerCase()
  const favoritesDraggable = !filtering && !state.tree?.demoFavorites
  const hiddenDraggable = !filtering
  // Favorite shortcuts never remove the originals from the project tree.
  const { mainNodes, hiddenSection } = splitSections(projectNodes, grouped, [], state.hidden, state.groups)
  const favSection = buildFavoritesSection(mainNodes, activeFavorites, state.groups)
  branchKeys = inlineChildren.worktrees
    ? worktreeKeys([...mainNodes, ...(hiddenSection?.children ?? []), ...(favSection?.children ?? [])]) : []
  const visibleCollapsed = foldedChildren ? new Set([...state.collapsed, ...foldedChildren.branches]) : state.collapsed
  const childLabel = foldedChildren ? '恢复上次展开' : '收起工作树和子会话'
  collapseChildren.hidden = !Object.values(inlineChildren).some(Boolean) || split.maximized
  collapseChildren.disabled = filtering || (!foldedChildren && !sessions.hasInlineChildren && branchKeys.every(key => state.collapsed.has(key)))
  collapseChildren.setAttribute('aria-label', t(childLabel))
  collapseChildren.classList.toggle('restore-children', !!foldedChildren)
  collapseChildren.replaceChildren(foldedChildren ? t('恢复') : icon('branch'))
  setTip(collapseChildren, filtering ? t('清空搜索后可收起或恢复子项') : t('{0}，保留文件夹状态', t(childLabel)))
  const projects = new Map(favSection?.children.map(node => [canonicalKey(node.key), node]))
  favoriteRows = []
  library.sync(state.favorites)
  library.draw(activeFavorites, needle, (key, filter) => {
    const node = projects.get(key)
    if (!node) return sessions.favoriteShortcut(key, filter)
    const branch = visibleRows([node], visibleCollapsed, filter ? state.filter : '', sessions.match, inlineChildren.worktrees)
    if (!branch.length) return null
    const content = document.createElement('div')
    renderRows(content, branch, {
      ...state, detailMode: display.detail, folderMark: display.folders, guides: 'none',
      flat: true, showTime: display.time === 'show', draggable: false,
      favorites: favoritesSet, favoritesDraggable: false, hiddenDraggable: false, titles, sessions
    }, 'fav-row-' + favoriteRows.length)
    favoriteRows.push(...branch)
    return content
  }, Boolean(state.tree?.demoFavorites), state.collapsed.has(FAVORITES_SECTION_KEY))

  const hiddenNodes = hiddenSection ? (filtering ? filterNodes(hiddenSection.children, needle, sessions.match) : hiddenSection.children) : []
  let hiddenRows: Row[] = []
  if (projectsVisible && hiddenNodes.length > 0) {
    hiddenSectionEl.hidden = false
    const hiddenExpanded = filtering || !state.collapsed.has(HIDDEN_SECTION_KEY)
    hiddenCount.textContent = String(hiddenNodes.length)
    hiddenChevron.replaceChildren(icon(hiddenExpanded ? 'chevronDown' : 'chevron'))
    const headerAttention = hiddenHeaderAttention(hiddenSection, !hiddenExpanded)
    if (headerAttention !== 'none') hiddenStatusEl.replaceChildren(createStatusMark(headerAttention))
    else hiddenStatusEl.replaceChildren()
    hiddenListEl.hidden = !hiddenExpanded
    if (hiddenExpanded) {
      hiddenRows = visibleRows(hiddenNodes, filtering ? new Set() : visibleCollapsed, '', sessions.match, inlineChildren.worktrees)
      renderRows(
        hiddenListEl,
        hiddenRows,
        {
          ...state,
          detailMode: display.detail,
          folderMark: display.folders,
          guides: 'none',
          flat: true,
          showTime: display.time === 'show',
          draggable: false,
          favorites: favoritesSet,
          favoritesDraggable,
          hiddenDraggable,
          titles,
          sessions
        },
        'hidden-row'
      )
    } else {
      hiddenListEl.replaceChildren()
    }
  } else {
    hiddenSectionEl.hidden = true
    hiddenStatusEl.replaceChildren()
    hiddenListEl.replaceChildren()
  }

  syncFoldButton(mainNodes)
  foldButton.hidden = !containerKeys(mainNodes).length
  const treeRows = projectsVisible ? visibleRows(mainNodes, visibleCollapsed, state.filter, sessions.match, inlineChildren.worktrees) : []
  rows = library.selected ? favoriteRows : [...treeRows, ...hiddenRows]
  if (!state.tree) {
    renderMessage(treeEl, state.error ? t('Could not load projects: {0}',notice(state.error)) : t('Loading…'), state.error !== null)
  } else if (treeRows.length === 0) {
    renderMessage(
      treeEl,
      filtering
        ? hiddenRows.length > 0
          ? t('No other matching projects')
          : t('No matching projects')
        : hiddenSection ? t('All projects are hidden') : t('No projects yet')
    )
  } else {
    const dragOpts = projectsDragOptions(display.group, display.sort, filtering, Boolean(state.tree?.demoFavorites))
    renderRows(treeEl, treeRows, {
      ...state,
      detailMode: display.detail,
      folderMark: display.folders,
      guides: display.group === 'folder' ? display.guides : 'none',
      flat: display.group === 'none',
      showTime: display.time === 'show',
      draggable: dragOpts.manualReorder,
      favorites: favoritesSet,
      favoritesDraggable: dragOpts.favoritesEnabled,
      hiddenDraggable: Boolean(dragOpts.hiddenEnabled),
      groupsDraggable: Boolean(dragOpts.groupsEnabled),
      sessions,
      titles
    })
  }
  syncSelection(scrollToSelected)
  sessions.restoreFocus()
}

// Selection and the host's current workspace do not change row contents.
function selectRow(selectedKey: string | null, scroll = false): void {
  state = { ...state, selectedKey }
  syncSelection(scroll)
}

function syncSelection(scrollToSelected: boolean): void {
  treeEl.removeAttribute('aria-activedescendant')
  library.list.removeAttribute('aria-activedescendant')
  const highlightedId = selection.highlighted
  const owner = !inlineChildren.worktrees && highlightedId
    ? projectOf(state.tree?.nodes ?? [], highlightedId) : null
  for (const row of library.element.querySelectorAll<HTMLElement>('.row[data-key]')) {
    const activeProject = owner && row.dataset.key && canonicalKey(row.dataset.key) === owner.key
    row.classList.toggle('current', !!activeProject || row.dataset.workspaceId === highlightedId)
    const selected = row.dataset.key === state.selectedKey
    if (row.classList.contains('selected') !== selected) {
      row.classList.toggle('selected', selected)
      row.setAttribute('aria-selected', String(selected))
    }
  }
  const inFavorites = library.selected || (library.inMain && isFavoriteCopy(state.selectedKey ?? ''))
  const selected = (inFavorites ? library.list : scrollEl).querySelector('.row.selected')
  if (!selected) return
  const activeTree = inFavorites ? library.list : treeEl
  activeTree.setAttribute('aria-activedescendant', selected.id)
  if (scrollToSelected) selected.scrollIntoView({ block: 'nearest' })
}

function setFilter(filter: string): void {
  search.value = filter
  clearButton.hidden = filter === ''
  setState({ filter })
  library.element.scrollTop = library.list.scrollTop = scrollEl.scrollTop = 0
}

function setState(next: Partial<State>, scrollToSelected = false): void {
  state = { ...state, ...next }
  render(scrollToSelected)
}

function setCollapsed(collapsed: ReadonlySet<string>): void {
  setState({ collapsed })
  savePreference(COLLAPSED_KEY, [...collapsed]).catch(flash)
}

function toggle(key: string, expanded: boolean): void {
  foldedChildren?.branches.delete(key)
  const next = new Set(state.collapsed)
  if (expanded) next.delete(key)
  else next.add(key)
  setCollapsed(next)
}

/** Selects Orca's focused workspace and opens the folders above it, as an editor reveals a file. */
function reveal(workspaceId: string | null): void {
  if (!state.tree || !workspaceId) {
    pendingReveal = workspaceId
    return syncSelection(false)
  }
  const result = resolveReveal(
    state.tree.nodes,
    shownNodes(),
    library.selected ? (state.tree?.demoFavorites ?? state.favorites) : [],
    state.hidden,
    state.collapsed,
    state.selectedKey,
    workspaceId,
    state.groups
  )
  // A workspace that is not in the tree yet (just created) is revealed after the next load.
  pendingReveal = result.pendingReveal
  if (!inlineChildren.worktrees && result.found) {
    const owner = projectOf(state.tree.nodes, workspaceId)
    if (owner && isProjectFolder(owner)) {
      const parent = (isFavoriteCopy(result.selectedKey ?? '') ? 'fav:' : '') + owner.key
      // Revealing a worktree below must not reopen its saved upper branch.
      if (state.collapsed.has(parent)) result.collapsed.add(parent)
      if (rows.some(r => r.node.key === parent) || !isFavoriteCopy(parent)) result.selectedKey = parent
    }
  }
  // resolveReveal only removes folded ancestors.
  if (result.collapsed.size === state.collapsed.size) selectRow(result.selectedKey, result.found)
  else setState({ collapsed: result.collapsed, selectedKey: result.selectedKey }, result.found)
}

/** What the agent events say per pane; Orca's workspace list cannot tell "works" from "waits for background work". */
const panes: PaneStates = new Map()
let knownWorkspaceIds = new Set<string>()
let loadSeq = 0

const TITLES_MIN_MS = 3000
let titleSeq = 0
let titlesAt = 0
let titlesTimer: ReturnType<typeof setTimeout> | undefined
// In-memory only. Invalidate in-flight reads as soon as the detail mode changes.
function clearDetails(): void {
  clearTimeout(titlesTimer)
  titleSeq++
  titles.clear()
}

function loadTitles(now = false): void {
  clearTimeout(titlesTimer)
  const detail = activeDisplay().detail
  if (document.hidden || !needsAgentText(detail)) return
  const wait = titlesAt + TITLES_MIN_MS - Date.now()
  if (!now && wait > 0) {
    titlesTimer = setTimeout(() => loadTitles(), wait)
    return
  }
  titlesAt = Date.now()
  const seq = ++titleSeq
  orca.plugin.request('agents.text', { includeMessage: detail === 'message' }).then(
    (found) => {
      // A newer read has started; this answer may be older than what is on screen.
      if (seq !== titleSeq) return
      titles.clear()
      for (const [id, text] of Object.entries(found)) titles.set(id, text)
      render()
    },
    () => {
      // Keep the titles the events gave.
    }
  )
}

async function reload(): Promise<void> {
  const seq = ++loadSeq
  try {
    const { looksPending, ...loaded } = await orca.plugin.request('tree.load')
    if (seq !== loadSeq) return
    const ids = workspaceIds(loaded.nodes)
    prunePanes(panes, knownWorkspaceIds, ids)
    knownWorkspaceIds = ids
    pruneTitles(titles, ids)
    // A missing project may be offline. Never rewrite settings on a tree refresh.
    loadTitles()
    const tree = { ...loaded, nodes: applyMonitoring(loaded.nodes, panes) }
    await shrinkImages(tree.nodes)
    // A newer load has started; this answer may be older than what is on screen.
    if (seq !== loadSeq) return
    if (loadErrorOwner !== null) clearFooter(loadErrorOwner)
    // A worker just started has no icons yet; keep the ones on screen until `tree.changed`.
    if (looksPending) keepLooks(tree.nodes, state.tree?.nodes ?? [])
    const signature = JSON.stringify(tree.nodes)
    if (signature === state.treeSignature) return
    setState({ tree, treeSignature: signature, error: null })
    // The cache is optional: a tree past the 256 KiB storage limit is not kept, nor is an older one.
    if (!looksPending) orca.storage.set(TREE_KEY, tree).catch(() => {
      if (seq === loadSeq) void orca.storage.delete(TREE_KEY).catch(() => {})
    })
    if (pendingReveal) reveal(pendingReveal)
  } catch (error: unknown) {
    if (seq !== loadSeq) return
    if (state.tree) loadErrorOwner = flash(error)
    else setState({ error: errorText(error) })
  }
}

let reloadTimer: ReturnType<typeof setTimeout> | undefined
function reloadSoon(): void {
  clearTimeout(reloadTimer)
  if (!document.hidden) reloadTimer = setTimeout(() => void reload(), RELOAD_DEBOUNCE_MS)
}

// ---------------------------------------------------------------- actions

function rowFor(key: string | null | undefined): Row | undefined {
  if (!key) return
  const visible = library.inMain && isFavoriteCopy(key) ? favoriteRows : rows
  return visible.find((row) => row.node.key === key)
}

async function openWorkspace(workspaceId: string, favorite = false, selectedKey = state.selectedKey): Promise<void> {
  pendingReveal = null
  state = { ...state, selectedKey }
  await run(() => selection.openWorkspace(workspaceId, favorite,
    () => orca.plugin.request('workspace.open', { workspaceId })))
}

/** Pressing a row: open its workspace, or open/close a folder. */
function activate(row: Row): void {
  const node = row.node
  if (!inlineChildren.worktrees && node.kind === 'workspace' && isProjectFolder(node)) {
    selectRow(node.key)
    sessions.showWorkspace(node)
  } else if (isOpenable(node)) {
    void openWorkspace(node.workspaceId, isFavoriteCopy(node.key), node.key)
  } else {
    selectRow(node.key)
    toggle(node.key, !row.expanded)
  }
}

type LastChoice = { model?: string; effort?: string }
const lastKey = (agent: string): string => `last:${agent}`

/** The model and effort an agent was last launched with, to start the launcher on them again. */
async function loadLast(agent: string): Promise<LastChoice> {
  try {
    const stored = await orca.storage.get(lastKey(agent))
    if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) return {}
    const { model, effort } = stored as Record<string, unknown>
    return { ...(typeof model === 'string' ? { model } : {}), ...(typeof effort === 'string' ? { effort } : {}) }
  } catch {
    return {}
  }
}

/** How long the `Move to group` submenu stays open after the pointer enters another item of its menu. */
const SUBMENU_GRACE_MS = 250

/** Counts menus opened, so closing an older one (when a new one replaces it) does not unmark the new row. */
let menuCount = 0

/** The menu for a row, opened at a screen point: a project gets New tab / New workspace, a worktree New tab only, a user group its group menu. */
function showMenu(row: Row, x: number, y: number): void {
  const { node } = row
  if (node.kind === 'group' && node.userGroup) {
    showGroupMenu(node, x, y)
    return
  }
  if (node.kind !== 'workspace') return
  showRowMenu(node, x, y)
}

/** New tab opens the workspace menu in its place; New workspace (projects only) opens Orca's window. */
function showRowMenu(node: WorkspaceNode, x: number, y: number): void {
  const canGroup = isProjectRow(node) && !isHiddenCopy(node.key)
  const groupMenu = canGroup
    ? projectGroupMenu(
        state.groups.filter((group) => !state.hidden.includes(groupKey(group.id))),
        node.key,
        activeDisplay().group
      )
    : { showNewGroup: false, showRemoveFromGroup: false, moveToGroups: [] }
  let submenuCloseTimer = 0
  const menu = buildRowMenu({
    onNewTab: () => {
      popover.close()
      showWorkspaceMenu(node, x, y)
    },
    ...(groupMenu.showNewGroup
      ? {
          onNewGroup: () => {
            popover.close()
            showNewGroupForm(node, x, y)
          }
        }
      : {}),
    ...(groupMenu.showRemoveFromGroup
      ? {
          onRemoveFromGroup: () => {
            popover.close()
            removeProjectFromGroupKey(node.key)
          }
        }
      : {}),
    ...(groupMenu.moveToGroups.length > 0
      ? {
          moveToGroup: {
            onOpen: (anchor, byHover) => {
              window.clearTimeout(submenuCloseTimer)
              const open = popover.flyoutElement()
              if (open) {
                // Already open: a click, Enter or Right moves the keyboard into it.
                if (!byHover) open.querySelector<HTMLElement>('[data-autofocus]')?.focus()
                return
              }
              const submenu = (showBack: boolean): HTMLElement =>
                buildMoveToGroupMenu({
                  groups: groupMenu.moveToGroups.map((group) => ({ id: group.id, name: group.name })),
                  onPick: (groupId) => {
                    popover.close()
                    moveProjectToGroupId(node.key, groupId)
                  },
                  onBack: () => popover.closeFlyout(true),
                  showBack
                })
              const plain = submenu(false)
              const covers = popover.flyoutCovers(popover.measureFlyout(plain))
              // Over the menu it would hide the item under the pointer, so only a click or a key opens it then.
              if (byHover && covers) return
              anchor.classList.add('open')
              anchor.setAttribute('aria-expanded', 'true')
              popover.flyout(
                anchor,
                covers ? submenu(true) : plain,
                () => {
                  anchor.classList.remove('open')
                  anchor.setAttribute('aria-expanded', 'false')
                },
                { fit: true, focus: !byHover }
              )
            },
            onHoverOther: () => {
              window.clearTimeout(submenuCloseTimer)
              // A short grace, so a diagonal path from the item to the submenu across the next item keeps it open.
              submenuCloseTimer = window.setTimeout(() => {
                if (!popover.flyoutElement()?.matches(':hover')) popover.closeFlyout()
              }, SUBMENU_GRACE_MS)
            }
          }
        }
      : {}),
    ...(!isHiddenCopy(node.key)
      ? {
          favorite: {
            active: state.favorites.includes(canonicalKey(node.key)),
            onToggle: () => {
              popover.close()
              toggleFavoriteKey(node.key)
            }
          }
        }
      : {}),
    ...(isProjectRow(node)
      ? {
          hidden: {
            active: isHiddenCopy(node.key),
            onToggle: () => {
              popover.close()
              if (isHiddenCopy(node.key)) unhideProjectKey(node.key)
              else hideProjectKey(node.key)
            }
          }
        }
      : {}),
    ...(isOpenable(node)
      ? {
          markRead: {
            unread: Boolean(node.unread),
            onToggle: () => {
              popover.close()
              const next = !node.unread
              void run(
                () => orca.plugin.request('workspace.setUnread', { workspaceId: node.workspaceId, unread: next }),
                next ? t('Marking unread…') : t('Marking read…')
              ).then(reloadSoon)
            }
          }
        }
      : {}),
    ...(canRename(node)
      ? {
          onEdit: () => {
            popover.close()
            showEditDetails(node, x, y)
          },
          onDelete: () => {
            popover.close()
            showDeleteConfirm(node, x, y)
          }
        }
      : {}),
    ...(node.linked || !features?.workspaceDialog
      ? {}
      : {
          onNewWorkspace: () => {
            popover.close()
            void run(() => orca.plugin.request('worktree.new', { workspaceId: node.workspaceId }))
          }
        })
  })
  const popover = openRowMenu(node, x, y, menu, () => window.clearTimeout(submenuCloseTimer))
}

/** Menu for a user-made project group row: Edit, Ungroup all projects, Favorites, Hide/Unhide. */
function showGroupMenu(node: GroupNode, x: number, y: number): void {
  const groupId = groupIdFromKey(node.key)
  if (!groupId) return
  const hidden = isHiddenCopy(node.key)
  const menu = buildGroupMenu({
    onEdit: () => {
      popover.close()
      showEditGroupForm(node, groupId, x, y)
    },
    onUngroup: () => {
      popover.close()
      ungroupId(groupId)
    },
    ...(!hidden
      ? {
          favorite: {
            active: state.favorites.includes(canonicalKey(node.key)),
            onToggle: () => {
              popover.close()
              toggleFavoriteKey(node.key)
            }
          }
        }
      : {}),
    hidden: {
      active: hidden,
      onToggle: () => {
        popover.close()
        if (hidden) unhideProjectKey(node.key)
        else hideProjectKey(node.key)
      }
    }
  })
  const popover = openRowMenu(node, x, y, menu)
}

/** `New group from project` (and the create-group drop): a `New group` form with name and colour; saving creates a new group containing `node` (and optionally `secondProjectKey`). */
function showNewGroupForm(node: WorkspaceNode, x: number, y: number, secondProjectKey?: string): void {
  const form = buildEditForm({
    name: '',
    title: t('New group'),
    submitLabel: t('Create'),
    color: NEUTRAL_GROUP_COLOR,
    onSave: (name, color) => {
      popover.close()
      createGroupForProject(node.key, name, color, secondProjectKey)
    }
  })
  const popover = openRowMenu(node, x, y, form)
}

/** `Edit…` on a group row: name and colour; keeps the group id so Favorites, Hidden, manual order and collapsed state stay intact. */
function showEditGroupForm(node: GroupNode, groupId: string, x: number, y: number): void {
  const form = buildEditForm({
    name: node.label,
    title: t('Edit group'),
    color: state.groups.find((group) => group.id === groupId)?.color ?? NEUTRAL_GROUP_COLOR,
    onSave: (name, color) => {
      popover.close()
      editGroupId(groupId, name, color)
    }
  })
  const popover = openRowMenu(node, x, y, form)
}

/** `Edit Details…`: a name field in place of the row menu; saving renames the workspace and reloads the tree. */
function showEditDetails(node: WorkspaceNode, x: number, y: number): void {
  const form = buildEditForm({
    name: node.label,
    onSave: (name) => {
      popover.close()
      if (name === node.label) return
      void run(() => orca.plugin.request('workspace.rename', { workspaceId: node.workspaceId, name }), t('Renaming…')).then(reloadSoon)
    }
  })
  const popover = openRowMenu(node, x, y, form)
}

/**
 * Confirmation popover before deleting a linked worktree or non-root folder workspace. When a plain delete is refused
 * over changed files it opens again with the file list and Force Delete, as Orca's own toast does; Orca offers force
 * only for refusals it recognises, so any other error (timeout, not found) is just shown under the tree.
 */
function showDeleteConfirm(node: WorkspaceNode, x: number, y: number, failure?: string): void {
  const dialog = buildDeleteConfirm({
    name: node.label,
    failure: failure?.replace(CHANGED_FILES_NOTE, t(CHANGED_FILES_NOTE)),
    onCancel: () => popover.close(),
    onConfirm: () => {
      popover.close()
      const force = failure !== undefined
      const owner = showFooter(t('Deleting…'), false)
      orca.plugin.request('workspace.delete', { workspaceId: node.workspaceId, force }).then(
        () => {
          clearFooter(owner)
          reloadSoon()
        },
        (error: unknown) => {
          const text = errorText(error)
          if (force || !text.includes(CHANGED_FILES_NOTE)) {
            flash(error)
            // A failed --force may still have removed part of the workspace.
            if (force) reloadSoon()
            return
          }
          clearFooter(owner)
          // The host may prefix a worker error, so the dialog starts at the note.
          showDeleteConfirm(node, x, y, text.slice(text.indexOf(CHANGED_FILES_NOTE)))
        }
      )
    }
  })
  const popover = openRowMenu(node, x, y, dialog)
}

/** The `+` menu, under its button: a new workspace (Orca's window, which picks the project itself) or a new tab. */
function showAddMenu(anchor: HTMLElement): void {
  const box = anchor.getBoundingClientRect()
  const x = box.left
  const y = box.bottom + 2
  const menu = buildRowMenu({
    labels: { tab: t('Create new tab'), workspace: t('Create new workspace') },
    onNewTab: () => {
      popover.close()
      showWorkspaceMenu(null, x, y, true)
    },
    onNewWorkspace: features?.workspaceDialog ? () => {
      popover.close()
      void run(() => orca.plugin.request('worktree.new', {}))
    } : undefined
  })
  const popover = openRowMenu(null, x, y, menu)
}

/** Applies a display choice and saves it. */
function setDisplay(patch: Partial<DisplayOptions>): void {
  const display = { ...state.display, ...patch }
  if (display.detail !== state.display.detail) clearDetails()
  setState({ display })
  savePreference(DISPLAY_KEY, display).catch(flash)
}

/** Saves the manual project order for the current or updated buckets. */
function setManualOrder(manualOrder: ManualOrder): void {
  setState({ manualOrder })
  savePreference(MANUAL_ORDER_KEY, manualOrder).catch(flash)
}

function saveGroups(groups: readonly UserGroup[]): void {
  setState({ groups })
  savePreference(GROUPS_STORAGE_KEY, [...groups]).catch(flash)
}

function createGroupForProject(projectKey: string, name: string, color: string, secondProjectKey?: string): void {
  const keys = secondProjectKey ? [projectKey, secondProjectKey] : projectKey
  const created = createGroup(state.groups, name, keys, undefined, color)
  if (!created) return
  const nextFavorites = syncGroupKeys(state.favorites, created.groups)
  const favoritesChanged = nextFavorites.length !== state.favorites.length
  if (state.display.sort === 'manual' && state.display.group === 'none') {
    const visibleTopKeys = projectsNodes().map((node) => node.key)
    const replaced = replaceInManualOrder(state.manualOrder.flat, visibleTopKeys, canonicalKey(projectKey), groupKey(created.group.id))
    const nextFlat = secondProjectKey ? replaced.filter((key) => key !== canonicalKey(secondProjectKey)) : replaced
    const nextManualOrder = { ...state.manualOrder, flat: nextFlat }
    setState({
      groups: created.groups,
      manualOrder: nextManualOrder,
      ...(favoritesChanged ? { favorites: nextFavorites } : {})
    })
    savePreference(GROUPS_STORAGE_KEY, created.groups).catch(flash)
    savePreference(MANUAL_ORDER_KEY, nextManualOrder).catch(flash)
    if (favoritesChanged) savePreference(FAVORITES_KEY, nextFavorites).catch(flash)
    return
  }
  if (favoritesChanged) {
    setState({ groups: created.groups, favorites: nextFavorites })
    savePreference(GROUPS_STORAGE_KEY, created.groups).catch(flash)
    savePreference(FAVORITES_KEY, nextFavorites).catch(flash)
    return
  }
  saveGroups(created.groups)
}

function moveProjectToGroupId(projectKey: string, groupId: string): void {
  const nextGroups = moveProjectToGroup(state.groups, projectKey, groupId)
  const nextFavorites = syncGroupKeys(state.favorites, nextGroups)
  if (nextFavorites.length !== state.favorites.length) {
    setState({ groups: nextGroups, favorites: nextFavorites })
    savePreference(GROUPS_STORAGE_KEY, nextGroups).catch(flash)
    savePreference(FAVORITES_KEY, nextFavorites).catch(flash)
    return
  }
  saveGroups(nextGroups)
}

function removeProjectFromGroupKey(projectKey: string): void {
  const next = removeProjectFromGroupWithFavorites(state.groups, state.favorites, projectKey)
  if (next.favoritesChanged) {
    setState({ groups: next.groups, favorites: next.favorites })
    savePreference(GROUPS_STORAGE_KEY, next.groups).catch(flash)
    savePreference(FAVORITES_KEY, next.favorites).catch(flash)
    return
  }
  saveGroups(next.groups)
}

function editGroupId(groupId: string, name: string, color: string): void {
  const next = editGroup(state.groups, groupId, name, color)
  if (next) saveGroups(next)
}

function ungroupId(groupId: string): void {
  const next = ungroup(
    { groups: state.groups, favorites: state.favorites, hidden: state.hidden, manualOrder: state.manualOrder },
    groupId
  )
  setState({ groups: next.groups, favorites: next.favorites, hidden: next.hidden, manualOrder: next.manualOrder })
  savePreference(GROUPS_STORAGE_KEY, next.groups).catch(flash)
  savePreference(FAVORITES_KEY, next.favorites).catch(flash)
  savePreference(HIDDEN_KEY, next.hidden).catch(flash)
  savePreference(MANUAL_ORDER_KEY, next.manualOrder).catch(flash)
}

function setFavorites(favorites: readonly string[]): void {
  setState({ favorites })
  savePreference(FAVORITES_KEY, [...favorites]).catch(flash)
}

function toggleFavoriteKey(key: string): void {
  if (isHiddenCopy(key)) return
  const canonical = canonicalKey(key)
  setFavorites(toggleFavorite(state.favorites, canonical))
}

function saveHidden(hidden: readonly string[]): void {
  setState({ hidden })
  savePreference(HIDDEN_KEY, [...hidden]).catch(flash)
}

function hideProjectKey(key: string): void {
  const next = hideProject(state.hidden, state.favorites, state.tree?.nodes ?? [], key, state.groups)
  const canonical = canonicalKey(key)
  const leavingGroup = !isUserGroupKey(canonical) && Boolean(groupOfProject(state.groups, canonical))
  const nextGroups = leavingGroup ? removeProjectFromGroup(state.groups, canonical) : state.groups
  const nextFavorites = leavingGroup ? syncGroupKeys(next.favorites, nextGroups) : next.favorites
  if (nextFavorites.length !== state.favorites.length || leavingGroup) {
    setState({ hidden: next.hidden, favorites: nextFavorites, groups: nextGroups })
    savePreference(HIDDEN_KEY, next.hidden).catch(flash)
    savePreference(FAVORITES_KEY, nextFavorites).catch(flash)
    if (leavingGroup) savePreference(GROUPS_STORAGE_KEY, [...nextGroups]).catch(flash)
  } else {
    saveHidden(next.hidden)
  }
}

function unhideProjectKey(key: string): void {
  const next = unhideWithGroups(state.hidden, state.groups, key)
  if (next.groupsChanged) {
    setState({ hidden: next.hidden, groups: next.groups })
    savePreference(HIDDEN_KEY, next.hidden).catch(flash)
    savePreference(GROUPS_STORAGE_KEY, next.groups).catch(flash)
    return
  }
  saveHidden(next.hidden)
}

/** The sort menu under the header's sort button; stays open so clicking the active mode reverses direction. */
function showSortMenu(anchor: HTMLElement): void {
  const box = anchor.getBoundingClientRect()
  const bucket = manualOrderBucket(state.display.group)
  const menu = buildSortMenu({
    sort: state.display.sort,
    dir: state.display.sortDir,
    canReset: state.manualOrder[bucket].length > 0,
    onPick: (sort, sortDir) => setDisplay({ sort, sortDir }),
    onReset: () => setManualOrder({ ...state.manualOrder, [bucket]: [] })
  })
  openRowMenu(null, box.right, box.bottom + 2, menu)
}

/** The display options window, under the gear; a choice applies and is saved at once, and the window stays open as Orca's does. */
let remoteIcons = false
function localize(next: Language): void {
  setLanguage(next)
  document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en'
  search.placeholder = t('搜索项目、机器人和对话')
  search.setAttribute('aria-label', search.placeholder)
  treeEl.setAttribute('aria-label', t('Projects'))
  headerTitle.setAttribute('aria-label', t('项目'))
  hiddenTitle.textContent = t('隐藏的项目')
  hiddenListEl.setAttribute('aria-label', t('Hidden'))
  for (const [button, text] of [
    [clearButton, 'Clear main search'], [settingsButton, 'Display options'], [footerClose, 'Dismiss'], ...headerButtons
  ] as const) {
    button.setAttribute('aria-label', t(text))
    setTip(button, t(text))
  }
  library.localize()
  split.localize()
  sessions.localize()
}

function restoreConfig(config: ReturnType<typeof createLocalConfig>): void {
  if (config.language && config.language !== language()) localize(config.language)
  library.restore(config.pane, config.layout, config.tree.favorites)
  library.setInMain(config.favoritesInMain)
  inlineChildren = config.inlineChildren
  sessions.tabs.restore(config.tabs)
  remoteIcons = config.remoteIcons
  split.restore(config.split)
  sessions.restoreSort(config.botSort)
}

async function importSettings(token: string) {
  closePopover()
  toolbar.inert = split.element.inert = true
  try {
    const result = await orca.plugin.request('preferences.applyImport', { token })
    const config = await loadLocalConfig(key => orca.storage.get(key))
    restoreConfig(config)
    setState(config.tree)
    showFooter(t(result.backedUp ? '已导入设置。' : '设置已写入 Orca，但未能更新本地备份。请检查本地配置目录。'), !result.backedUp)
  } catch {
    showFooter(t('导入失败或设置已更改，请重新预览。'), true)
  } finally {
    toolbar.inert = split.element.inert = false
  }
}

async function previewImport(button: HTMLButtonElement) {
  button.disabled = true
  try {
    const plan = await orca.plugin.request('preferences.previewImport')
    if (!button.isConnected) return
    if (!plan.changed) {
      closePopover()
      showFooter(t('设置已同步。'), false)
      return
    }
    const summary = [
      t('将更新 {0} 项，其中 {1} 项会替换已有设置。', plan.changed, plan.replaced),
      plan.favorites === null ? '' : t('收藏将替换为 {0} 条。', plan.favorites),
      plan.tabs ? t('将替换对话页签。') : '',
      t('保留当前授权、消息预览和模型选择。')
    ].filter(Boolean).join(' ')
    const dialog = confirmImport(button.textContent ?? '', summary, () => void importSettings(plan.token))
    const box = settingsButton.getBoundingClientRect()
    openRowMenu(null, box.right, box.bottom + 2, dialog)
    dialog.querySelector<HTMLButtonElement>('[data-autofocus]')?.focus()
  } catch {
    if (!button.isConnected) return
    closePopover()
    showFooter(t('找不到可用的来源备份。请先在另一版保存设置。'), true)
  } finally {
    button.disabled = false
  }
}

function showOptions(anchor: HTMLElement): void {
  const box = anchor.getBoundingClientRect()
  const menu = buildOptionsMenu({
    onImport: previewImport,
    onLanguage: (next) => {
      if (language() === next) {
        void savePreference(LANGUAGE_KEY, next).catch(flash)
        return
      }
      const expanded = menu.querySelector('.expansion-options > button')?.getAttribute('aria-expanded') === 'true'
      localize(next)
      render()
      showOptions(anchor)
      if (expanded) document.querySelector<HTMLButtonElement>('.options .expansion-options > button')?.click()
      void savePreference(LANGUAGE_KEY, next).catch(flash)
    },
    group: state.display.group,
    onGroup: (group) => setDisplay({ group }),
    detail: state.display.detail,
    folders: state.display.folders,
    guides: state.display.guides,
    onGuides: (guides) => setDisplay({ guides }),
    density: state.display.density,
    onDensity: (density) => setDisplay({ density }),
    time: state.display.time,
    onTime: (time) => setDisplay({ time }),
    inlineChildren,
    onInlineChildren: (next) => {
      inlineChildren = next
      render()
      void savePreference(INLINE_CHILDREN_KEY, next).catch(flash)
    },
    favoritesInMain: library.inMain,
    onFavoritesInMain: (enabled) => {
      library.setInMain(enabled)
      render()
      void savePreference(FAVORITES_IN_MAIN_KEY, enabled).catch(flash)
    },
    remoteIcons,
    onRemoteIcons: (enabled) => {
      orca.storage.set(REMOTE_ICONS_KEY, enabled).then(() => {
        remoteIcons = enabled
        void reload()
      }, (error) => { closePopover(); flash(error) })
    },
    onFolders: (folders) => setDisplay({ folders }),
    onDetail: (detail) => {
      setDisplay({ detail })
      if (needsAgentText(detail)) loadTitles(true)
    }
  })
  openRowMenu(null, box.right, box.bottom + 2, menu)
}

/** The project a new tab starts on: the open workspace's, else the selected row's, else none. */
function defaultProject(): WorkspaceNode | null {
  const nodes = state.tree?.nodes ?? []
  const selected = rowFor(state.selectedKey)?.node
  return projectOf(nodes, selection.confirmed) ?? (selected?.kind === 'workspace' ? projectOf(nodes, selected.workspaceId) : null)
}

/**
 * Opens a menu for a row: marks the row as the menu's target and clears the mark on close, unless a newer menu has
 * taken over (so New tab, which closes one menu and opens the next, keeps the row marked). A menu with no row
 * (the `+` one) marks nothing. Returns the popover.
 */
function openRowMenu(node: TreeNode | null, x: number, y: number, content: HTMLElement, onClose: () => void = () => {}): Popover {
  const menuSeq = ++menuCount
  if (node) setState({ selectedKey: node.key, menuKey: node.key })
  const popover = openPopover(
    {
      x,
      y,
      onClose: () => {
        onClose()
        if (menuSeq === menuCount) setState({ menuKey: null })
        const activeTree = library.selected || (library.inMain && isFavoriteCopy(node?.key ?? '')) ? library.list : treeEl
        activeTree.focus({ preventScroll: true })
      }
    },
    content
  )
  content.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  return popover
}

/**
 * The menu to start a terminal or an agent, opened at a screen point. A row's menu has its workspace fixed; with
 * `withProject` (the `+` menu, `node` is then null) a field on top picks the project, whose main workspace is used.
 */
function showWorkspaceMenu(node: WorkspaceNode | null, x: number, y: number, withProject = false): void {
  let target: WorkspaceNode | null = node ?? (withProject ? defaultProject() : null)
  /** Runs `action` on the target's workspace after closing the menu; nothing while no project is chosen. */
  const onTarget = (action: (workspaceId: string) => void): void => {
    if (!target) return
    popover.close()
    action(target.workspaceId)
  }
  let openAgent: string | null = null
  let disposeSetup: (() => void) | null = null
  // A later request replaces an earlier one still reading the saved choice.
  let setupRequest = 0

  const scoped = features?.workspaceCatalogs === true
  const entries = (agents: readonly InstalledAgent[]) => agents.map(({ id, name }) => ({
    id, label: name, glyph: () => agentIcon(id, name)
  }))
  let agents = scoped ? [] : state.agents
  let agentRequest = 0
  const menu = buildMainMenu({
    ...(withProject ? { project: { onPress: (anchor: HTMLElement) => openProjects(anchor) } } : {}),
    agents: entries(agents),
    onOpen: () => onTarget((workspaceId) => void openWorkspace(workspaceId, isFavoriteCopy(node?.key ?? ''))),
    onTerminal: () => onTarget((workspaceId) => void run(() => orca.plugin.request('terminal.launch', { workspaceId }), t('Opening terminal…'))),
    onLaunch: (agent) => onTarget(workspaceId => {
      if (scoped) {
        const choice = workspaceChoices.get(JSON.stringify([workspaceId, agent]))
        void launchAgent(workspaceId, agent, { prompt: '', ...choice }, false)
      } else void loadLast(agent).then(last => launchAgent(workspaceId, agent, { prompt: '', ...last }))
    }),
    onSetup: (agent, anchor) => void openSetup(agent, anchor),
    onHover: (agent) => {
      if (agent === undefined || agent !== openAgent) popover.closeFlyout()
    },
    hoverOpensSetup: () => !popover.flyoutCovers()
  })
  if (scoped) menu.element.classList.add('loading-agents')
  const popover = openRowMenu(node, x, y, menu.element, () => {
    setupRequest++
    disposeSetup?.()
  })
  const showTarget = (): void => menu.setProject(target ? { label: target.label, glyph: projectIcon(target.icon, target.color) } : null)
  if (withProject) showTarget()
  if (scoped && target) void loadWorkspaceAgents(target.workspaceId)

  async function loadWorkspaceAgents(workspaceId: string) {
    const request = ++agentRequest
    menu.setAgents(null)
    const installed = await workspaceAgents(workspaceId)
    if (request !== agentRequest || !menu.element.isConnected || target?.workspaceId !== workspaceId) return
    agents = installed ?? []
    menu.setAgents(installed ? entries(installed) : 'unavailable')
  }

  /** The project list beside the field; picking one retargets the menu. */
  function openProjects(anchor: HTMLElement): void {
    // An agent flyout still being prepared must not open over the list.
    setupRequest++
    openAgent = null
    menu.markOpen(null)
    const projects = projectsOf(state.tree?.nodes ?? [])
    const picker = buildProjectPicker({
      projects: projects.map((project) => ({ id: project.workspaceId, label: project.label, glyph: () => projectIcon(project.icon, project.color) })),
      current: target?.workspaceId ?? null,
      showBack: popover.flyoutCovers(),
      onBack: () => popover.closeFlyout(true),
      onPick: (id) => {
        target = projects.find((project) => project.workspaceId === id) ?? target
        showTarget()
        if (scoped && target) void loadWorkspaceAgents(target.workspaceId)
        popover.closeFlyout(true)
      }
    })
    popover.flyout(anchor, picker, () => {})
  }

  async function openSetup(agent: string, anchor: HTMLElement): Promise<void> {
    if (openAgent === agent) return
    const request = ++setupRequest
    openAgent = agent
    menu.markOpen(agent)
    const workspaceId = scoped ? target?.workspaceId : undefined
    const initial = (workspaceId && workspaceChoices.get(JSON.stringify([workspaceId, agent]))) || await loadLast(agent)
    if (request !== setupRequest) return
    const launcher = buildLauncher({
      agentLabel: agents.find(a => a.id === agent)?.name ?? agentName(agent),
      commandKey: features?.commandKey === true,
      workspaceCatalog: scoped,
      initial,
      load: (refresh) => orca.plugin.request('models.get', { agent, refresh, ...(workspaceId ? { workspaceId } : {}) }),
      subscribe: (listener) => {
        if (workspaceId) return () => {}
        const subscription = orca.plugin.on('models.updated', (catalog: ModelCatalog) => {
          if (catalog.agent === agent) listener(catalog)
        })
        return () => subscription.dispose()
      },
      onBack: () => popover.closeFlyout(true),
      showBack: popover.flyoutCovers(),
      onLaunch: (choice) => onTarget((workspaceId) => void launchAgent(workspaceId, agent, choice))
    })
    const { dispose } = launcher
    // Opening one flyout closes the last; its callback must not undo the new one's state.
    popover.flyout(anchor, launcher.element, () => {
      dispose()
      if (disposeSetup === dispose) disposeSetup = null
      if (openAgent === agent) {
        openAgent = null
        menu.markOpen(null)
      }
    })
    disposeSetup = dispose
  }
}

function agentName(id: string): string {
  return state.agents.find((agent) => agent.id === id)?.name ?? agentLabel(id)
}

const workspaceChoices = new Map<string, LastChoice>()
const agentLists = new Map<string, { at: number; result: Promise<InstalledAgent[] | null> }>()
function workspaceAgents(workspaceId: string) {
  const entry = agentLists.get(workspaceId)
  if (entry && Date.now() - entry.at < 30_000) return entry.result
  const result = orca.plugin.request('agents.installed', { workspaceId }).catch(() => null)
  // A failed probe must not block a retry or evict a newer request.
  void result.then(agents => {
    if (!agents && agentLists.get(workspaceId)?.result === result) agentLists.delete(workspaceId)
  })
  if (agentLists.size >= 32) agentLists.delete(agentLists.keys().next().value!)
  agentLists.set(workspaceId, { at: Date.now(), result })
  return result
}

async function launchAgent(workspaceId: string, agent: string, choice: LauncherChoice, remember = true): Promise<void> {
  const remembered: LastChoice = { ...(choice.model ? { model: choice.model } : {}), ...(choice.effort ? { effort: choice.effort } : {}) }
  if (remember && features?.workspaceCatalogs) {
    if (workspaceChoices.size >= 64) workspaceChoices.delete(workspaceChoices.keys().next().value!)
    workspaceChoices.set(JSON.stringify([workspaceId, agent]), remembered)
  }
  if (remember) savePreference(lastKey(agent), remembered).catch(flash)
  await run(async () => {
    try {
      await orca.plugin.request('agent.launch', { workspaceId, agent, ...choice })
    } catch {
      throw new Error(LAUNCH_FAILURE)
    }
  }, t('Launching {0}…',agentName(agent)))
}

// ---------------------------------------------------------------- input

library.element.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target : null
  const rowEl = target?.closest<HTMLElement>('.row')
  const row = rowFor(rowEl?.dataset.key)
  if (!rowEl || !row) return
  if (target?.closest('.fav')) {
    toggleFavoriteKey(row.node.key)
    return
  }
  if (target?.closest('.more')) {
    const box = rowEl.querySelector('.more')?.getBoundingClientRect()
    if (box) showMenu(row, box.left, box.bottom + 2)
    return
  }
  if (target?.closest('.twistie') && row.expandable) {
    setState({ selectedKey: row.node.key })
    toggle(row.node.key, !row.expanded)
    return
  }
  activate(row)
})

library.element.addEventListener('contextmenu', (event) => {
  event.preventDefault()
  const rowEl = event.target instanceof Element ? event.target.closest<HTMLElement>('.row') : null
  const row = rowFor(rowEl?.dataset.key)
  if (row) showMenu(row, event.clientX, event.clientY)
})

function clearDropIndicator(): void {
  pendingDrop?.rowEl?.classList.remove('drop-before', 'drop-after', 'drop-into', 'drop-create-group')
  pendingDrop?.rowEl?.querySelector('.drop-hint')?.remove()
  pendingDrop?.rowEl?.style.removeProperty('--drop-line-left')
  library.tab.classList.remove('drop-target')
  hiddenSectionEl.classList.remove('drop-target')
  scrollEl.classList.remove('drop-remove')
  pendingDrop = null
}

function clearDrag(flush = true): void {
  clearDropIndicator()
  dragState?.sourceEl.classList.remove('dragging')
  if (dragState?.revealedHidden) {
    hiddenSectionEl.classList.remove('drop-reveal')
    hiddenSectionEl.hidden = true
  }
  if (dragState) library.endProjectDrag()
  dragState = null
  if (flush && renderDeferred) {
    const scroll = deferredScrollToSelected
    renderDeferred = false
    deferredScrollToSelected = false
    render(scroll)
  }
}

scrollEl.addEventListener('dragstart', (event) => {
  const rowEl = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-draggable="true"]') : null
  const key = rowEl?.dataset.key
  const section = rowEl?.dataset.dragSection as DragSection | undefined
  if (!rowEl || !key || (section !== 'favorites' && section !== 'projects' && section !== 'hidden')) {
    event.preventDefault()
    return
  }
  const isProject = rowEl.dataset.dragProject === 'true'
  const isGroup = rowEl.dataset.dragGroup === 'true'
  const canFavorite = rowEl.dataset.canFavorite === 'true'
  const revealedHidden = section !== 'hidden' && (isProject || isGroup) && Boolean(hiddenSectionEl.hidden)
  if (revealedHidden) {
    hiddenSectionEl.hidden = false
    hiddenSectionEl.classList.add('drop-reveal')
    hiddenCount.textContent = '0'
    hiddenChevron.replaceChildren(icon('chevron'))
    hiddenStatusEl.replaceChildren()
    hiddenListEl.hidden = true
  }
  dragState = {
    key,
    container: rowEl.dataset.container ?? '',
    section,
    isProject,
    isGroup,
    canReorder: rowEl.dataset.canReorder === 'true',
    canFavorite,
    sourceEl: rowEl,
    revealedHidden
  }
  if (canFavorite && section === 'projects') library.startProjectDrag(key)
  rowEl.addEventListener('dragend', () => clearDrag(), { once: true })
  event.dataTransfer?.setData('application/x-orca-project', 'move')
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    if (typeof event.dataTransfer.setDragImage === 'function') {
      const chip = document.createElement('div')
      chip.className = 'drag-chip'
      const glyph = rowEl.querySelector('.glyph')?.cloneNode(true)
      const label = rowEl.querySelector('.label')?.cloneNode(true)
      if (glyph) chip.appendChild(glyph)
      if (label) chip.appendChild(label)
      document.body.appendChild(chip)
      try {
        const chipRect = chip.getBoundingClientRect()
        event.dataTransfer.setDragImage(chip, 12, Math.round(chipRect.height / 2))
      } catch {
        chip.remove()
      }
      requestAnimationFrame(() => chip.remove())
    }
  }
  requestAnimationFrame(() => rowEl.classList.add('dragging'))
})

// Dropping on the pinned tab adds a shortcut without modifying project groups.
library.tab.addEventListener('dragover', (event) => {
  if (!dragState?.canFavorite || dragState.section !== 'projects') return
  event.preventDefault()
  clearDropIndicator()
  library.tab.classList.add('drop-target')
})
library.tab.addEventListener('dragleave', () => library.tab.classList.remove('drop-target'))
library.tab.addEventListener('drop', (event) => {
  if (!dragState?.canFavorite || dragState.section !== 'projects') return
  event.preventDefault()
  const key = dragState.key
  clearDrag(false)
  setFavorites(addFavorite(state.favorites, key))
})

// An inline favorite can be a project group. Resolve its actual row before
// FavoritePanel treats the whole group as a single movable shortcut.
function favoriteProjectDrop(event: DragEvent, drop: boolean): boolean {
  if (!dragState?.isProject) return false
  projectDragOver(event, 'favorites')
  if (pendingDrop?.action.kind !== 'add-to-group') return false
  if (drop) commitProjectDrop(event)
  return true
}

scrollEl.addEventListener('dragover', event => {
  projectDragOver(event, event.target instanceof Node && hiddenSectionEl.contains(event.target) ? 'hidden' : 'outside-favorites')
})

function projectDragOver(event: DragEvent, zone: DropTargetInfo['zone']): void {
  if (!dragState) return
  const rowEl = event.target instanceof Element ? event.target.closest<HTMLElement>('.row') : null
  const rowKey = rowEl?.dataset.key
  let targetRow: DropTargetInfo['row']
  if (rowEl && rowKey) {
    const rect = rowEl.getBoundingClientRect()
    const isGroup = rowEl.dataset.userGroup === 'true'
    const isProject = rowEl.dataset.dragProject === 'true'
    const expanded = rowEl.getAttribute('aria-expanded') === 'true'
    const band = dropBand(event.clientY - rect.top, rect.height)
    const inBottomQuarter = band === 'after'
    const inMiddleBand = band === 'middle'
    const intoGroup =
      dragState.isProject &&
      isGroup &&
      rowKey !== dragState.container &&
      (dragState.canReorder
        ? inMiddleBand
        : !(expanded && inBottomQuarter))
    targetRow = {
      key: rowKey,
      container: rowEl.dataset.container ?? '',
      canReorder: rowEl.dataset.canReorder === 'true',
      position: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after',
      isProject,
      isGroup,
      expanded,
      intoGroup,
      inMiddleBand
    }
  }
  const action = resolveDropAction(dragState, { zone, row: targetRow })
  if (action.kind === 'none' || (zone === 'favorites' && action.kind !== 'add-to-group')) {
    clearDropIndicator()
    return
  }
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  if ((action.kind === 'add-to-group' && !action.position) || action.kind === 'create-group') {
    if (
      pendingDrop?.action.kind === action.kind &&
      (action.kind === 'create-group' || !('position' in pendingDrop.action && pendingDrop.action.position)) &&
      pendingDrop.rowEl === rowEl
    ) {
      return
    }
    clearDropIndicator()
    rowEl?.classList.add('drop-into')
    if (rowEl && showsCreateGroupHint(action)) {
      rowEl.classList.add('drop-create-group')
      const hint = document.createElement('span')
      hint.className = 'drop-hint'
      hint.append(icon('add'), t('New group'))
      rowEl.appendChild(hint)
    }
    pendingDrop = { action, rowEl }
    return
  }
  if (
    action.kind === 'reorder-favorites' ||
    action.kind === 'reorder-projects' ||
    (action.kind === 'add-favorite' && action.position) ||
    (action.kind === 'add-to-group' && action.position) ||
    (action.kind === 'remove-from-group' && action.position)
  ) {
    if (
      pendingDrop?.action.kind === action.kind &&
      pendingDrop.rowEl === rowEl &&
      'position' in pendingDrop.action &&
      pendingDrop.action.position === action.position
    ) {
      return
    }
    const lineDepth = dropLineDepth(action, rows)
    const flat = state.display.group === 'none'
    clearDropIndicator()
    if (lineDepth !== null) {
      rowEl?.style.setProperty('--drop-line-left', `${rowLayout(lineDepth, flat).pad}px`)
    }
    rowEl?.classList.add(action.position === 'before' ? 'drop-before' : 'drop-after')
    pendingDrop = { action, rowEl }
    return
  }
  if (action.kind === 'hide-project') {
    if (pendingDrop?.action.kind === 'hide-project') return
    clearDropIndicator()
    hiddenSectionEl.classList.add('drop-target')
    pendingDrop = { action, rowEl: null }
    return
  }
  if (pendingDrop?.action.kind === action.kind && pendingDrop.rowEl === null) return
  clearDropIndicator()
  scrollEl.classList.add('drop-remove')
  pendingDrop = { action, rowEl: null }
}

library.list.addEventListener('dragleave', event => {
  if (!(event.relatedTarget instanceof Node) || !library.list.contains(event.relatedTarget)) clearDropIndicator()
})

scrollEl.addEventListener('dragleave', (event) => {
  if (!dragState) return
  const related = event.relatedTarget instanceof Node ? event.relatedTarget : null
  if (!related || !scrollEl.contains(related)) clearDropIndicator()
})

scrollEl.addEventListener('drop', commitProjectDrop)

function commitProjectDrop(event: DragEvent): void {
  if (!dragState) return
  event.preventDefault()
  const activeDrag = dragState
  const activeAction = pendingDrop?.action ?? null
  clearDrag(!activeAction || activeAction.kind === 'none')
  if (!activeAction || activeAction.kind === 'none') return
  if (activeAction.kind === 'hide-project') {
    hideProjectKey(activeAction.key)
    return
  }
  if (activeAction.kind === 'unhide-project') {
    unhideProjectKey(activeAction.key)
    return
  }
  if (activeAction.kind === 'create-group') {
    const targetRow = rowFor(activeAction.targetKey)
    if (targetRow && targetRow.node.kind === 'workspace') {
      showNewGroupForm(targetRow.node, event.clientX, event.clientY, activeAction.draggedKey)
    }
    return
  }
  if (activeAction.kind === 'add-to-group') {
    const groupId = groupIdFromKey(activeAction.groupKey)
    if (groupId) {
      // A group in Favorites shows group.projects in stored order, so keep the drop spot even when Sort by is not Manual.
      const placement =
        activeAction.position && (activeDrag.canReorder || state.favorites.includes(activeAction.groupKey))
          ? { position: activeAction.position, targetKey: activeAction.targetKey }
          : undefined
      const nextGroups = moveProjectToGroup(state.groups, activeAction.projectKey, groupId, placement)
      const nextFavorites = syncGroupKeys(state.favorites, nextGroups)
      let nextManualOrder = state.manualOrder
      if (activeDrag.canReorder && activeAction.position) {
        const groupChildren = rows
          .filter(
            (row) =>
              isProjectRow(row.node) &&
              !isFavoriteCopy(row.node.key) &&
              !isHiddenCopy(row.node.key) &&
              (row.parentKey ?? '') === activeAction.groupKey
          )
          .map((row) => row.node.key)
        const targetKey = activeAction.targetKey ?? groupChildren[0]
        const position = activeAction.targetKey ? activeAction.position : 'before'
        if (targetKey && groupChildren.includes(targetKey)) {
          const containerKeys = groupChildren.includes(activeAction.projectKey)
            ? groupChildren
            : [...groupChildren, activeAction.projectKey]
          nextManualOrder = {
            ...state.manualOrder,
            flat: reorderProjects(state.manualOrder.flat, containerKeys, activeAction.projectKey, targetKey, position)
          }
        }
      }
      const patch: Partial<State> = { groups: nextGroups }
      if (nextFavorites.length !== state.favorites.length) patch.favorites = nextFavorites
      if (nextManualOrder !== state.manualOrder) patch.manualOrder = nextManualOrder
      setState(patch)
      savePreference(GROUPS_STORAGE_KEY, nextGroups).catch(flash)
      if (patch.favorites) savePreference(FAVORITES_KEY, nextFavorites).catch(flash)
      if (patch.manualOrder) savePreference(MANUAL_ORDER_KEY, nextManualOrder).catch(flash)
    }
    return
  }
  if (activeAction.kind === 'remove-from-group') {
    const nextGroups = removeProjectFromGroup(state.groups, activeAction.projectKey)
    const nextFavorites = syncGroupKeys(state.favorites, nextGroups)
    let nextManualOrder = state.manualOrder
    if (activeDrag.canReorder && activeAction.targetKey && activeAction.position) {
      const topKeys = rows
        .filter(
          (row) =>
            (isProjectRow(row.node) || (row.node.kind === 'group' && Boolean(row.node.userGroup))) &&
            !isFavoriteCopy(row.node.key) &&
            !isHiddenCopy(row.node.key) &&
            (row.parentKey ?? '') === ''
        )
        .map((row) => row.node.key)
      if (topKeys.includes(activeAction.targetKey)) {
        const containerKeys = topKeys.includes(activeAction.projectKey) ? topKeys : [...topKeys, activeAction.projectKey]
        nextManualOrder = {
          ...state.manualOrder,
          flat: reorderProjects(state.manualOrder.flat, containerKeys, activeAction.projectKey, activeAction.targetKey, activeAction.position)
        }
      }
    }
    const patch: Partial<State> = { groups: nextGroups }
    if (nextFavorites.length !== state.favorites.length) patch.favorites = nextFavorites
    if (nextManualOrder !== state.manualOrder) patch.manualOrder = nextManualOrder
    setState(patch)
    savePreference(GROUPS_STORAGE_KEY, nextGroups).catch(flash)
    if (patch.favorites) savePreference(FAVORITES_KEY, nextFavorites).catch(flash)
    if (patch.manualOrder) savePreference(MANUAL_ORDER_KEY, nextManualOrder).catch(flash)
    return
  }
  if (activeAction.kind !== 'reorder-projects') return
  const bucket = manualOrderBucket(state.display.group)
  const visibleContainerKeys = rows
    .filter(
      (row) =>
        ((row.node.kind === 'workspace' && !row.node.linked) || (row.node.kind === 'group' && Boolean(row.node.userGroup))) &&
        !isFavoriteCopy(row.node.key) &&
        !isHiddenCopy(row.node.key) &&
        (row.parentKey ?? '') === activeDrag.container
    )
    .map((row) => row.node.key)
  const nextBucket = reorderProjects(state.manualOrder[bucket], visibleContainerKeys, activeAction.draggedKey, activeAction.targetKey, activeAction.position)
  setManualOrder({ ...state.manualOrder, [bucket]: nextBucket })
}

scrollEl.addEventListener('dragend', () => clearDrag())

const NAV_KEYS: Record<string, NavKey> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'home',
  End: 'end'
}

library.element.addEventListener('keydown', (event) => {
  if (event.target !== treeEl && event.target !== library.list) return
  const activeRows = event.target === library.list ? favoriteRows : rows
  const nav = NAV_KEYS[event.key]
  if (nav) {
    event.preventDefault()
    const result = navigate(activeRows, state.selectedKey, nav)
    setState({ selectedKey: result.selectedKey }, true)
    if (result.toggle) toggle(result.toggle.key, result.toggle.expanded)
    return
  }
  const row = activeRows.find(item => item.node.key === state.selectedKey)
  if (!row) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    activate(row)
  } else if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
    event.preventDefault()
    const box = (event.target === library.list ? library.list : scrollEl).querySelector('.row.selected')?.getBoundingClientRect()
    showMenu(row, box ? box.left + 24 : 8, box ? box.bottom : 8)
  }
})

search.addEventListener('input', () => setFilter(search.value))
search.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (!library.list.hidden) {
      const first = library.list.querySelector<HTMLElement>('.bookmark-toggle:enabled,.row,.session-item:enabled')
      if (first) { first.focus(); return }
      if (library.selected) { library.list.focus(); return }
    }
    treeEl.focus()
    setState({ selectedKey: rows.find(item => item.node.key === state.selectedKey)?.node.key ?? rows[0]?.node.key ?? null }, true)
  } else if (event.key === 'Escape') {
    setFilter('')
  }
})

// ---------------------------------------------------------------- start

orca.on('workspace.changed', ({ context }) => {
  const id = context?.workspaceId ?? null
  const action = selection.changed(id)
  if (action === 'same') return
  if (action === 'reveal') reveal(id)
  else syncSelection(false)
  // Focusing a workspace clears its unread mark, and a new one may not be in the tree yet.
  reloadSoon()
})
orca.on('workspace.created', reloadSoon)
orca.on('workspace.removed', reloadSoon)
orca.on('agent.status.changed', (event) => {
  sessions.refreshSoon()
  recordPane(panes, event)
  if (needsAgentText(activeDisplay().detail)) {
    if (event.workspaceListId && event.title?.trim()) titleSeq++
    recordTitle(titles, event)
    if (!document.hidden) render()
  }
  reloadSoon()
})
orca.plugin.on('tree.changed', reloadSoon)
// Orca sends no event when a project is added, renamed or recoloured (see docs/platform.md), so a look at
// the panel is the trigger: the pointer entering it, the window regaining focus, or the panel being shown.
// All three share one throttle, since they often fire together.
let lastLookAt = 0
function reloadOnLook(): void {
  if (document.hidden) return
  const now = Date.now()
  if (now - lastLookAt < LOOK_RELOAD_MIN_MS) return
  lastLookAt = now
  sessions.refreshSoon()
  void loadSidebar()
  void loadAgents()
  void syncPluginFont()
  reloadSoon()
}
// Ages are drawn at render time, so a panel left open needs a tick, as Orca's sidebar has.
const AGE_TICK_MS = 30_000
setInterval(() => { if (!document.hidden) refreshAges(split.element) }, AGE_TICK_MS)
setInterval(() => void sessions.refresh(), 10_000)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    clearTimeout(reloadTimer)
    clearTimeout(titlesTimer)
    return
  }
  lastLookAt = 0
  refreshAges(split.element)
  reloadOnLook()
})
document.documentElement.addEventListener('pointerenter', reloadOnLook)
window.addEventListener('focus', reloadOnLook)
orca.on('theme', () => {
  closePopover()
  // The base has changed: the cached looks cover both, so the colours switch at once; then they are read again.
  applySidebar()
  void loadSidebar()
  void syncPluginFont()
})

let sidebarLooks: SidebarLooks | null = null
let sidebarSeq = 0
let agentsSeq = 0

/** Paints the panel in the left sidebar's colours for the theme base on screen; without them the stylesheet's estimate stays. */
function applySidebar(): void {
  const look = lookFor(sidebarLooks, document.documentElement.classList.contains('dark'))
  const style = document.documentElement.style
  if (look) {
    style.setProperty('--panel-bg', look.background)
    style.setProperty('--panel-accent', look.accent)
    for (const [name, value] of [['--panel-active', look.active], ['--panel-active-border', look.activeBorder]] as const) {
      if (value) style.setProperty(name, value)
      else style.removeProperty(name)
    }
  } else {
    for (const name of ['--panel-bg', '--panel-accent', '--panel-active', '--panel-active-border']) style.removeProperty(name)
  }
}

/** Orca sends no event when the app theme changes in settings, so the colours are read at start and on each look. */
async function loadSidebar(): Promise<void> {
  if (!features?.sidebarTheme) return
  try {
    const seq = ++sidebarSeq
    const fresh = await orca.plugin.request('theme.get')
    if (seq !== sidebarSeq) return
    sidebarLooks = fresh
    applySidebar()
    orca.storage.set(SIDEBAR_KEY, sidebarLooks).catch(() => {})
  } catch {
    // Keep the colours on screen.
  }
}

async function loadAgents(): Promise<void> {
  if (!features || features.workspaceCatalogs) return
  const seq = ++agentsSeq
  try {
    const installed = await orca.plugin.request('agents.installed', {})
    if (installed && seq === agentsSeq) {
      // Only the launcher reads this list when a menu opens.
      state = { ...state, agents: installed }
      orca.storage.set(INSTALLED_AGENTS_KEY, installed).catch(() => {})
    }
  } catch (error: unknown) {
    if (seq === agentsSeq) flash(error)
  }
}

/** The tree from the last session. Orca stops an idle worker after 5 minutes, and a cold `tree.load` takes about 2 s. */
function cachedTree(stored: unknown): Partial<State> {
  const nodes = (stored as Partial<ProjectTree> | null)?.nodes
  return Array.isArray(nodes) ? { tree: { nodes }, treeSignature: JSON.stringify(nodes) } : {}
}

async function start(): Promise<void> {
  localize(language())
  render()
  toolbar.inert = split.element.inert = true
  void syncPluginFont()
  void sessions.refresh()
  try {
    const [prepared, supported] = await Promise.all([
      orca.plugin.request('preferences.prepare').catch(error => {
        flash(error)
        return null
      }),
      orca.plugin.request('platform.get').catch(() => undefined)
    ])
    features = supported
    const [config, tree, sidebar, pluginFont, storedAgents, consent] = await Promise.all([
      loadLocalConfig(key => orca.storage.get(key)),
      orca.storage.get(TREE_KEY),
      features?.sidebarTheme ? orca.storage.get(SIDEBAR_KEY) : null,
      readPluginFontCache(),
      features?.workspaceCatalogs ? null : orca.storage.get(INSTALLED_AGENTS_KEY),
      features?.floatingThreads ? orca.storage.get(THREADS_KEY).catch(flash) : false
    ])
    nativeThreads = consent === true
    restoreConfig(config)
    // Before the cached tree is drawn: a later change of font would reflow every row.
    restorePluginFont(pluginFont)
    sidebarLooks = parseLooks(sidebar)
    applySidebar()
    const cachedAgents = parseStoredAgents(storedAgents)
    setState({
      ...config.tree,
      ...(cachedAgents ? { agents: cachedAgents } : {}),
      ...cachedTree(tree)
    })
    // `reload` reveals only when the tree changes, and a fresh tree usually equals the cached one.
    if (pendingReveal) reveal(pendingReveal)
    if (prepared?.restored) showFooter(t('已从本地备份恢复缺失的设置。'), false)
  } catch (error: unknown) {
    flash(error)
  } finally {
    toolbar.inert = split.element.inert = false
  }
  await Promise.all([loadAgents(), reload(), loadSidebar()])
}

void start()
