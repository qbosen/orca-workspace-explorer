import { assert, test } from 'orca/testing'
import { createLocalConfig, loadLocalConfig } from './local-config'
import { defaultTabs } from './conversation-tabs'
import { HIDDEN_SECTION_KEY } from './hidden'

test('fresh installs generate independent defaults with no external requests', () => {
  const config = createLocalConfig()
  assert.equal(config.tree.display.density, 'compact')
  assert.equal(config.tree.display.group, 'folder')
  assert.equal(config.tree.display.detail, 'branch')
  assert.equal(config.favoritesInMain, false)
  assert.deepEqual(config.tabs, defaultTabs())
  assert.deepEqual(config.inlineChildren, { bots: true, groups: true, worktrees: true, sessions: true })
  assert.equal(config.pane, 'main')
  assert.equal(config.botSort, '原生分组')
  assert.equal(config.split, 0.6)
  assert.equal(config.remoteIcons, false)
  assert.deepEqual([...config.tree.collapsed], [HIDDEN_SECTION_KEY])
  config.tree.favorites.push('ws:demo')
  config.tree.collapsed.clear()
  assert.deepEqual(createLocalConfig().tree.favorites, [])
  assert.ok(createLocalConfig().tree.collapsed.has(HIDDEN_SECTION_KEY))
  assert.deepEqual(createLocalConfig().layout, [])
})

test('the panel reads only local preference keys and restores a nested favorite', async () => {
  const stored: Record<string, unknown> = {
    'favorites:v1': ['ws:x', 'ws:x'],
    'favoriteFolders:v1': [
      { id: 'favdir:one', name: 'Docs', parent: '' },
      { id: 'ws:x', parent: 'favdir:one' }
    ],
    'explorerTab:v1': 'favorites',
    'favoritesInMain:v1': true,
    'inlineChildren:v1': false,
    'showFloating:v1': false,
    'bot-sort:v1': '名称',
    'split:v1': 0.47,
    'display:v1': { density: 'comfort' },
    'remoteIcons:v1': true
  }
  const reads: string[] = []
  const config = await loadLocalConfig(async (key) => {
    reads.push(key)
    return stored[key]
  })
  assert.deepEqual(
    reads.sort(),
    [
      'collapsed',
      'favorites:v1',
      'hidden:v1',
      'display:v1',
      'groups:v1',
      'manualOrder:v1',
      'favoriteFolders:v1',
      'explorerTab:v1',
      'favoritesInMain:v1',
      'inlineChildren:v1',
      'language:v1',
      'conversationTabs:v1',
      'showFloating:v1',
      'bot-sort:v1',
      'split:v1',
      'remoteIcons:v1'
    ].sort()
  )
  assert.equal(config.layout[1].parent, 'favdir:one')
  assert.deepEqual(config.tree.favorites, ['ws:x'])
  assert.equal(config.pane, 'favorites')
  assert.equal(config.favoritesInMain, true)
  assert.deepEqual(config.inlineChildren, { bots: false, groups: false, worktrees: false, sessions: false })
  assert.deepEqual(config.tabs, defaultTabs(true))
  assert.equal(config.split, 0.47)
  assert.equal(config.botSort, '名称')
  assert.equal(config.tree.display.density, 'comfort')
  assert.equal(config.remoteIcons, true)
})

test('inline expansion is independent for each kind, with safe defaults for unknown fields', () => {
  const config = createLocalConfig({ 'inlineChildren:v1': { bots: false, groups: 'off', worktrees: true, sessions: false, unknown: true } })
  assert.deepEqual(config.inlineChildren, { bots: false, groups: true, worktrees: true, sessions: false })
})

test('invalid fields fall back individually and never implicitly opt into network access', () => {
  const config = createLocalConfig({
    'remoteIcons:v1': 'true',
    'explorerTab:v1': 'bad',
    'favoritesInMain:v1': 'true',
    'showFloating:v1': 0,
    'bot-sort:v1': 42,
    'split:v1': NaN,
    'favorites:v1': ['entry:sample'],
    'texts:v1': 'private'
  })
  assert.equal(config.remoteIcons, false)
  assert.equal(config.pane, 'main')
  assert.equal(config.botSort, '原生分组')
  assert.equal(config.split, 0.6)
  assert.equal(config.favoritesInMain, false)
  assert.deepEqual(config.tabs, defaultTabs())
  assert.deepEqual(config.layout, [{ id: 'entry:sample', parent: '' }])
  assert.ok(!JSON.stringify(config).includes('private'))
})
