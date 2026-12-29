// New installations start from code defaults. Only the current plugin's storage
// is queried, and the individual controls save changes under the same keys.
import { REMOTE_ICONS_KEY } from '../types'
import { splitRatio, type BotSort } from './conversations'
import { defaultTabs, validTabs } from './conversation-tabs'
import { parseDisplay } from './display'
import { LAYOUT_KEY, PANE_KEY, restoreLayout } from './favorite-tree'
import { parseFavorites } from './favorites'
import { GROUPS_STORAGE_KEY, parseGroups } from './groups'
import { parseCollapsed, parseHidden } from './hidden'
import { parseManualOrder } from './manual-order'

export const COLLAPSED_KEY = 'collapsed'
export const DISPLAY_KEY = 'display:v1'
export const MANUAL_ORDER_KEY = 'manualOrder:v1'
export const FAVORITES_KEY = 'favorites:v1'
export const HIDDEN_KEY = 'hidden:v1'
export const SPLIT_KEY = 'split:v1'
export const BOT_SORT_KEY = 'bot-sort:v1'
export const FAVORITES_IN_MAIN_KEY = 'favoritesInMain:v1'
export const LANGUAGE_KEY = 'language:v1'
export const INLINE_CHILDREN_KEY = 'inlineChildren:v1'
export const TABS_KEY = 'conversationTabs:v1'
// Old snapshots are validated as a whole, so this key must remain readable.
export const LEGACY_FLOATING_KEY = 'showFloating:v1'

export const inlineKinds = ['bots', 'groups', 'worktrees', 'sessions'] as const
export type InlineChildren = Record<(typeof inlineKinds)[number], boolean>

export function parseInlineChildren(value: unknown): InlineChildren {
  // Early builds stored a single switch. Read it without rewriting the user's preferences.
  const saved = value && typeof value === 'object' ? (value as Partial<InlineChildren>) : {}
  const enabled = (key: keyof InlineChildren) => value !== false && saved[key] !== false
  return {
    bots: enabled('bots'),
    groups: enabled('groups'),
    worktrees: enabled('worktrees'),
    sessions: enabled('sessions')
  }
}

export const preferenceKeys = [
  COLLAPSED_KEY,
  DISPLAY_KEY,
  MANUAL_ORDER_KEY,
  FAVORITES_KEY,
  HIDDEN_KEY,
  GROUPS_STORAGE_KEY,
  LAYOUT_KEY,
  PANE_KEY,
  FAVORITES_IN_MAIN_KEY,
  INLINE_CHILDREN_KEY,
  LANGUAGE_KEY,
  TABS_KEY,
  LEGACY_FLOATING_KEY,
  SPLIT_KEY,
  BOT_SORT_KEY
] as const

const keys = [...preferenceKeys, REMOTE_ICONS_KEY]

export function createLocalConfig(values: Record<string, unknown> = {}) {
  const locale = values[LANGUAGE_KEY]
  const language: 'zh' | 'en' | null = locale === 'zh' || locale === 'en' ? locale : null
  const favorites = parseFavorites(values[FAVORITES_KEY])
  const tabs = values[TABS_KEY]
  const sort = values[BOT_SORT_KEY]
  const botSort: BotSort = sort === '名称' || sort === '最近活动' ? sort : '原生分组'
  return {
    tree: {
      collapsed: parseCollapsed(values[COLLAPSED_KEY]),
      display: parseDisplay(values[DISPLAY_KEY]),
      manualOrder: parseManualOrder(values[MANUAL_ORDER_KEY]),
      favorites,
      hidden: parseHidden(values[HIDDEN_KEY]),
      groups: parseGroups(values[GROUPS_STORAGE_KEY])
    },
    language,
    layout: restoreLayout(values[LAYOUT_KEY], favorites),
    favoritesInMain: values[FAVORITES_IN_MAIN_KEY] === true,
    inlineChildren: parseInlineChildren(values[INLINE_CHILDREN_KEY]),
    tabs: validTabs(tabs) ? tabs : defaultTabs(values[LEGACY_FLOATING_KEY] === false),
    pane: values[PANE_KEY] === 'favorites' ? 'favorites' : 'main',
    split: splitRatio(values[SPLIT_KEY]),
    botSort,
    remoteIcons: values[REMOTE_ICONS_KEY] === true
  }
}

export async function loadLocalConfig(get: (key: string) => Promise<unknown>) {
  const entries = await Promise.all(keys.map(async (key) => [key, await get(key)] as const))
  return createLocalConfig(Object.fromEntries(entries))
}
