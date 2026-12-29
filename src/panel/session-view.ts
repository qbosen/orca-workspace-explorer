import { emptyTabText, matchesTab, tabName } from './conversation-tabs'
import { SessionTabs } from './session-tabs'
import { SessionAvatars } from './avatars'
import { nativeAttention } from './monitoring'
import { createStatusMark } from './view'
import { agentLabel } from './agents'
import { t, notice, language } from './i18n'
import { savePreference } from './save-preference'
import { FLOATING_WORKSPACE_ID, type Item, type SessionIndex, type Status } from '../sessions'
import { isOpenable, isProjectFolder, type TreeNode, type WorkspaceNode } from '../types'
import { agentIcon, brandId, icon, type IconName } from './icons'
import { setTip } from './tooltip'
import { MAIN_SECTIONS, projectsOf, type Row } from './rows'
import { rowLayout } from './layout'
import { openPopover } from './menu'
import { BOT_SORT_KEY, parseInlineChildren, type InlineChildren } from './local-config'
import { shortAge } from './age'
import type { SplitPane } from './split-pane'
import {
  arrangeBots,
  conversationFeed,
  entryKey,
  botCount,
  forOwners,
  type Folder,
  type BotSort
} from './conversations'

const words: Record<Status, string> = {
  working: '运行中',
  waiting: '等待',
  blocked: '待授权',
  monitoring: '监控',
  idle: '空闲',
  done: '已完成',
  closed: '已关闭',
  failed: '失败',
  stopped: '已停止',
  unknown: '未知',
  unconfirmed: '结果未确认',
  connected: '已连接',
  disconnected: '已断开'
}
const symbols: Record<Item['kind'], IconName> = {
  bot: 'chat',
  group: 'chat',
  workspace: 'repo',
  pane: 'branch',
  agent: 'monitoring',
  tab: 'open',
  terminal: 'terminal',
  chat: 'chat'
}

function span(cls: string, text = '') {
  const el = document.createElement('span')
  el.className = cls
  el.textContent = text
  return el
}

function button(cls: string, label: string, click: () => void) {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = cls
  el.setAttribute('aria-label', label)
  el.addEventListener('click', (event) => {
    event.stopPropagation()
    click()
  })
  return el
}

function itemLabel(item: Item) {
  if (item.kind === 'pane') {
    const column = /^分栏 (\d+)$/.exec(item.label)
    return column ? t('分栏 {0}', column[1]) : t(item.label)
  }
  return item.placeholder ? t(item.label) : item.label
}

function detailText(item: Item) {
  if (item.floating && item.detail && /^Floating(?: · |$)/.test(item.detail))
    return item.detail.replace(/^Floating/, t('浮动工作区'))
  if (item.botConflict) return [item.detail, t('机器人归属冲突')].filter(Boolean).join(' · ')
  if (item.kind === 'bot' && (item.paused || item.unavailable))
    return [
      item.agentId && agentLabel(item.agentId),
      item.server,
      item.paused && t('已暂停'),
      item.unavailable && t('列表不可用')
    ]
      .filter(Boolean)
      .join(' · ')
  if (item.kind === 'tab' || (item.kind === 'terminal' && item.detail === 'Terminal')) return t(item.detail ?? '')
  return item.detail
}

function navigationHint(item: Item) {
  switch (item.navigation) {
    case 'group': return t('打开群工作区，需手动选择话题')
    case 'workspace': return t('打开所属工作区，需手动选择标签或窗格')
    case 'manual': return t('请在 Orca 中手动选择此项。')
    case 'file': return t('在 Orca 编辑器中打开文件')
    default: return ''
  }
}

function runnerInfo(item: Item) {
  if (!item.agentId) return ''
  const name = agentLabel(item.agentId)
  return item.detail?.split(' · ').includes(name) ? '' : name
}

// Like Orca Threads, keep the status column even when the thread needs no mark.
function threadMark(item: Item) {
  const slot = span('thread-mark')
  slot.setAttribute('aria-hidden', 'true')
  switch (item.state) {
    case 'working':
    case 'monitoring':
    case 'failed':
    case 'unconfirmed':
      slot.append(createStatusMark(item.state))
      break
    case 'blocked':
    case 'waiting':
      slot.append(createStatusMark('permission'))
      break
    case 'stopped':
      slot.append(createStatusMark('interrupted'))
      break
    default:
      if (item.unread) slot.append(createStatusMark('unread'))
  }
  return slot
}

function matches(item: Item, needle: string): boolean {
  return [
    itemLabel(item),
    detailText(item),
    runnerInfo(item),
    item.state && t(words[item.state]),
    item.unread ? t('未读').toLowerCase() : ''
  ].some((value) => value?.toLowerCase().includes(needle))
}

export function filterItems(items: Item[], needle: string): Item[] {
  if (!needle) return items
  const result: Item[] = []
  for (const item of items) {
    if (matches(item, needle)) result.push(item)
    else {
      const children = filterItems(item.children ?? [], needle)
      if (children.length) result.push({ ...item, children })
    }
  }
  return result
}

function counts(item: Item, partial: boolean) {
  const c = item.count
  const label =
    c?.total === 1 && language() === 'en'
      ? item.kind === 'group'
        ? 'local member session'
        : item.kind === 'bot'
        ? 'chat'
        : 'session or terminal'
      : t(item.kind === 'group' ? '本机成员会话' : item.kind === 'bot' ? '会话' : '会话与终端')
  const known = c && (!partial || c.total > 0)
  const prefix = partial || c?.uncertain ? '≥' : ''
  if (known && prefix && c.running === 0)
    return { text: '?/' + c.total, busy: false, title: t('运行数未知 · {0} {1}', c.total, label) }
  return {
    busy: !!c?.running,
    text: known ? prefix + c.running + '/' + c.total : '?',
    title: known
      ? (prefix ? t('部分状态未知 · 已确认 ') : '') + t('{0} 运行中 · {1} {2}', c.running, c.total, label)
      : t('会话状态不可用')
  }
}

export class SessionView {
  readonly tabs: SessionTabs
  private search = document.createElement('input')
  private clearSearch = button('search-clear', '', () => {
    this.search.value = ''
    this.search.focus()
    this.searchChats()
  })
  private folders: Folder[] = []
  private titleSlot = document.createElement('div')
  private controls = document.createElement('div')
  readonly list = document.createElement('div')
  readonly directory = document.createElement('div')
  private header = document.createElement('div')
  private inline: InlineChildren = parseInlineChildren(null)
  private indexedTree?: TreeNode[]
  private projects = new Map<string, WorkspaceNode>()
  private worktreeNodes = new Map<string, WorkspaceNode>()
  private scope: { key: string; label: string; workspace?: { id: string; worktrees: boolean } } | null = null
  private botSort: BotSort = '原生分组'
  private collapsed: ReadonlySet<string> = new Set()
  private favorites: readonly string[] = []
  private expanded = new Set<string>()
  private feed = conversationFeed(null)
  private get index() { return this.feed.index }
  private needle = ''
  private avatars = new SessionAvatars()
  private projection?: { index: SessionIndex | null; tree: TreeNode[]; marked: TreeNode[] }
  private refreshPending = false
  private signature = ''
  private loading = false
  private failed = false
  private focused: string | null = null
  private timer?: ReturnType<typeof setTimeout>

  constructor(
    private render: () => void,
    private open: (key: string, source: HTMLElement) => void,
    private split: SplitPane,
    private toggleFavorite: (key: string) => void,
    private saveCollapsed: (keys: Set<string>) => void,
    private error: (reason: unknown) => void,
    private workspaceMenu: (node: WorkspaceNode, x: number, y: number) => void
  ) {
    this.directory.className = 'tree directory'
    this.header.className = 'header chats-header'
    this.tabs = new SessionTabs(() => {
      this.scope = null
      this.changeFeed()
    }, tab => {
      if (!this.index) return t(this.failed && !this.loading ? '对话加载失败，无法统计' : '正在加载对话…')
      const count = this.feed.rows.filter(c => matchesTab(tab, c)).length
      if (this.index.limited || this.index.partial || this.index.warnings.length) {
        if (!count) return t('对话列表不完整，暂时无法确认匹配数量')
        return t('列表不完整，至少匹配 {0} 条对话', count)
      }
      return language() === 'en' && count === 1 ? '1 matching chat' : t('当前匹配 {0} 条对话', count)
    }, this.error)
    this.list.className = 'tree session-list'
    const box = document.createElement('label')
    box.className = 'search-box'
    this.search.className = 'conversation-search'
    this.search.type = 'search'
    this.search.oninput = () => this.searchChats()
    this.search.onkeydown = e => {
      if (e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        this.clearSearch.click()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        this.list.querySelector<HTMLButtonElement>('.session-item:enabled')?.focus()
      }
    }
    this.clearSearch.hidden = true
    this.clearSearch.append(icon('close'))
    box.append(icon('search'), this.search, this.clearSearch)
    this.titleSlot.className = this.controls.className = 'chat-controls'
    this.header.append(this.titleSlot, box, this.controls)
    split.chats.append(this.header, this.tabs.bar, this.list)
  }

  private get query() {
    return this.search.value.trim().toLowerCase()
  }

  private searchChats() {
    this.clearSearch.hidden = !this.search.value
    this.list.scrollTop = 0
    if (this.split.folded) this.split.show('both')
    else if (this.index) this.drawChats(this.index, this.folders)
  }

  localize() {
    this.search.placeholder = t('搜索对话')
    this.search.setAttribute('aria-label', this.search.placeholder)
    this.clearSearch.setAttribute('aria-label', t('清空对话搜索'))
    this.list.setAttribute('aria-label', t('会话导航'))
    this.feed = conversationFeed(this.index)
  }

  refreshSoon() {
    if (!this.timer)
      this.timer = setTimeout(() => {
        this.timer = undefined
        if (this.loading) this.refreshPending = true
        else void this.refresh()
      }, 2500)
  }

  async refresh() {
    if (this.loading || document.hidden) return
    clearTimeout(this.timer)
    this.timer = undefined
    this.loading = true
    if (!this.index) this.tabs.refreshPreview?.()
    try {
      const index = await orca.plugin.request('sessions.load')
      const signature = JSON.stringify(index)
      if (this.failed || this.signature !== signature) {
        this.failed = false
        // A drag may defer rendering. Publish the list and its lookup tables
        // together so the editor never reads a previous inventory's rows.
        this.feed = conversationFeed(index)
        this.indexedTree = undefined
        this.signature = signature
        this.render()
      }
    } catch {
      this.failed = true
      this.feed = conversationFeed(null)
      this.indexedTree = undefined
      this.render()
    } finally {
      this.loading = false
      this.tabs.refreshPreview?.()
      if (this.refreshPending) {
        this.refreshPending = false
        void this.refresh()
      }
    }
  }

  // The same open key can appear in a Bot, a workspace branch and a saved conversation.
  workspaceFor(key: string): string | undefined {
    const matches = (item: Item): boolean => item.open === key || !!item.children?.some(matches)
    return Object.entries(this.index?.workspaces ?? {}).find(([id, root]) => id !== FLOATING_WORKSPACE_ID && matches(root))?.[0]
  }

  projectTree(tree: TreeNode[]) {
    if (this.projection?.index !== this.index || this.projection.tree !== tree) {
      this.projection = { index: this.index, tree, marked: nativeAttention(tree, this.index) }
    }
    return this.projection.marked
  }

  summary(workspaceId: string) {
    const entry = this.index?.workspaces[workspaceId]
    if (!entry) return ''
    const summary = counts(entry, !!this.index?.partial).title
    if (!entry.count?.running) return summary
    const names = new Map<string, string>()
    const collect = (item: Item) => {
      if (item.kind === 'pane') item.children?.forEach(collect)
      else if (item.state === 'working') {
        const name = item.agentId ? agentLabel(item.agentId) : ''
        const label = item.label.replace(/\s+/g, ' ').trim()
        const title = name && name !== label ? name + ' · ' + label : label
        names.set(entryKey(item), title.length > 80 ? title.slice(0, 79) + '…' : title)
      }
    }
    entry.children?.forEach(collect)
    const rows = [...names.values()].slice(0, 4)
    if (names.size > rows.length) rows.push(t('另有 {0} 个运行中的会话', names.size - rows.length))
    return [summary, ...rows].join('\n')
  }

  match = (node: TreeNode, needle: string) => {
    if (!isOpenable(node)) return false
    const item = this.index?.workspaces[node.workspaceId]
    return !!item?.children && filterItems(item.children, needle).length > 0
  }

  private toggle(key: string) {
    if (this.expanded.has(key)) this.expanded.delete(key)
    else this.expanded.add(key)
    this.render()
  }

  private identity(action: HTMLButtonElement, item: Item, toggle?: IconName) {
    const glyph = span('session-icon')
    glyph.setAttribute('aria-hidden', 'true')
    const face = !toggle && this.avatars.face(item)
    const agent = item.agentId && brandId(item.agentId) ? agentIcon(item.agentId, item.label) : null
    glyph.append(face || (toggle ? icon(toggle) : agent ?? icon(symbols[item.kind])))
    action.append(glyph, span('session-title', itemLabel(item)))
    if (face && agent) {
      const brand = span('session-brand')
      brand.append(agent)
      action.append(brand)
    }
  }

  private draw(items: Item[], depth: number, scope: string, lower = true): DocumentFragment {
    const fragment = document.createDocumentFragment()
    const filtering = !!(lower ? this.query : this.needle)
    for (const item of items) {
      const id = scope + '/' + item.key
      const children = item.children ?? []
      const expanded = filtering || this.expanded.has(id)
      const row = document.createElement('div')
      row.className = 'session-line'
      row.style.setProperty('--level', String(depth))
      const state = item.state ? t(words[item.state]) : ''
      const c = item.count && counts(item, false)
      const info = [itemLabel(item), detailText(item), runnerInfo(item), state, item.unread && t('未读'), c?.title]
        .filter(Boolean)
        .join(' · ')
      const toggle = () => this.toggle(id)
      if (children.length && item.open) {
        const disclosure = button('session-toggle', t(expanded ? '收起 {0}' : '展开 {0}', itemLabel(item)), toggle)
        disclosure.append(icon(expanded ? 'chevronDown' : 'chevron'))
        disclosure.setAttribute('aria-expanded', String(expanded))
        disclosure.dataset.focus = id + '/toggle'
        disclosure.disabled = filtering
        row.append(disclosure)
      } else row.append(span('session-gap'))
      const opens = item.open
      const action = button('session-item', info, () => (opens ? this.open(opens, action) : toggle()))
      action.dataset.focus = id
      action.disabled = !opens && (!children.length || filtering)
      if (children.length && !opens) action.setAttribute('aria-expanded', String(expanded))
      this.identity(action, item, children.length && !opens ? (expanded ? 'chevronDown' : 'chevron') : undefined)
      if (item.detail) action.append(span('session-detail', detailText(item)))
      if (lower && (item.threadKey || item.kind === 'chat' || item.kind === 'agent')) {
        if (item.unread) row.classList.add('thread-unread')
        const meta = span('thread-meta')
        if (item.at && item.at > 0) {
          const age = span('age session-state', shortAge(item.at, Date.now()))
          age.dataset.at = String(item.at)
          meta.append(age)
        } else if (state && (item.state === 'closed' || item.state === 'disconnected')) {
          meta.append(span('session-state ' + item.state, state))
        }
        meta.append(threadMark(item))
        action.append(meta)
      } else if (state) action.append(span('session-state ' + item.state, state))
      if (c) action.append(span('session-ratio' + (item.count?.running ? ' busy' : ''), c.text))
      const hint = navigationHint(item) || (!children.length && !opens ? t('无法单独打开') : '')
      if (hint) action.setAttribute('aria-description', hint)
      setTip(row, hint ? hint + ' · ' + info : info)
      row.append(action)
      const worktree = scope.startsWith('detail/') && this.worktreeNodes.get(item.key)
      if (worktree) {
        row.addEventListener('contextmenu', (event) => {
          event.preventDefault()
          this.workspaceMenu(worktree, event.clientX, event.clientY)
        })
      } else if (scope === 'feed' || (item.threadKey && this.feed.lookup.has(entryKey(item)))) {
        this.addStar(row, item, id, entryKey(item), filtering)
      }
      fragment.append(row)
      if (children.length && expanded) fragment.append(this.draw(children, depth + 1, id, lower))
    }
    return fragment
  }

  private isFolded(key: string, initial = false) {
    if (this.collapsed.has(key)) return true
    return initial && !this.collapsed.has('expanded:' + key)
  }

  private foldFolders(folders: Folder[], folded: boolean) {
    const next = new Set(this.collapsed)
    for (const folder of folders) {
      const key = 'bot-folder:' + folder.id
      next.delete(key)
      next.delete('expanded:' + key)
      next.add(folded ? key : 'expanded:' + key)
    }
    this.saveCollapsed(next)
  }

  private fold(keys: string[]) {
    const next = new Set(this.collapsed)
    for (const key of keys) {
      if (next.has(key)) next.delete(key)
      else next.add(key)
    }
    this.saveCollapsed(next)
  }

  private choices(anchor: HTMLElement, options: string[], selected: string, pick: (choice: string) => void) {
    const menu = document.createElement('div')
    menu.className = 'menu'
    menu.setAttribute('role', 'menu')
    const box = anchor.getBoundingClientRect()
    for (const option of options) {
      const row = button('menu-item', t(option), () => {
        popup.close()
        pick(option)
      })
      row.setAttribute('role', 'menuitemradio')
      row.setAttribute('aria-checked', String(option === selected))
      row.append(span('launch-label', t(option)))
      if (option === selected) row.append(icon('check'))
      menu.append(row)
    }
    const popup = openPopover(
      { x: box.right, y: box.bottom + 2, onClose: () => anchor.focus({ preventScroll: true }) },
      menu
    )
    menu.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus()
  }

  private addStar(row: HTMLElement, item: Item, id: string, key = entryKey(item), filtering = !!this.needle) {
    const saved = this.favorites.includes(key)
    if (id !== key) {
      row.dataset.starKey = key
      row.draggable = !filtering
    }
    const label = t(saved ? '取消收藏 {0}' : '收藏 {0}', itemLabel(item))
    const star = button('entry-star', label, () => this.toggleFavorite(key))
    star.append(icon('star'))
    star.dataset.focus = id + '/star'
    star.setAttribute('aria-pressed', String(saved))
    const kind =
      item.kind === 'bot'
        ? '机器人'
        : item.kind === 'group'
        ? this.index?.groups.some((room) => room.key === item.key)
          ? '群聊'
          : '话题'
        : '此会话'
    const hint = !saved && kind === '此会话' ? t('仅收藏此会话') : t(saved ? '取消收藏{0}' : '收藏{0}', t(kind))
    setTip(star, hint + ' · ' + itemLabel(item))
    star.setAttribute('aria-description', hint)
    row.append(star)
    row.addEventListener('contextmenu', (event) => {
      event.preventDefault()
      event.stopPropagation()
      const menu = document.createElement('div')
      menu.className = 'menu'
      menu.setAttribute('role', 'menu')
      const label = t(saved ? '取消收藏' : '添加到收藏')
      const toggle = button('menu-item', label, () => {
        popup.close()
        if (this.favorites.includes(key) === saved) this.toggleFavorite(key)
      })
      toggle.setAttribute('role', 'menuitem')
      toggle.append(icon('star'), span('launch-label', label))
      menu.append(toggle)
      const popup = openPopover(
        { x: event.clientX, y: event.clientY, onClose: () => star.focus({ preventScroll: true }) },
        menu
      )
      toggle.focus()
    })
  }

  private changeFeed() {
    this.list.scrollTop = 0
    if (this.split.folded) this.split.show('both')
    else this.render()
  }

  private shortcut(item: Item, depth: number, favorite?: string, folder?: Folder) {
    const id = favorite ?? item.key
    const row = document.createElement('div')
    row.className = 'session-line shortcut'
    row.style.setProperty('--level', String(depth))
    const opened = folder && (!this.isFolded(item.key, folder.folded) || !!this.needle)
    const select = () => {
      this.scope = { key: item.key, label: item.label }
      this.changeFeed()
    }
    const owner = !!folder || item.kind === 'bot' || this.index?.groups.some((g) => g.key === item.key)
    const action = button('session-item', itemLabel(item), () => {
      if (folder) this.foldFolders([folder], !!opened)
      else if (item.open) this.open(item.open, action)
      else if (owner) select()
    })
    action.dataset.focus = id
    action.disabled = folder ? !!this.needle : !item.open && !owner
    const hint = navigationHint(item)
    if (hint) action.setAttribute('aria-description', hint)
    else if (!folder && !item.open && owner) action.setAttribute('aria-description', t('筛选此项的对话'))
    if (folder) {
      action.setAttribute('aria-expanded', String(!!opened))
      const arrow = span('session-toggle')
      arrow.append(icon(opened ? 'chevronDown' : 'chevron'))
      action.append(arrow)
    } else row.append(span('session-gap'))
    this.identity(action, item, folder ? (opened ? 'folderOpen' : 'folder') : undefined)
    if (folder) action.append(span('session-detail', String(folder.bots.length)))
    else if (item.detail) action.append(span('session-detail', detailText(item)))
    setTip(
      action,
      [hint, itemLabel(item), detailText(item), runnerInfo(item), action.disabled && !folder ? t('暂时无法定位') : '']
        .filter(Boolean)
        .join(' · ')
    )
    row.append(action)
    if (!folder) this.addStar(row, item, id, favorite)
    if (favorite) {
      row.classList.add('entry-favorite')
      row.style.setProperty('--row-pad', rowLayout(0, true).pad + 'px')
    }
    if (owner) {
      const c = counts(
        !folder && item.kind === 'bot' ? { ...item, count: this.feed.countsByBot.get(item.key) } : item,
        false
      )
      const title = t('查看 {0} 的对话', itemLabel(item))
      const badge = button('session-ratio shortcut-count' + (c.busy ? ' busy' : ''), title, select)
      badge.textContent = c.text
      badge.dataset.focus = id + '/chats'
      badge.setAttribute('aria-pressed', String(this.scope?.key === item.key))
      setTip(badge, c.title + ' · ' + title)
      row.append(badge)
      const items = this.feed.ownerItems.get(item.key)
      const source = item.kind === 'bot' ? 'bots' : 'groups'
      if (this.inline[source] && !folder && items?.length) {
        const branchId = source + '/' + id
        const filtered = filterItems(items, this.needle)
        const expanded = this.needle ? filtered.length > 0 : this.expanded.has(branchId)
        row.append(this.arrow(branchId, item.label, expanded))
        if (expanded && filtered.length) {
          const fragment = document.createDocumentFragment()
          fragment.append(row, this.branch(branchId, filtered, favorite ? rowLayout(0, true).pad : 12 + depth * 13))
          return fragment
        }
      }
    } else if (item.state) row.append(span('session-state ' + item.state, t(words[item.state])))
    return row
  }

  favoriteShortcut(key: string, filter: boolean) {
    const item = this.feed.lookup.get(key) ?? {
      key,
      kind: 'chat' as const,
      label: this.index || this.failed ? t('暂不可用的收藏') : t('读取收藏中…')
    }
    if (filter && !matches(item, this.needle) && !filterItems(this.feed.ownerItems.get(item.key) ?? [], this.needle).length)
      return null
    return this.shortcut(item, 0, key)
  }

  private directorySection(id: string, label: string, total: number, body: DocumentFragment) {
    const header = document.createElement('div')
    header.className = 'header directory-header'
    const visible = !!this.needle || !this.isFolded(id)
    const toggle = button('section-toggle header-title', label, () => this.fold([id]))
    toggle.dataset.focus = id
    toggle.setAttribute('aria-expanded', String(visible))
    toggle.disabled = !!this.needle
    toggle.append(
      icon(visible ? 'chevronDown' : 'chevron'),
      label,
      span('section-count', this.index ? String(total) : this.failed ? '?' : '…')
    )
    header.append(toggle)
    this.directory.append(header)
    if (visible) this.directory.append(body)
    return header
  }

  private drawDirectory(index: SessionIndex) {
    const { folders, loose } = arrangeBots(index, this.botSort)
    this.directory.replaceChildren()
    const rows = document.createDocumentFragment()
    const match = (item: Item) =>
      !this.needle || matches(item, this.needle) || filterItems(item.children ?? [], this.needle).length > 0
    let n = 0
    for (const folder of folders) {
      const key = 'bot-folder:' + folder.id
      const bots = folder.name.toLowerCase().includes(this.needle) ? folder.bots : folder.bots.filter(match)
      if (!bots.length) continue
      n += bots.length
      rows.append(
        this.shortcut({ key, kind: 'bot', label: folder.name, count: botCount(folder.bots) }, 0, undefined, folder)
      )
      if (this.needle || !this.isFolded(key, folder.folded)) {
        for (const bot of bots) rows.append(this.shortcut(bot, 1))
      }
    }
    for (const bot of loose.filter(match)) {
      rows.append(this.shortcut(bot, 0))
      n++
    }
    const head = this.directorySection(MAIN_SECTIONS.bots, t('Bots'), n, rows)
    const folded = (f: Folder) => this.isFolded('bot-folder:' + f.id, f.folded)
    const expand = folders.every(folded)
    const label = expand ? t('展开所有机器人文件夹') : t('收起所有机器人文件夹')
    const fold = button('tool header-fold', label, () => this.foldFolders(folders, !expand))
    fold.disabled = !!this.needle || !folders.length || this.isFolded(MAIN_SECTIONS.bots)
    fold.append(icon(expand ? 'expandAll' : 'collapseAll'))
    fold.dataset.focus = 'fold-bots'
    setTip(fold, label)
    const sort = button('tool bot-sort', t('机器人排序'), () => {
      this.choices(sort, ['原生分组', '名称', '最近活动'], this.botSort, (choice) => {
        this.botSort = choice as BotSort
        this.render()
        void savePreference(BOT_SORT_KEY, choice).catch(this.error)
      })
    })
    sort.append(icon('sort'))
    sort.dataset.focus = 'bot-sort'
    setTip(sort, t('机器人排序') + ' · ' + t(this.botSort))
    head.append(fold, sort)
    const groups = index.groups.filter(match)
    const rooms = document.createDocumentFragment()
    for (const room of groups) rooms.append(this.shortcut(room, 0))
    this.directorySection(MAIN_SECTIONS.rooms, t('群聊'), groups.length, rooms)
    return folders
  }

  private drawChats(index: SessionIndex, folders: Folder[]) {
    const feed = this.feed.rows
    const tab = this.tabs.active
    const query = this.query
    let visible = feed
    const workspace = this.scope?.workspace
    this.worktreeNodes.clear()
    const extra: Item[] = []
    if (this.scope) {
      const key = this.scope.key
      const folder = folders.find((f) => 'bot-folder:' + f.id === key)
      const owners = folder?.bots ?? [...index.bots, ...index.groups].filter((i) => i.key === key)
      visible = workspace ? [] : forOwners(feed, owners)
      if (!folder && owners[0]?.kind === 'bot')
        extra.push(...(owners[0].children ?? []).filter((i) => i.kind !== 'chat'))
      const clear = button('session-scope', t('取消对话筛选'), () => {
        this.scope = null
        this.changeFeed()
      })
      clear.append(span('session-title', folder?.name ?? owners[0]?.label ?? this.scope.label), icon('close'))
      clear.dataset.focus = 'scope'
      setTip(clear, t('取消筛选，返回{0}', tabName(tab)))
      this.tabs.render(clear)
    } else {
      visible = feed.filter(c => matchesTab(tab, c))
      this.tabs.render()
    }
    // Status filters apply to deduplicated threads, not nested shortcuts.
    const unreadOnly = !workspace && query === t('未读').toLowerCase()
    if (unreadOnly) visible = visible.filter(c => c.item.unread)
    const flat = unreadOnly || (!this.scope && tab.statuses.length > 0)
    const items = filterItems(
      workspace ? this.workspaceItems(index, workspace.id, workspace.worktrees)
        : visible.map(c => flat ? { ...c.item, children: [] } : c.item),
      unreadOnly ? '' : query
    )
    const heading = t(workspace?.worktrees ? '工作树' : workspace ? '会话与标签' : '对话')
    const title = button('section-toggle header-title', heading, () =>
      this.split.show(this.split.folded ? 'both' : 'main')
    )
    title.append(
      icon(this.split.folded ? 'chevron' : 'chevronDown'),
      heading,
      span('section-count', this.index ? String(items.length) : this.failed ? '?' : '…')
    )
    if (index.limited) {
      const hint = t('公开清单不含群聊、话题和完整标签。请在 Orca 中查看。')
      title.setAttribute('aria-description', hint)
      setTip(title, hint)
    }
    title.dataset.focus = 'chats'
    title.setAttribute('aria-expanded', String(!this.split.folded))
    this.titleSlot.replaceChildren(title)
    this.controls.replaceChildren()
    if (this.failed || index.warnings.length) {
      const issue = index.warnings.map(notice).join(' · ') || t('对话加载失败')
      const retry = button('tool session-retry', issue + t('，重试'), () => void this.refresh())
      retry.textContent = '!'
      setTip(retry, issue + ' · ' + t('点击重试'))
      this.controls.append(retry)
    }
    const maximize = this.split.maximized
    const label = maximize ? t('恢复双面板') : t('最大化对话面板')
    const zoom = button('tool', label, () => this.split.show(maximize ? 'both' : 'chats'))
    zoom.append(icon(maximize ? 'collapseAll' : 'expandAll'))
    zoom.dataset.focus = 'zoom'
    setTip(zoom, label)
    if (!workspace) {
      const caption = span('session-caption', t(index.limited ? '基础清单' : '最近活动'))
      if (index.limited) setTip(caption, t('公开清单不含群聊、话题和完整标签。请在 Orca 中查看。'))
      this.controls.append(caption)
    }
    this.controls.append(this.tabs.settings, zoom)
    const body = document.createDocumentFragment()
    if (items.length) body.append(this.draw(items, 0, workspace ? 'detail/' + this.scope!.key : 'feed'))
    else if (!this.index) body.append(span('session-heading', t(this.failed ? '对话加载失败，点击上方重试' : '正在加载对话…')))
    else if (query) {
      const empty = span('session-heading', t(workspace ? '未找到匹配的内容' : '未找到匹配的对话'))
      const clear = button('clear-chat-query', t('清空搜索'), () => this.clearSearch.click())
      clear.textContent = t('清空搜索')
      empty.append(clear)
      body.append(empty)
    } else {
      const message = index.limited ? t('公开清单不含群聊、话题和完整标签。请在 Orca 中查看。')
        : workspace ? t('暂无可显示的内容') : this.scope ? t('还没有对话') : emptyTabText(tab)
      body.append(span('session-heading', message))
    }
    const more = unreadOnly ? [] : filterItems(extra, query)
    if (more.length) body.append(span('session-heading', t('相关工作区与标签')), this.draw(more, 0, 'extra'))
    this.list.replaceChildren(body)
  }

  restoreSort(sort: BotSort) {
    this.botSort = sort
  }

  begin(
    filter: string,
    density: string,
    collapsed: ReadonlySet<string>,
    favorites: readonly string[],
    projects: TreeNode[],
    inline: InlineChildren
  ) {
    this.inline = inline
    this.focused = (document.activeElement as HTMLElement | null)?.dataset.focus ?? null
    this.needle = filter.trim().toLowerCase()
    this.collapsed = collapsed
    this.favorites = favorites
    this.list.dataset.density = this.directory.dataset.density = density
    const index = this.index ?? { bots: [], groups: [], threads: [], workspaces: {}, warnings: [], partial: true }
    if (this.indexedTree !== projects) {
      this.projects = new Map(projectsOf(projects).map((project) => [project.workspaceId, project]))
      this.avatars.index(index, projects)
      this.indexedTree = projects
    }
    this.folders = this.drawDirectory(index)
    this.drawChats(index, this.folders)
  }

  // Folding the upper pane must not disturb a lower scope, its scroll or its nested rows.
  private inlineKey(key: string) {
    return (
      (this.inline.sessions && key.startsWith('ws/')) ||
      (this.inline.bots && key.startsWith('bots/')) ||
      (this.inline.groups && key.startsWith('groups/'))
    )
  }

  get hasInlineChildren() {
    return [...this.expanded].some((key) => this.inlineKey(key))
  }

  collapseInline() {
    const open = [...this.expanded].filter((key) => this.inlineKey(key))
    for (const key of open) this.expanded.delete(key)
    return open
  }

  restoreInline(open: readonly string[]) {
    for (const key of open) this.expanded.add(key)
  }

  private arrow(id: string, name: string, expanded: boolean) {
    const label = t(expanded ? '收起 {0} 的子项' : '展开 {0} 的子项', name)
    const arrow = button('inline-toggle', label, () => this.toggle(id))
    arrow.dataset.focus = id + '/expand'
    arrow.disabled = !!this.needle
    arrow.setAttribute('aria-expanded', String(expanded))
    arrow.append(icon(expanded ? 'chevronDown' : 'chevron'))
    setTip(arrow, label)
    return arrow
  }

  private branch(id: string, items: Item[], indent: number) {
    const block = document.createElement('div')
    block.className = 'session-branch'
    block.style.setProperty('--indent', indent + 'px')
    block.append(this.draw(items, 0, id, false))
    return block
  }

  showWorkspace(node: WorkspaceNode) {
    const worktrees = isProjectFolder(node)
    this.scope = { key: node.key, label: node.label, workspace: { id: node.workspaceId, worktrees } }
    this.changeFeed()
  }

  // Resolve by workspace ID on each inventory change. Do not retain stale targets or
  // filter the global feed by title: it omits shells, documents and inactive worktrees.
  private workspaceItems(index: SessionIndex, id: string, worktrees: boolean) {
    if (!worktrees) return index.workspaces[id]?.children ?? []
    const project = this.projects.get(id)
    if (!project) return []
    const nodes = project.children.length ? project.children : [project]
    return nodes.flatMap((node): Item[] => {
      if (node.kind !== 'workspace') return []
      const item = index.workspaces[node.workspaceId]
      if (item) this.worktreeNodes.set(item.key, node)
      const detail = [node.primary ? t('主工作树') : '', node.detail].filter(Boolean).join(' · ')
      return item
        ? [{ ...item, label: node.label, detail }]
        : [{ key: node.key, kind: 'workspace', label: node.label, detail: t('暂不可用') }]
    })
  }

  decorate(row: Row, el: HTMLElement, flat: boolean, node: WorkspaceNode) {
    const project = isProjectFolder(node)
    const entry = this.index?.workspaces[node.workspaceId]
    if (!project && !entry && !this.failed && !this.index) return
    const children = entry?.children ?? []
    const c = counts(entry ?? { key: '', kind: 'workspace', label: '' }, !entry || !!this.index?.partial)
    const id = 'ws/' + node.key
    const title = t(project ? '查看 {0} 的工作树' : '查看 {0} 的会话与标签', node.label)
    const badge = button('session-count' + (!project && entry?.count?.running ? ' busy' : ''), title, () =>
      this.showWorkspace(node)
    )
    badge.dataset.focus = id
    badge.disabled = !project && !children.length
    badge.setAttribute('aria-pressed', String(this.scope?.key === node.key))
    if (project) {
      const total = this.projects.get(node.workspaceId)?.children.length ?? node.children.length
      badge.append(icon('branch'), String(total))
      setTip(badge, title + ' · ' + t('{0} 个工作树，含主工作树', total))
    } else {
      badge.append(c.text)
      setTip(badge, c.title + (children.length ? ' · ' + t('在对话面板查看') : ''))
    }
    el.append(badge)
    if (project || !this.inline.sessions || !children.length) return
    const filtered = filterItems(children, this.needle)
    const expanded = this.needle ? filtered.length > 0 : this.expanded.has(id)
    el.append(this.arrow(id, node.label, expanded))
    if (expanded && filtered.length) el.after(this.branch(id, filtered, rowLayout(row.depth, flat).pad))
  }

  restoreFocus() {
    if (!this.focused) return
    document
      .querySelector<HTMLElement>('[data-focus="' + CSS.escape(this.focused) + '"]')
      ?.focus({ preventScroll: true })
  }
}
