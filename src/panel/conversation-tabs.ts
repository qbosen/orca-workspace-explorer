import type { Conversation } from './conversations'
import { sources } from './conversations'
import { language, t } from './i18n'

export const statusNames = {
  unread: '未读', working: '运行中', waiting: '等待', blocked: '待授权', done: '已完成', failed: '失败'
}
export type TabStatus = keyof typeof statusNames
type Origin = Conversation['source']
export const origins = sources.filter((s): s is Origin => s !== '全部')
export const statuses = Object.keys(statusNames) as TabStatus[]
export const originName = (s: Origin) => t(s === 'Floating' ? '浮动工作区' : s === 'Bot' ? 'Bots' : s)

export type ConversationTab = {
  id: string
  kind: 'tab'
  name: string
  sources: Origin[]
  statuses: TabStatus[]
  hidden: boolean
}
export type TabEntry = ConversationTab | { id: string; kind: 'break' }
export type TabLayout = { active: string; entries: TabEntry[] }

const names: Record<string, string> = {
  all: '全部', unread: '未读', running: '运行中', attention: '运行中或未读',
  bots: 'Bots', groups: '群聊', projects: '项目', floating: '浮动对话'
}
// Empty names track the interface language. Never translate a user-entered name.
export const tabName = (tab: ConversationTab) => tab.name || t(names[tab.id])
const lists = {
  zh: { sources: new Intl.ListFormat('zh'), statuses: new Intl.ListFormat('zh', { type: 'disjunction' }) },
  en: { sources: new Intl.ListFormat('en'), statuses: new Intl.ListFormat('en', { type: 'disjunction' }) }
}

export function describeTab(tab: ConversationTab) {
  const list = lists[language()]
  const from = list.sources.format(tab.sources.map(originName)) || t('全部来源')
  const filter = list.statuses.format(tab.statuses.map(s => t(statusNames[s]))) || t('全部状态')
  return from + ' · ' + filter
}

// The editor uses a sentence, while the settings list needs a compact summary.
export function tabPreview(tab: ConversationTab) {
  const list = lists[language()]
  const english = language() === 'en'
  const from = list.sources.format(tab.sources.map(s => {
    if (english && s === 'Floating') return 'the floating workspace'
    return english ? originName(s).toLowerCase() : originName(s)
  }))
  const states = list.statuses.format(tab.statuses.map(s => {
    if (english && s === 'blocked') return 'awaiting permission'
    if (english && s === 'done') return 'completed'
    if (!english && s === 'waiting') return '等待中'
    return english ? t(statusNames[s]).toLowerCase() : t(statusNames[s])
  }))
  if (!from && !states) return t('显示所有对话。')
  if (!from) return t('显示所有{0}的对话。', states)
  if (!states) return t('显示来自{0}的所有对话。', from)
  return t('在{0}中，显示{1}的对话。', from, states)
}

export function emptyTabText(tab: ConversationTab) {
  if (!tab.sources.length) {
    if (!tab.statuses.length) return t('还没有对话')
    if (tab.statuses.length === 1 && tab.statuses[0] === 'unread') return t('没有未读对话')
    if (tab.statuses.length === 1 && tab.statuses[0] === 'working') return t('当前没有运行中的对话')
  }
  return t('当前没有符合条件的对话')
}

export function defaultTabs(hideFloating = false): TabLayout {
  const tab = (id: string, sources: Origin[] = [], statuses: TabStatus[] = []): ConversationTab =>
    ({ id, kind: 'tab', name: '', sources, statuses, hidden: id === 'floating' && hideFloating })
  return {
    active: 'all',
    entries: [
      tab('all'), tab('unread', [], ['unread']), tab('running', [], ['working']),
      tab('attention', [], ['working', 'unread']), tab('bots', ['Bot']), tab('groups', ['群聊']),
      tab('projects', ['项目']), tab('floating', ['Floating'])
    ]
  }
}

export function matchesTab(tab: ConversationTab, { source, item, alsoProject }: Conversation) {
  return (!tab.sources.length || tab.sources.includes(source) || (alsoProject === true && tab.sources.includes('项目'))) &&
    (!tab.statuses.length || tab.statuses.some(s => s === 'unread' ? item.unread : s === item.state))
}

export const visibleTab = (e: TabEntry): e is ConversationTab => e.kind === 'tab' && !e.hidden

// Keep the original order (including breaks and hidden tabs) when choosing
// a replacement. An edit with no visible tab must never reach storage.
export function resolveTabs(layout: TabLayout) {
  const visible = layout.entries.filter(visibleTab)
  if (!visible.length) return null
  const active = visible.find(tab => tab.id === layout.active) ?? visible[0]
  return {
    layout: active.id === layout.active ? layout : { ...layout, active: active.id },
    active,
    onlyVisible: visible.length === 1 ? active : null
  }
}

// Preserve empty rows in the editor so a trailing break is a drop target even after a restart.
export function tabRows(entries: TabEntry[]) {
  const rows: { start: number; tabs: ConversationTab[] }[] = [{ start: 0, tabs: [] }]
  entries.forEach((entry, i) => {
    if (entry.kind === 'break') rows.push({ start: i + 1, tabs: [] })
    else if (!entry.hidden) rows[rows.length - 1].tabs.push(entry)
  })
  return rows
}

// The insertion slot refers to the original order, including hidden tabs and breaks.
export function moveEntry(entries: TabEntry[], from: number, slot: number) {
  if (from < 0 || from >= entries.length || slot < 0 || slot > entries.length || slot === from || slot === from + 1)
    return entries
  const copy = entries.slice()
  const [item] = copy.splice(from, 1)
  copy.splice(slot > from ? slot - 1 : slot, 0, item)
  return copy
}

function subset(value: unknown, allowed: readonly string[]) {
  return Array.isArray(value) && value.length === new Set(value).size && value.every(v => allowed.includes(v))
}

// Shared by panel restore and the worker's backup allowlist. A search or permission cannot ride along.
export function validTabs(value: unknown): value is TabLayout {
  if (!value || typeof value !== 'object') return false
  const layout = value as TabLayout
  if (Object.keys(layout).length !== 2 || !Array.isArray(layout.entries)) return false
  const ids = new Set<string>()
  for (const entry of layout.entries) {
    if (!entry || typeof entry.id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(entry.id) || ids.has(entry.id)) return false
    ids.add(entry.id)
    if (entry.kind === 'break' && Object.keys(entry).length === 2) continue
    if (entry.kind !== 'tab' || Object.keys(entry).length !== 6 || typeof entry.hidden !== 'boolean' ||
      typeof entry.name !== 'string' || entry.name.length > 48 ||
      !(entry.name.trim() || (entry.name === '' && Object.hasOwn(names, entry.id))) ||
      !subset(entry.sources, origins) || !subset(entry.statuses, statuses)) return false
  }
  return layout.entries.some(e => visibleTab(e) && e.id === layout.active)
}
