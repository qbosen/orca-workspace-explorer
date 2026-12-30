import { assert, test } from 'orca/testing'
import { buildIndex, type Inventory } from '../sessions'
import { localInventory, otherHosts } from '../session-source'
import { arrangeBots, botCount, conversations, entryKey, forOwners, splitRatio } from './conversations'
import { toggleFavorite } from './favorites'
import { moveFavorite, restoreLayout } from './favorite-tree'

function index(data: Partial<Inventory>) {
  return buildIndex(
    {
      worktrees: [],
      snapshots: [],
      agents: [],
      terminals: [],
      bots: [],
      groups: [],
      warnings: [],
      partial: false,
      ...data
    },
    new Map()
  )
}

test('native folders retain their order, leave loose bots visible and ignore stale or duplicate keys', () => {
  const bots = ['A', 'B', 'C', 'D'].map((id) => ({ name: id, id, chats: [] }))
  const view = index({
    bots,
    folders: [
      { id: '1', name: 'group', folded: true, keys: ['local/C', 'local/B', 'local/missing'] },
      { id: '2', name: 'other', folded: false, keys: ['local/B', 'local/D'] }
    ]
  })
  const { folders, loose } = arrangeBots(view)
  assert.deepEqual(
    folders.map((f) => f.bots.map((b) => b.label)),
    [['C', 'B'], ['D']]
  )
  assert.ok(folders[0].folded)
  assert.equal(loose[0].label, 'A')
  assert.equal(arrangeBots(view, '名称').folders[0].bots[0].label, 'B')
  assert.equal(arrangeBots(view).folders[0].bots[0].label, 'C')
})

test('roster preserves native folder ids and matches paired bots by execution host, even for identical bot ids', async () => {
  const local = await localInventory(async (method) => {
    if (method === 'bots.list')
      return {
        bots: [{ id: 'a', name: 'same' }],
        botSidebarFolders: { folders: [{ id: '1', name: 'pair', folded: true, keys: ['runtime:env%20a/a'] }] }
      }
    if (method === 'bots.chats') return { chats: [{ id: 'x', title: 'private', lastActivityAt: 77 }] }
    return { chats: [], groups: [], agents: [], terminals: [], worktrees: [], snapshots: [] }
  })
  const remote = await otherHosts(async (args) => {
    if (args[0] === 'environment') return { environments: [{ id: 'env a', name: 'lab' }] }
    if (args[0] === 'bot' && args[1] === 'list') return { bots: [{ id: 'a', name: 'same', server: { on: 'lab' } }] }
    return { chats: [{ id: 'x', title: 'private', lastActivityAt: 89 }], agents: [], worktrees: [], terminals: [] }
  })
  const view = index(local)
  view.bots.push(...index(remote[0]).bots)
  const { folders, loose } = arrangeBots(view)
  assert.equal(folders[0].bots[0].server, 'lab')
  assert.equal(loose[0].server, undefined)
  const feed = conversations(view)
  assert.deepEqual(
    feed.map((c) => c.item.at),
    [89, 77]
  )
  assert.ok(entryKey(feed[0].item) !== entryKey(feed[1].item))
})

test('recent feed interleaves all sources, falls back to native tab timestamps and sorts unknowns last', () => {
  const view = index({
    bots: [
      {
        name: 'Bot',
        id: 'b',
        chats: [
          { chatId: 's', lastActiveAt: 20 },
          { chatId: 'unknown', closed: true }
        ]
      }
    ],
    snapshots: [
      {
        worktree: 'global-floating-terminal',
        tabs: [{ type: 'agent-session', id: 't', sessionId: 'f', chatStatus: { updatedAt: 30 } }]
      }
    ],
    agents: [{ worktreeId: 'w', kind: 'chat', orcaSessionId: 'p', updatedAt: 10 }],
    groups: [{ name: 'room', id: 'g', members: [], folderWorkspaceId: 'h' }]
  })
  const feed = conversations(view)
  assert.deepEqual(
    feed.map((c) => c.source),
    ['Floating', 'Bot', '项目', '群聊', 'Bot']
  )
  assert.equal(feed[4].item.state, 'closed')
  assert.equal(feed[0].item.detail, 'Floating')
})

test('a room and topic appear once each across its bots, folder, and favorites', () => {
  const view = index({
    bots: ['a', 'b'].map((id) => ({
      id,
      name: id,
      chats: [{ chatId: id, live: 'replying', lastActiveAt: id === 'a' ? 3 : 5 }]
    })),
    groups: [
      {
        id: 'g',
        name: 'Room',
        folderWorkspaceId: 'folder',
        members: [],
        threads: [{ id: 't', title: 'topic', members: ['a', 'b'].map((botId) => ({ botId, sessionId: botId })) }]
      }
    ]
  })
  const feed = conversations(view)
  assert.equal(feed.length, 2)
  assert.equal(feed[0].item.label, 'topic')
  assert.equal(feed[0].item.at, 5)
  assert.equal(forOwners(feed, view.bots).length, 1)
  assert.equal(forOwners(feed, view.groups).length, 2)
  assert.deepEqual(botCount(view.bots), { running: 1, total: 1 })
  assert.equal(entryKey(feed[0].item), entryKey(view.bots[1].children![0]))
})

test('a linked workspace chat is included once with both bot and project context, regular shells stay out', () => {
  const view = index({
    bots: [{ id: 'b', name: 'Bot', chats: [{ chatId: 'root', live: 'idle' }], workspaceChats: { w: 'root' } }],
    worktrees: [{ worktreeId: 'w' }],
    snapshots: [
      {
        worktree: 'w',
        tabs: [{ type: 'agent-session', sessionId: 'child', id: 'child-tab', chatStatus: { state: 'working' } }]
      }
    ],
    terminals: [{ worktreeId: 'w', handle: 'shell', connected: true }]
  })
  const feed = conversations(view)
  assert.equal(feed.length, 2)
  const linked = feed.find((c) => c.item.key === view.threads[0].key)!
  assert.equal(linked.source, '项目')
  assert.equal(linked.item.botKey, undefined)
  assert.equal(forOwners(feed, view.bots).length, 2)
  assert.deepEqual(botCount(view.bots), { running: 1, total: 2 })
})

test('linking a worktree does not give bots ownership of unrelated chats or change favorite targets', () => {
  const bots = ['a', 'b'].map(id => ({
    id, name: 'Bot ' + id, chats: [{ chatId: id, title: 'Same' }], workspaceChats: { w: id }
  }))
  const project = {
    worktrees: [{ worktreeId: 'w', repo: 'demo', displayName: 'main', branch: 'refs/heads/main' }],
    snapshots: [{ worktree: 'w', tabs: [{
      type: 'agent-session', sessionId: 'other', id: 'tab', title: 'Same', agent: 'antigravity'
    }] }]
  }
  const original = index(project).threads[0]
  for (const order of [bots, [...bots].reverse()]) {
    const view = index({ ...project, bots: order })
    const feed = conversations(view)
    const row = feed.find(c => entryKey(c.item) === entryKey(original))!
    assert.equal(feed.length, 3)
    assert.equal(row.source, '项目')
    assert.equal(row.item.detail, 'demo · main')
    assert.equal(row.item.open, original.open)
    assert.equal(row.item.agentId, 'antigravity')
    assert.equal(row.item.botKey, undefined)
    assert.equal(row.owners.size, 2)
    assert.equal(feed.filter(c => c.source === 'Bot').length, 2)
    const partial = conversations({ ...view, threads: [], partial: true })
    const fallback = partial.find(c => entryKey(c.item) === entryKey(original))!
    assert.equal(fallback.source, '项目')
    assert.equal(fallback.item.detail, 'demo · main')
    assert.equal(fallback.item.open, original.open)
  }
})

test('workspace links never restore archived or orchestration worktrees, even in a partial feed', () => {
  for (const flags of [{ isArchived: true }, { orchestrationProvenance: { task: 'worker' } }]) {
    for (const partial of [false, true]) {
      const view = index({
        partial,
        worktrees: [{ worktreeId: 'w', ...flags }],
        snapshots: [{ worktree: 'w', tabs: [{ type: 'agent-session', id: 'tab', sessionId: 'excluded' }] }],
        bots: [{ id: 'bot', name: 'Owner', chats: [{ chatId: 'root', title: 'Direct', live: 'idle' }],
          workspaceChats: { w: 'root' } }]
      })
      const feed = conversations(view)
      assert.deepEqual(feed.map(c => c.item.label), ['Direct'])
      assert.equal(forOwners(feed, view.bots).length, 1)
      assert.equal(botCount(view.bots)?.total, 1)
      assert.equal(view.workspaces.w.children?.length, 1)
    }
  }
})

test('a confirmed bot chat and a dispatched pane take precedence over a different bot’s shortcut', () => {
  const view = index({
    worktrees: [{ worktreeId: 'w', repo: 'demo', branch: 'refs/heads/feature/ui' }],
    agents: [{ worktreeId: 'w', orcaSessionId: 'task', paneKey: 'pane', kind: 'chat' }],
    snapshots: [{ worktree: 'w', tabs: ['private', 'task', 'other'].map(id => ({
      type: 'agent-session', sessionId: id, id: 'tab-' + id, title: 'Same'
    })) }],
    bots: [
      { id: 'a', name: 'Shortcut', chats: [], workspaceChats: { w: 'other-root' } },
      { id: 'b', name: 'Owner', workspaceChats: { w: 'root' }, chats: [{
        chatId: 'root', liveSessionId: 'private', title: 'Direct',
        running: [{ key: 'worker', title: 'Same', worktreeId: 'w', paneKey: 'pane' }]
      }] }
    ]
  })
  const feed = conversations(view)
  const row = (id: string) => feed.find(c => c.item.threadKey === JSON.stringify(['', 'session', id]))!
  assert.equal(feed.length, 3)
  assert.equal(row('private').item.label, 'Direct')
  assert.equal(row('private').item.detail, 'Owner')
  assert.equal(row('task').source, 'Bot')
  assert.equal(row('task').item.detail, 'Owner · demo · feature/ui')
  assert.equal(row('task').alsoProject, true)
  assert.equal(row('other').source, '项目')
  assert.equal(row('other').item.detail, 'demo · feature/ui')
})

test('overlapping worker claims preserve one neutral target in any order, with or without shortcuts', () => {
  const worker = { key: 'worker', title: 'Task', worktreeId: 'w', paneKey: 'slot' }
  const task = {
    worktrees: [{ worktreeId: 'w', repo: 'demo', branch: 'main' }],
    snapshots: [{ worktree: 'w', tabs: [{ type: 'agent-session', id: 'tab', sessionId: 'task', title: 'Task' }] }],
    agents: [{ worktreeId: 'w', orcaSessionId: 'task', paneKey: 'slot', kind: 'chat' }]
  }
  const original = index(task).threads[0]
  for (const linked of [true, false]) {
    const bots = ['a', 'b', 'c'].map((id) => ({
      id, name: 'Bot ' + id, chats: [{ chatId: id, running: [worker] }],
      workspaceChats: linked ? { w: id } : undefined
    }))
    for (const order of [bots, [...bots].reverse(), bots.slice(0, 2), bots.slice(0, 2).reverse()]) {
      const view = index({ ...task, bots: order })
      assert.equal(view.threads[0].botConflict, true)
      assert.equal(view.threads[0].open, original.open)
      const feed = conversations(view)
      assert.equal(forOwners(feed, view.bots).length, order.length + 1)
      assert.equal(botCount(view.bots)?.total, order.length + 1)
      const matches = feed.filter(c => entryKey(c.item) === entryKey(original))
      assert.equal(matches.length, 1)
      const row = matches[0]
      assert.equal(row.source, '项目')
      assert.equal(row.item.detail, 'demo · main')
      assert.equal(row.item.botKey, undefined)
      assert.equal(row.item.botConflict, true)
      assert.equal(row.item.open, original.open)
      assert.equal(row.owners.size, order.length)
      for (const bot of view.bots) {
        assert.equal(forOwners(feed, [bot]).length, 2)
        assert.equal(botCount([bot])?.total, 2)
      }
    }
    const single = index({ ...task, bots: [bots[0]] })
    assert.equal(single.threads[0].botKey, single.bots[0].key)
    assert.equal(single.threads[0].botConflict, undefined)
    const row = conversations(single).find(c => c.item.key === original.key)!
    assert.equal(row.source, 'Bot')
    assert.equal(row.item.botKey, single.bots[0].key)
    assert.equal(row.item.botConflict, undefined)
  }
})

test('live claims outrank old parent links, and repeated claims by one Bot agree', () => {
  const worker = { key: 'task', title: 'Task', worktreeId: 'w', paneKey: 'slot' }
  const old = { id: 'old', name: 'Former', chats: [{ chatId: 'parent' }], workspaceChats: { w: 'parent' } }
  const active = {
    id: 'active', name: 'Current', workspaceChats: { w: 'current' },
    chats: [{ chatId: 'current', running: [worker, { ...worker }] }]
  }
  for (const bots of [[old, active], [active, old]]) {
    const view = index({
      worktrees: [{ worktreeId: 'w', repo: 'demo', branch: 'main' }],
      agents: [{
        kind: 'chat', worktreeId: 'w', paneKey: 'slot', orcaSessionId: 'task', title: 'Task',
        parentPaneKey: 'structured-agent-session-parent:slot'
      }],
      bots
    })
    const row = conversations(view).find(c => c.item.label === 'Task')!
    assert.equal(row.source, 'Bot')
    assert.equal(row.item.detail, 'Current · demo · main')
    assert.equal(row.item.botConflict, undefined)
  }
})

test('a finished worker needs an exact parent chat match in the linked workspace', () => {
  const view = index({
    worktrees: [{ worktreeId: 'w', repo: 'demo', branch: 'refs/heads/main' }],
    bots: [{
      id: 'b', name: 'Owner', workspaceChats: { w: 'root' },
      chats: [{ chatId: 'root', liveSessionId: 'live' }]
    }],
    agents: ['live', 'unrelated'].map(parent => ({
      worktreeId: 'w', orcaSessionId: parent + '-child', kind: 'chat', state: 'done',
      paneKey: 'structured-agent-session-' + parent + '-child:slot',
      parentPaneKey: 'structured-agent-session-' + parent + ':slot'
    }))
  })
  const rows = conversations(view)
  const child = (parent: string) => rows.find(c => c.item.threadKey === JSON.stringify(['', 'session', parent + '-child']))!
  assert.equal(child('live').source, 'Bot')
  assert.equal(child('live').item.detail, 'Owner · demo · main')
  assert.equal(child('unrelated').source, '项目')
  assert.equal(child('unrelated').item.detail, 'demo · main')
})

test('mixed favorites survive incomplete inventories and tab replacement while an offline entry stays removable', () => {
  const session = (id: string) =>
    index({ snapshots: [{ worktree: 'w', tabs: [{ type: 'agent-session', sessionId: 'chat', id }] }] })
  const key = entryKey(session('tab1').threads[0])
  assert.equal(key, entryKey(session('tab2').threads[0]))
  const favorite = toggleFavorite(['ws:old', 'entry:offline'], key)
  const reordered = moveFavorite(restoreLayout(null, favorite), key, 'entry:offline', 'before')
  const ids = restoreLayout(reordered, favorite).map(item => item.id)
  assert.deepEqual(ids, ['ws:old', key, 'entry:offline'])
  assert.deepEqual(toggleFavorite(ids, 'entry:offline'), ['ws:old', key])
})

test('unread belongs to the matching session, including its stable root after a clear', () => {
  const view = index({
    worktrees: [
      {
        worktreeId: 'w',
        agents: [
          {
            worktreeId: 'w',
            paneKey: 'structured-agent-session-now:x',
            orcaSessionId: 'root',
            activity: { listed: true, status: 'done', unread: true }
          },
          {
            worktreeId: 'w',
            paneKey: 'structured-agent-session-else:y',
            orcaSessionId: 'else',
            activity: { listed: true, status: 'done', unread: false }
          }
        ]
      }
    ],
    snapshots: [
      {
        worktree: 'w',
        tabs: [
          { type: 'agent-session', id: 'first', sessionId: 'now', title: 'Twin' },
          { type: 'agent-session', id: 'second', sessionId: 'else', title: 'Twin' }
        ]
      }
    ]
  })
  const rows = conversations(view)
  assert.equal(rows.length, 2)
  assert.deepEqual(
    rows.filter((r) => r.item.unread).map((r) => entryKey(r.item)),
    ['entry:' + JSON.stringify(['', 'session', 'root'])]
  )
  assert.equal(view.workspaces.w.children!.filter((i) => i.unread).length, 1)
  assert.deepEqual(view.workspaces.w.count, { total: 2, running: 0 })
})

test('duplicate panes keep one unread mark without adding running sessions', () => {
  const terminals = ['a', 'b'].map((leafId) => ({
    worktreeId: 'w',
    handle: leafId,
    tabId: 't',
    leafId,
    connected: true
  }))
  const agents = terminals.map((term, i) => ({
    worktreeId: 'w',
    paneKey: 't:' + term.leafId,
    orcaSessionId: 'one',
    updatedAt: i + 1,
    activity: { listed: true, status: 'done', unread: i === 0 }
  }))
  const view = index({ terminals, agents })
  assert.equal(view.threads.length, 1)
  assert.equal(view.threads[0].unread, true)
  assert.equal(view.workspaces.w.children!.filter(item => item.unread).length, 1)
  assert.deepEqual(view.workspaces.w.count, { total: 1, running: 0 })

  // The Bot targets b, while a is the only unread pane. Either can be
  // selected as the most recent project row for the same conversation.
  const worker = { key: 'worker', title: 'Task', worktreeId: 'w', paneKey: 't:b' }
  const bots = [{ id: 'bot', name: 'Bot', chats: [{ chatId: 'direct', running: [worker] }] }]
  for (const order of [terminals, [...terminals].reverse()]) {
    const panes = order.map((term, i) => ({ ...agents.find(a => a.paneKey === 't:' + term.leafId)!, updatedAt: i + 1 }))
    const claimed = index({ terminals: order, agents: panes, bots })
    const target = claimed.workspaces.w.children!.find(item => item.botKey)!
    const task = conversations(claimed).filter(row => entryKey(row.item) === entryKey(view.threads[0]))
    assert.equal(task.length, 1)
    assert.equal(task[0].source, 'Bot')
    assert.equal(task[0].item.unread, true)
    assert.equal(task[0].item.open, target.open)
    assert.equal(target.unread, undefined)
  }
})

test('a Bot uses its own read mark and a member unread does not mark the entire room', () => {
  const view = index({
    bots: [
      {
        id: 'b',
        name: 'Owner',
        chats: [
          { chatId: 'home', unread: false },
          { chatId: 'one', unread: true },
          { chatId: 'm', unread: true }
        ]
      }
    ],
    groups: [{ id: 'g', folderWorkspaceId: 'g', name: 'Room', members: [{ botId: 'b', sessionId: 'm' }] }],
    agents: [
      {
        worktreeId: 'home',
        kind: 'chat',
        paneKey: 'p',
        orcaSessionId: 'home',
        activity: { listed: true, status: 'done', unread: true }
      }
    ]
  })
  const rows = conversations(view)
  assert.deepEqual(
    rows.filter((r) => r.item.unread).map((r) => entryKey(r.item)),
    ['entry:' + JSON.stringify(['', 'session', 'one'])]
  )
})

test('split ratio survives storage round trips and stays usable with malformed values', () => {
  assert.equal(splitRatio(null), 0.6)
  assert.equal(splitRatio(NaN), 0.6)
  assert.equal(splitRatio(-5), 0.1)
  assert.equal(splitRatio(12), 0.9)
  assert.equal(splitRatio(0.47), 0.47)
})
