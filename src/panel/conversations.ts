import { t } from './i18n'
import type { BotFolder, Item, SessionIndex } from '../sessions'

export const sources = ['全部', 'Bot', '群聊', 'Floating', '项目'] as const
export type Source = (typeof sources)[number]
export type BotSort = '原生分组' | '名称' | '最近活动'
export type Conversation = {
  item: Item
  source: Exclude<Source, '全部'>
  alsoProject?: boolean
  owners: Set<string>
}
export type Folder = BotFolder & { bots: Item[] }
export const entryKey = (item: Item) => 'entry:' + (item.threadKey ?? item.key)

// The mirror can contain group rooms, hosts that are down and stale keys. Keep the
// original membership order for known bots and leave every other bot accessible.
export function arrangeBots(index: SessionIndex, sort: BotSort = '原生分组') {
  const remaining = new Map(index.bots.map((bot) => [bot.sidebarId ?? bot.key, bot]))
  const order = (items: Item[]) => {
    if (sort === '名称') return items.sort((a, b) => a.label.localeCompare(b.label))
    if (sort === '最近活动') {
      const latest = (b: Item) => Math.max(0, ...(b.children ?? []).map((c) => c.at ?? 0))
      return items.sort((a, b) => latest(b) - latest(a))
    }
    return items
  }
  const folders: Folder[] = []
  for (const folder of index.folders ?? []) {
    const bots: Item[] = []
    for (const id of folder.keys) {
      const bot = remaining.get(id)
      if (!bot) continue
      bots.push(bot)
      remaining.delete(id)
    }
    if (bots.length) folders.push({ ...folder, bots: order(bots) })
  }
  return { folders, loose: order([...remaining.values()]) }
}

// Counts include every accessible thread. The feed also needs to know whether
// the only path to a thread was through a linked workspace.
function visitBotSessions(bot: Item, accept: (item: Item, workspace?: Item) => void) {
  function visit(item: Item, root: boolean, workspace?: Item) {
    if (item.kind === 'workspace') workspace = item
    if (item.threadKey || (root && item.kind === 'chat')) accept(item, workspace)
    for (const child of item.children ?? []) visit(child, false, workspace)
  }
  for (const item of bot.children ?? []) visit(item, true)
}

// A group member's private execution session is a reference to the room. Several
// bots and a project can all lead to the same conversation without adding rows.
export function conversations(index: SessionIndex): Conversation[] {
  const unique = new Map<string, Conversation>()
  const threads = new Map(index.threads.map(item => [entryKey(item), item]))
  function add(item: Item, source: Conversation['source'], owner?: Item) {
    const key = entryKey(item)
    let row = unique.get(key)
    if (!row) {
      row = { item, source, owners: new Set() }
      unique.set(key, row)
    } else if ((item.at ?? 0) > (row.item.at ?? 0)) {
      row.item = { ...row.item, at: item.at }
    }
    if (source === '项目' && row.source !== source) row.alsoProject = true
    if (owner) row.owners.add(owner.key)
    return row
  }
  for (const group of index.groups) {
    for (const room of [group, ...(group.children ?? []).filter((c) => c.kind === 'group')]) {
      add(
        {
          ...room,
          detail: room === group ? t('群聊') : group.label,
          children: room.children?.filter((c) => c.kind !== 'group') ?? []
        },
        '群聊',
        group
      )
    }
  }
  // Direct chat and worker records take precedence over project rows. A
  // workspace shortcut only contributes to scoped filters when a row exists.
  const shortcuts: { item: Item; bot: Item; workspace?: Item }[] = []
  for (const bot of index.bots) {
    visitBotSessions(bot, (item, workspace) => {
      if (item.botConflict || (workspace && (item.botKey ?? workspace.botKey) !== bot.key)) {
        shortcuts.push({ item, bot, workspace })
        return
      }
      // A dispatched pane keeps its own target but shares the conversation's
      // unread mark. A direct Bot chat has its own read state.
      const thread = item.botKey ? threads.get(entryKey(item)) : undefined
      const detail = thread?.key === item.key && !thread.floating && thread.detail
        ? bot.label + ' · ' + thread.detail
        : [bot.label, workspace?.label, bot.server].filter(Boolean).join(' · ')
      const chat = { ...item, botKey: bot.key, detail }
      if (thread?.unread) chat.unread = true
      add(chat, 'Bot', bot)
    })
  }
  for (const thread of index.threads) add(thread, thread.floating ? 'Floating' : '项目')
  for (const { item, bot, workspace } of shortcuts) {
    const row = unique.get(entryKey(item))
    if (row) {
      row.owners.add(bot.key)
    } else {
      // A partial feed or a disputed worker can have only the pane copy.
      add({ ...item, detail: workspace?.label ?? item.detail }, item.floating ? 'Floating' : '项目', bot)
    }
  }
  return [...unique.values()].sort((a, b) => (b.item.at ?? 0) - (a.item.at ?? 0))
}

// Build all views of one inventory at the same time, even when row drawing is deferred.
export function conversationFeed(index: SessionIndex | null) {
  const rows = index ? conversations(index) : []
  const countsByBot = new Map((index?.bots ?? []).map(bot => [bot.key, botCount([bot])]))
  const ownerItems = new Map<string, Item[]>()
  const lookup = new Map<string, Item>()
  for (const row of rows) {
    lookup.set(entryKey(row.item), row.item)
    for (const key of row.owners) {
      const items = ownerItems.get(key) ?? []
      items.push(row.item)
      ownerItems.set(key, items)
    }
  }
  if (index) for (const owner of [...index.bots, ...index.groups]) lookup.set(entryKey(owner), owner)
  return { index, rows, countsByBot, ownerItems, lookup }
}

export function forOwners(feed: Conversation[], owners: Item[]) {
  const keys = new Set(owners.map((o) => o.key))
  return feed.filter((c) => [...c.owners].some((k) => keys.has(k)))
}

export function botCount(bots: Item[]): Item['count'] {
  if (!bots.some((b) => b.count)) return
  const sessions = new Map<string, boolean>()
  let uncertain = false
  for (const bot of bots) {
    if (!bot.count || bot.count.uncertain) uncertain = true
    visitBotSessions(bot, (item) => {
      const key = entryKey(item)
      sessions.set(key, sessions.get(key) === true || item.state === 'working')
      if (item.state === 'unknown') uncertain = true
    })
  }
  return {
    running: [...sessions.values()].filter(Boolean).length,
    total: sessions.size,
    ...(uncertain ? { uncertain: true } : {})
  }
}

export function splitRatio(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(0.9, Math.max(0.1, value)) : 0.6
}
