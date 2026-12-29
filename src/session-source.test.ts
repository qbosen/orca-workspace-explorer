import { assert, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import { inventoryReader, localInventory, openTarget, otherHosts } from './session-source'
import { buildIndex, type Target } from './sessions'
import { conversations } from './panel/conversations'

const roomSeats = [
  'bot-group-member-1', 'chat:bot-group-member-1', 'orca_session_id:bot-group-member-1',
  'chat:orca_session_id:bot-group-member-1', 'orca_session_id:chat:bot-group-member-1',
  'chat:chat:orca_session_id:bot-group-member-1'
]

const noHost = { call: async () => { throw Error('unexpected host call') } } as unknown as OrcaWorkerApi['host']

test('a CLI acknowledgment without a verified active tab is only a request', async () => {
  for (const placement of [{ server: 'lab' }, { home: 'folder:bot' }, {}]) {
    const result = await openTarget({ kind: 'bot', bot: 'b', chatId: 'direct', ...placement }, noHost,
      async () => ({ focused: true, chatId: 'direct', sessionId: 'active' }))
    assert.ok(!result.opened && result.requested && !result.workspaceOpened && result.notice)
  }
})

test('mismatched replies never count as accepted Bot requests', async () => {
  for (const reply of [{ chatId: 'other' }, { opensRoom: true }, { sessionId: '' }, { sessionId: roomSeats[3] }, { focused: false }]) {
    await assert.rejects(() => openTarget({ kind: 'bot', bot: 'b', chatId: 'direct' }, noHost,
      async () => ({ focused: true, chatId: 'direct', sessionId: 'active', ...reply })))
  }
})

test('room seats, expired tab targets and Floating do not trigger native navigation', async () => {
  const targets: Target[] = [
    { kind: 'room', workspace: 'folder:g', room: 'g' },
    { kind: 'tab', worktree: 'w', tabId: 't', path: 'a.txt' },
    { kind: 'chat', worktree: 'global-floating-terminal', sessionId: 'f' },
    ...[...roomSeats, '--new', ''].map(chatId => ({ kind: 'bot' as const, bot: 'b', chatId }))
  ]
  for (const target of targets) {
    const result = await openTarget(target, noHost, async () => { throw Error('unexpected CLI') })
    assert.ok(!result.opened && !result.requested && !result.workspaceOpened)
  }
})

test('public inventory preserves direct chat identities and omits previews and group members', async () => {
  const data = await localInventory(async args => {
    assert.equal(args.at(-1), 'local')
    if (args[0] === 'bot' && args[1] === 'list') return { bots: [
      { id: 'b', name: 'Local', specialty: 'private', avatar: 'private' },
      { id: 'b', name: 'Other', server: { on: 'other' } }
    ] }
    if (args[0] === 'bot') return { chats: [
      { id: 'direct', title: 'Chat', lastAsked: 'private' }, ...roomSeats.map(id => ({ id, title: 'Room member' }))
    ] }
    if (args[0] === 'terminal') return { terminals: [] }
    if (args[0] === 'agent') return { agents: [] }
    return { worktrees: [{ worktreeId: 'w', agents: [
      { paneKey: 'structured-agent-session-project:1', orcaSessionId: 'project', conversationName: 'Task' }
    ] }] }
  })
  assert.deepEqual(data.bots[0].chats.map(chat => chat.chatId), ['direct'])
  const index = buildIndex(data, new Map())
  assert.ok(!JSON.stringify(index).includes('private'))
  assert.deepEqual(index.bots.map(bot => bot.label), ['Local'])
  assert.deepEqual(conversations(index).map(row => row.item.label).sort(), ['Chat', 'Task'])
})

test('room seat aliases cannot return through a Bot home agent or inventory record', () => {
  const targets = new Map<string, Target>()
  const index = buildIndex({
    worktrees: [{ worktreeId: 'folder:home', bot: 'bot', botHome: true }],
    agents: roomSeats.map(orcaSessionId => ({ worktreeId: 'folder:home', kind: 'chat', orcaSessionId, title: 'Room' })),
    bots: [{ id: 'b', name: 'bot', chats: [
      ...roomSeats.map(chatId => ({ chatId, title: 'Room' })),
      { chatId: 'alias', liveSessionId: roomSeats[3] }
    ] }],
    snapshots: [{ worktree: 'folder:home', tabs: [{ type: 'agent-session', id: 'tab', sessionId: roomSeats[3] }] }],
    groups: [], terminals: [], partial: false, warnings: []
  }, targets)
  assert.deepEqual(index.bots[0].children, [])
  assert.deepEqual([...targets.values()].filter(t => t.kind === 'bot' || t.kind === 'chat'), [])
})

test('terminal groups and splits use CLI layout and listed handles only', async () => {
  const data = await localInventory(async args => {
    if (args[0] !== 'terminal') return { bots: [], worktrees: [{ worktreeId: 'w' }], agents: [] }
    assert.ok(args.includes('--include-visual-layouts'))
    const group = (id: string) => ({ type: 'group', groupId: id, tabs: [{ tabId: id }] })
    return {
      terminals: [['a', '1'], ['a', '2'], ['b', '3']].map(([tabId, leafId]) =>
        ({ worktreeId: 'w', handle: leafId, tabId, leafId, connected: leafId !== '2' })),
      visualLayouts: [{ worktreeId: 'w', root: { type: 'split', first: group('a'), second: group('b') } }]
    }
  })
  const targets = new Map<string, Target>()
  const groups = buildIndex(data, targets).workspaces.w.children!
  assert.equal(groups.length, 2)
  const split = groups[0].children![0]
  assert.equal(split.children?.length, 2)
  assert.equal(split.children![1].open, undefined)
  assert.deepEqual(targets.get(split.children![0].open!), { kind: 'terminal', handle: '1' })
})

test('paired host renaming preserves the id used for favorites', async () => {
  const read = async (name: string) => {
    const [data] = await otherHosts(async args => {
      if (args[0] === 'environment') return { environments: [{ id: 'same', name }] }
      if (args[0] === 'bot' && args[1] === 'list') return { bots: [{ id: 'b', name: 'Bot', server: { on: name } }] }
      return { worktrees: [], terminals: [], agents: [], chats: [{ id: 'c' }] }
    })
    return buildIndex(data, new Map()).bots[0].children![0].threadKey
  }
  assert.equal(await read('first'), await read('second'))
})

test('overlapping agent and Bot reads are coalesced and cached without previews', async () => {
  let reads = 0
  let time = 0
  const reader = inventoryReader(async args => {
    reads++
    return args[0] === 'agent' ? { agents: [{ title: 'Visible', lastAssistantMessage: 'secret' }] }
      : { chats: [{ id: 'c', lastAsked: 'secret', lastSaid: 'secret' }] }
  }, () => time)
  const agents = ['agent', 'list', '--environment', 'local']
  const bot = ['bot', 'chats', '--bot', 'b', '--all', '--environment', 'local']
  const pages = await Promise.all([reader.read(agents), reader.read(bot), reader.read(bot), reader.agents()])
  assert.equal(reads, 2)
  assert.ok(!JSON.stringify(pages.slice(0, 3)).includes('secret'))
  assert.ok(JSON.stringify(pages[3]).includes('secret'))
  await reader.read(agents)
  await reader.read(bot)
  assert.equal(reads, 2)
  time = 30000
  await reader.read(bot)
  assert.equal(reads, 3)
  reader.clear()
  await reader.read(bot)
  assert.equal(reads, 4)
})

test('failed or incomplete Bot reads can retry immediately', async () => {
  let attempts = 0
  const reader = inventoryReader(async () => {
    if (++attempts === 1) throw Error('unavailable')
    if (attempts === 2) return { chats: [], truncated: true }
    if (attempts === 3) return {}
    return { chats: [{ id: 'ok' }] }
  })
  const args = ['bot', 'chats', '--bot', 'b', '--all', '--environment', 'local']
  await assert.rejects(() => reader.read(args))
  await reader.read(args)
  await assert.rejects(() => reader.read(args))
  await reader.read(args)
  await reader.read(args)
  assert.equal(attempts, 4)
})

test('an agent supplement never revives a hidden or ambiguous workspace', async () => {
  const rows = ['hidden', 'visible', 'ambiguous', 'foreign', 'global-floating-terminal']
  const data = await localInventory(async args => ({
    bots: [], worktrees: [{ worktreeId: 'visible' }, { worktreeId: 'foreign', hostId: 'ssh:other' },
      { worktreeId: 'ambiguous' }, { worktreeId: 'ambiguous', hostId: 'ssh:other' }],
    agents: rows.map(worktreeId => ({ worktreeId, kind: 'chat', hostId: 'local', orcaSessionId: worktreeId })),
    terminals: rows.map(worktreeId => ({ worktreeId, executionHostId: 'local', handle: worktreeId }))
  }))
  assert.deepEqual(data.agents.map(a => a.worktreeId), ['visible', 'global-floating-terminal'])
  assert.deepEqual(data.terminals.map(t => t.handle), ['visible', 'global-floating-terminal'])
})

test('only a live ownership stamp with a matching origin nests a workspace under a private chat', async () => {
  const data = await localInventory(async () => ({
    bots: [{ id: 'b', name: 'B' }], chats: [{ id: 'c', title: 'Direct' }], installationId: 'here',
    worktrees: [
      { worktreeId: 'owned', botOwner: { botId: 'b', installationId: 'here', originChatSessionId: 'c' } },
      { worktreeId: 'foreign', bot: 'B', botOwner: { botId: 'b', installationId: 'elsewhere', originChatSessionId: 'c' } },
      { worktreeId: 'released', botOwner: { botId: 'b', originChatSessionId: 'c', released: true } },
      { worktreeId: 'unknown', botOwner: { botId: 'b', originChatSessionId: 'missing' } }
    ], terminals: [], agents: []
  }))
  const bot = buildIndex(data, new Map()).bots[0]
  assert.deepEqual(bot.children?.map(item => item.label), ['Direct', 'unknown'])
  assert.deepEqual(bot.children?.[0].children?.map(item => item.label), ['owned'])
})

test('an unresolved server selector cannot redirect a paired inventory to another host', async () => {
  for (const environments of [[], [{ id: 'local', name: 'lab' }], [{ id: 'lab' }, { id: 'second', name: 'lab' }]]) {
    const sent: string[] = []
    const data = await otherHosts(async args => {
      sent.push(args.slice(0, 2).join(' '))
      if (args[0] === 'environment') return { environments }
      return { bots: [{ id: 'bot', name: 'Bot', server: { on: 'lab' } }] }
    })
    assert.deepEqual(sent, ['bot list', 'environment list'])
    assert.deepEqual(data[0].bots, [])
    assert.ok(data[0].warnings.length)
  }
})

test('paired terminal navigation must match its handle and cannot prove visible selection', async () => {
  const target = { kind: 'terminal' as const, handle: 'term_a', server: 'paired-id' }
  const reply = (handle: string) => openTarget(target, noHost, async args => {
    assert.deepEqual(args, ['terminal', 'switch', '--terminal', 'term_a', '--environment', 'paired-id'])
    return { focus: { navigated: true, handle } }
  })
  await assert.rejects(() => reply('term_b'))
  const result = await reply('term_a')
  assert.ok(!result.opened && result.requested)
})
