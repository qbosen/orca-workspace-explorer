import { assert, test } from 'orca/testing'
import { language, setLanguage } from './i18n'
import { defaultTabs, emptyTabText, matchesTab, moveEntry, resolveTabs, tabName, tabPreview, tabRows, validTabs, visibleTab } from './conversation-tabs'
import { createLocalConfig } from './local-config'
import type { Conversation } from './conversations'

test('localize presets and matching rules without rewriting user names or stored filters', () => {
  const prior = language()
  const [all, unread, running, either, bot, , , floating] = defaultTabs().entries.filter(visibleTab)
  const custom = { ...either, name: '运行中 + 未读', sources: bot.sources }
  try {
    setLanguage('zh')
    assert.equal(tabPreview(all), '显示所有对话。')
    assert.equal(tabPreview(either), '显示所有运行中或未读的对话。')
    assert.equal(tabName(bot), '机器人')
    assert.equal(tabName(floating), '浮动对话')
    assert.equal(emptyTabText(unread), '没有未读对话')
    assert.equal(emptyTabText(running), '当前没有运行中的对话')
    assert.equal(emptyTabText(custom), '当前没有符合条件的对话')
    setLanguage('en')
    assert.equal(tabName(bot), 'Bots')
    assert.equal(tabName(floating), 'Floating chats')
    assert.equal(tabPreview(floating), 'Show all chats from the floating workspace.')
    assert.equal(tabPreview(custom), 'Show chats from bots that are running or unread.')
    assert.equal(tabName(custom), '运行中 + 未读')
    assert.deepEqual(custom.sources, ['Bot'])
  } finally {
    setLanguage(prior)
  }
})

test('combine sources and statuses independently, including a Bot that is also a project', () => {
  const [all, unread, running, either, bot, group, project] = defaultTabs().entries.filter(visibleTab)
  const row: Conversation = {
    source: 'Bot', alsoProject: true, owners: new Set(),
    item: { kind: 'chat', key: 'a', label: 'a', state: 'working', unread: true }
  }
  for (const tab of [all, unread, running, either, bot, project]) assert.ok(matchesTab(tab, row))
  assert.ok(!matchesTab(group, row))
  row.item.unread = false
  assert.ok(!matchesTab(unread, row))
  assert.ok(matchesTab(either, row))
  const mixed = { ...either, sources: [...group.sources, ...project.sources] }
  assert.ok(matchesTab(mixed, row))
  row.alsoProject = false
  assert.ok(!matchesTab(mixed, row))
  row.source = '群聊'
  row.item.state = 'done'
  assert.ok(!matchesTab(mixed, row))
  row.source = 'Floating'
  assert.ok(matchesTab(all, row))
})

test('a trailing break, hidden entries, selected tab and cross-row moves round trip', () => {
  const entries = defaultTabs(true).entries
  entries.push({ kind: 'break', id: 'b1' })
  assert.deepEqual(tabRows(entries).map(r => r.tabs.length), [7, 0])
  const split = moveEntry(entries, 8, 3)
  const moved = moveEntry(split, 0, split.length)
  assert.deepEqual(tabRows(moved).map(r => r.tabs.length), [2, 5])
  const saved = { active: 'running', entries: moved }
  assert.ok(validTabs(saved))
  assert.deepEqual(createLocalConfig({ 'conversationTabs:v1': saved }).tabs, saved)
  assert.equal(moveEntry(entries, 1, 2), entries)
})

test('tab edits keep a visible selection and reject hiding or removing the last visible tab', () => {
  const [all, unread] = defaultTabs().entries.filter(visibleTab)
  const divider = { kind: 'break' as const, id: 'break' }
  const hidden = { ...all, hidden: true }
  const entries = [hidden, divider, unread]
  const next = resolveTabs({ entries, active: all.id })!
  assert.equal(next.active, unread)
  assert.equal(next.onlyVisible, unread)
  assert.deepEqual(next.layout, { entries, active: unread.id })
  assert.ok(validTabs(next.layout))
  assert.equal(resolveTabs({ entries: [hidden, divider], active: unread.id }), null)
  assert.equal(resolveTabs({ entries: [hidden, divider, { ...unread, hidden: true }], active: unread.id }), null)
  const restored = resolveTabs({ entries: [all, divider, unread], active: unread.id })!
  assert.equal(restored.onlyVisible, null)
  assert.equal(restored.active, unread)
})

test('reject corrupt layout, duplicate ids, hidden selections and unexpected backup content', () => {
  const layout = defaultTabs()
  const entries = layout.entries
  for (const bad of [null, {}, { ...layout, query: 'private' }, { ...layout, entries: [] },
    { ...layout, entries: [...entries, entries[0]] }, { ...layout, active: 'nope' },
    ...[{ hidden: true }, { statuses: ['invalid'] }, { sources: ['全部'] }, { extra: true }].map(change =>
      ({ ...layout, entries: [{ ...entries[0], ...change }, ...entries.slice(1)] }))]) {
    assert.ok(!validTabs(bad))
    assert.deepEqual(createLocalConfig({ 'conversationTabs:v1': bad }).tabs, defaultTabs())
  }
})
