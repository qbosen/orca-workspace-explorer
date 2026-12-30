import { assert, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import { buildIndex, type Inventory, type Item, type Target } from './sessions'
import { createAgentSupplement, localInventory, openTarget, otherHosts } from './session-source'
import { supportsRequest } from './orca-connection'
import { conversations } from './panel/conversations'
import { filterItems } from './panel/session-view'
import { visibleRows } from './panel/rows'
import { buildTree } from './tree'

test('the local transport is limited to inventory and navigation, including only room tabs for layout', () => {
  assert.ok(supportsRequest('bots.list', {}))
  assert.ok(supportsRequest('layout.apply', { command: { type: 'openRoomTab' } }))
  assert.equal(supportsRequest('layout.apply', { command: { type: 'closeTab' } }), false)
  assert.equal(supportsRequest('bots.groups.read', {}), false)
  assert.equal(supportsRequest('agent.send', {}), false)
})

const empty = (): Inventory => ({
  worktrees: [],
  agents: [],
  snapshots: [],
  terminals: [],
  bots: [],
  groups: [],
  warnings: [],
  partial: false
})
function project(overrides: Partial<Inventory>) {
  const targets = new Map<string, Target>()
  const view = buildIndex({ ...empty(), ...overrides }, targets)
  const target = (item: Item) => targets.get(item.open ?? '')
  assert.deepEqual(JSON.parse(JSON.stringify(view)), view)
  return { view, target, targets }
}

test('native pane names, outcomes and recency-independent verdicts override raw tool state', () => {
  const id = 'host'
  const statuses = [
    'working',
    'monitoring',
    'waiting',
    'blocked',
    'permission',
    'idle',
    'interrupted',
    'failed',
    'unconfirmed',
    'done',
    'unverifiable',
    'future'
  ]
  const agents = statuses.map((status, i) => ({
    paneKey: 'tab:' + i,
    worktreeId: id,
    agentType: 'pi',
    state: 'working',
    title: 'Provider title',
    activity: { listed: true, status, title: 'Native ' + i }
  }))
  const { view } = project({
    worktrees: [{ worktreeId: id, sidebarStatus: 'permission', agents }],
    snapshots: [
      {
        worktree: id,
        tabs: agents.map((_, i) => ({
          id: 'tab::' + i,
          parentTabId: 'tab',
          leafId: String(i),
          type: 'terminal',
          title: 'Shell'
        }))
      }
    ]
  })
  const root = view.workspaces[id]
  const rows = root.children![0].children!
  assert.equal(root.sidebarStatus, 'permission')
  assert.deepEqual(root.count, { running: 1, total: statuses.length, uncertain: true })
  assert.deepEqual(
    rows.map((r) => r.state),
    [
      'working',
      'monitoring',
      'waiting',
      'blocked',
      'blocked',
      'idle',
      'stopped',
      'failed',
      'unconfirmed',
      'done',
      'unknown',
      'unknown'
    ]
  )
  assert.ok(rows.every((r, i) => r.label === 'Native ' + i && r.detail === 'Pi' && r.agentId === 'pi'))
})

test('explicit names survive and fallback outcomes do not treat failed turns as successful', () => {
  const states = ['failure', 'interruption', 'cancellation', 'superseded', 'unconfirmed', 'success']
  const agents = states.map((outcome, i) => ({
    worktreeId: 'w',
    paneKey: 't:' + i,
    state: 'done',
    mainAgent: { state: 'done', outcome }
  }))
  const { view } = project({ agents })
  assert.deepEqual(
    view.workspaces.w.children!.map((i) => i.state),
    ['failed', 'failed', 'stopped', 'stopped', 'unconfirmed', 'done']
  )
  const named = project({
    worktrees: [
      {
        worktreeId: 'q',
        agents: [
          {
            paneKey: 'structured-agent-session-live:x',
            worktreeId: 'q',
            agentType: 'codex',
            orcaSessionId: 'root',
            activity: { listed: true, title: 'Native thread', status: 'unverifiable' },
            state: 'working'
          }
        ]
      }
    ],
    snapshots: [
      {
        worktree: 'q',
        tabs: [{ id: 't', type: 'agent-session', sessionId: 'live', title: 'Old tab', customTitle: 'Manual' }]
      }
    ],
    bots: [{ id: 'a', name: 'Bot', agent: 'pi', chats: [{ chatId: 'root', title: 'Chat name', live: 'replying' }] }]
  })
  const row = named.view.workspaces.q.children![0]
  assert.equal(row.label, 'Manual')
  assert.equal(row.detail, 'Codex')
  assert.equal(row.state, 'unknown')
  assert.equal(named.view.bots[0].children![0].state, 'unknown')
  assert.equal(named.view.bots[0].children![0].label, 'Chat name')
  assert.equal(named.view.bots[0].children![0].agentId, 'codex')
})

test('only incomplete inventories need another agent projection, and native titles never require reading prompts', async () => {
  for (const mode of ['complete', 'legacy', 'truncated']) {
    const calls: string[] = []
    const inventory = await localInventory(async (method) => {
      calls.push(method)
      if (method === 'worktree.ps')
        return {
          truncated: mode === 'truncated',
          worktrees: [
            {
              worktreeId: 'a',
              ...(mode === 'legacy'
                ? {}
                : {
                    agents: [
                      {
                        paneKey: 'structured-agent-session-c:1',
                        agentType: 'pi',
                        orcaSessionId: 'c',
                        state: 'working',
                        activity: { listed: true, title: 'Agent name', status: 'done' },
                        prompt: 'not-for-panel',
                        lastAssistantMessage: 'private-test'
                      }
                    ]
                  })
            }
          ]
        }
      if (method === 'agent.list')
        return {
          agents: [
            {
              worktreeId: 'a',
              paneKey: 'structured-agent-session-c:1',
              agent: 'pi',
              kind: 'chat',
              orcaSessionId: 'c',
              state: 'done',
              title: 'Agent name'
            }
          ]
        }
      return { bots: [], groups: [], terminals: [], snapshots: [] }
    })
    assert.equal(calls.filter((c) => c === 'agent.list').length, mode === 'complete' ? 0 : 1)
    const { view } = project(inventory)
    assert.equal(view.threads.length, 1)
    assert.equal(view.threads[0].label, 'Agent name')
    assert.equal(view.threads[0].state, 'done')
    assert.equal(view.workspaces.a.count?.running, 0)
    assert.equal(view.partial, mode === 'truncated')
    assert.ok(!/not-for-panel|private-test/.test(JSON.stringify(view)))
  }
})

test('a complete ps can omit local tabless chats; only the missing metadata is supplemented once per minute', async () => {
  let now = 1
  let reads = 0
  let opened = false
  const supplement = createAgentSupplement(() => now)
  const floating = 'global-floating-terminal'
  const load = () => localInventory(async method => {
    if (method === 'worktree.ps') return { worktrees: [{ worktreeId: 'normal', agents: [] }] }
    if (method === 'agent.list') {
      reads++
      const agent = { kind: 'chat', worktreeId: floating, orcaSessionId: 'extra', title: 'Additional', lastAssistantMessage: 'PRIVATE' }
      return { agents: [
        agent, { ...agent, orcaSessionId: 'known' }, { ...agent, orcaSessionId: 'remote', hostId: 'runtime:peer' },
        { ...agent, paneKey: 'structured-agent-session-known:leaf', orcaSessionId: 'root' },
        { ...agent, worktreeId: 'normal' }, { ...agent, worktreeId: 'hidden' }, { ...agent, worktreeId: 'unverified' }
      ] }
    }
    const tabs = (opened ? ['known', 'extra'] : ['known']).map(sessionId =>
      ({ type: 'agent-session', id: 'tab-' + sessionId, sessionId }))
    return { bots: [], groups: [], terminals: [], snapshots: [
      { worktree: floating, tabs }, { worktree: 'hidden', tabs: [] }
    ] }
  }, supplement)
  const first = await load()
  assert.deepEqual(first.agents.map(a => a.worktreeId), [floating, 'hidden'])
  assert.ok(!JSON.stringify(first.agents).includes('PRIVATE'))
  assert.equal(project(first).view.workspaces[floating].children!.length, 2)
  now += 10_000
  opened = true
  assert.deepEqual((await load()).agents.map(a => a.worktreeId), ['hidden'])
  assert.equal(reads, 1)
  now += 50_000
  await load()
  assert.equal(reads, 2)
})

test('tab, /clear successor, agent.list and ps are one session, identical titles are not identities', () => {
  const worktreeId = 'repo::/code'
  const paneKey = 'structured-agent-session-new:abc'
  const row = { worktreeId, orcaSessionId: 'root', state: 'working', paneKey, kind: 'chat' }
  const tab = { type: 'agent-session', id: 'chat-tab', title: 'same', sessionId: 'new' }
  const { view, target } = project({
    worktrees: [{ worktreeId, identity: { key: 'wt2:local:uuid' }, agents: [row] }],
    snapshots: [
      {
        worktree: worktreeId,
        tabs: [tab, tab, { ...tab, id: 'other', sessionId: 'other', chatStatus: { state: 'done' } }]
      }
    ],
    agents: [row]
  })
  const item = view.workspaces['identity:wt2:local:uuid']
  assert.deepEqual(item.count, { running: 1, total: 2 })
  assert.equal(item.children!.length, 2)
  assert.equal(view.threads.length, 2)
  assert.deepEqual(target(item.children![0]), {
    kind: 'tab',
    worktree: worktreeId,
    tabId: 'chat-tab',
    sessionId: 'new',
    workspaceId: 'identity:wt2:local:uuid'
  })
})

test('Windows names use the final folder while navigation keeps the original identity and tab IDs', () => {
  const worktreeId = 'repo::\\\\wsl$\\Ubuntu\\home\\Demo::workspace:two'
  const tab = { type: 'agent-session', id: 'tab', title: 'Demo chat', sessionId: 'chat' }
  const { view, target } = project({
    worktrees: [{ worktreeId, identity: { key: 'wt2:local:uuid' } }, { worktreeId: 'folder:home', identity: { key: 'skip' } }],
    snapshots: [{ worktree: worktreeId, tabs: [tab] }]
  })
  const item = view.workspaces['identity:wt2:local:uuid']
  assert.equal(item.label, 'Demo')
  assert.deepEqual(target(item.children![0]), {
    kind: 'tab', worktree: worktreeId, workspaceId: 'identity:wt2:local:uuid', tabId: 'tab', sessionId: 'chat'
  })
  assert.deepEqual(target(view.workspaces['folder:home']), { kind: 'workspace', workspaceId: 'folder:home' })
})

test('one running session in two leaves keeps both handles; waiting agents, plain shells and tabs stay distinguishable', () => {
  const worktreeId = 'folder:one'
  const terminals = ['left', 'right', 'wait', 'shell'].map((leafId) => ({
    worktreeId,
    tabId: 'term',
    leafId,
    handle: 'handle-' + leafId,
    connected: true
  }))
  const { view, target } = project({
    terminals,
    agents: terminals.slice(0, 3).map((t, i) => ({
      worktreeId,
      orcaSessionId: i < 2 ? 'same' : null,
      kind: 'terminal',
      paneKey: 'term:' + t.leafId,
      state: i === 2 ? 'waiting' : 'working'
    })),
    snapshots: [
      {
        worktree: worktreeId,
        tabGroups: [
          { id: '1', tabOrder: ['file'] },
          { id: '2', tabOrder: ['term'] }
        ],
        tabs: [
          { id: 'file', type: 'file', title: 'index.ts' },
          ...terminals.map((t) => ({
            type: 'terminal',
            id: 'term::' + t.leafId,
            parentTabId: t.tabId,
            leafId: t.leafId
          }))
        ]
      }
    ]
  })
  const workspace = view.workspaces[worktreeId]
  assert.deepEqual(workspace.count, { running: 1, total: 3 })
  assert.equal(view.threads.length, 2)
  const columns = workspace.children!
  assert.equal(columns.length, 2)
  assert.deepEqual(columns[1].count, { running: 1, total: 3 })
  assert.deepEqual(columns[1].children![0].count, columns[1].count)
  const leaves = columns[1].children![0].children!
  assert.deepEqual(
    leaves.map((l) => l.state),
    ['working', 'working', 'waiting', 'connected']
  )
  assert.deepEqual(
    leaves.map(target),
    terminals.map((t) => ({ kind: 'terminal', handle: t.handle }))
  )
})

test('two agents in a workspace, nested child work, stale status and monitoring do not inflate running sessions', () => {
  const worktreeId = 'a'
  const { view, target } = project({
    agents: [
      {
        worktreeId,
        paneKey: 'one',
        kind: 'chat',
        orcaSessionId: 'one',
        state: 'working',
        children: [
          { id: 'c', name: 'Compiler', state: 'working' },
          { id: 'd', name: 'Debugger', parentChildWorkId: 'c', state: 'waiting' }
        ]
      },
      { worktreeId, paneKey: 'two', kind: 'chat', orcaSessionId: 'two', state: 'working', parentPaneKey: 'one' },
      { worktreeId, paneKey: 'three', state: 'working', mainAgent: { state: 'done' } },
      { worktreeId, paneKey: 'four', state: 'working', restoredUnconfirmed: true },
      {
        worktreeId,
        paneKey: 'five',
        state: 'blocked',
        subagents: [{ id: 'x', state: 'working' }],
        subagentObservation: 'unverifiable'
      }
    ]
  })
  assert.deepEqual(view.workspaces.a.count, { running: 2, total: 5, uncertain: true })
  const items = view.workspaces.a.children!
  assert.deepEqual(
    items.map((item) => item.state),
    ['working', 'working', 'monitoring', 'unknown', 'blocked']
  )
  assert.equal(items[0].children![0].children![0].state, 'waiting')
  assert.equal(items[4].children![0].state, 'unknown')
  assert.equal(items[2].children![0].state, 'done')
  assert.equal(filterItems(items, 'debugger').length, 1)
  assert.deepEqual(target(items[1]), { kind: 'chat', sessionId: 'two', worktree: worktreeId })
  assert.equal(
    view.threads.some((t) => t.key === items[1].key),
    false
  )
})

test('identical Bot names never claim each other’s projects by legacy display name', () => {
  const { view } = project({
    worktrees: [
      { worktreeId: 'unresolved', bot: 'Twin' },
      { worktreeId: 'owned', bot: 'Twin', botOwner: { botId: 'two' } }
    ],
    bots: [
      { id: 'one', name: 'Twin', chats: [] },
      { id: 'two', name: 'Twin', chats: [] }
    ]
  })
  assert.equal(view.bots[0].children!.length, 0)
  assert.deepEqual(
    view.bots[1].children!.map((child) => child.key),
    [view.workspaces.owned.key]
  )
})

test('a bot has all its chats, including closed and tab-only rows, and separate links to owned worktrees', () => {
  const { view, target } = project({
    worktrees: [
      { worktreeId: 'folder:f', botHome: true },
      { worktreeId: 'repo', botOwner: { botId: 'id' } }
    ],
    snapshots: [{ worktree: 'folder:f', tabs: [{ type: 'agent-session', id: 't', sessionId: 'tab-only' }] }],
    bots: [
      {
        id: 'id',
        name: 'one',
        folderWorkspaceId: 'f',
        workspaceChats: { repo: 'chat' },
        chats: [
          { chatId: 'chat', live: 'replying' },
          { chatId: 'chat', live: 'replying' },
          { chatId: 'old', closed: true }
        ]
      },
      { id: 'another', name: 'two', chats: [] }
    ]
  })
  assert.equal(view.bots.length, 2)
  const chats = view.bots[0].children!
  assert.deepEqual(view.bots[0].count, { running: 1, total: 3, uncertain: true })
  assert.deepEqual(
    chats.map((c) => c.state),
    ['working', 'closed', 'unknown']
  )
  assert.deepEqual(target(chats[1]), { kind: 'bot', bot: 'id', chatId: 'old', home: 'folder:f' })
  assert.equal(chats[0].children!.length, 1)
  assert.equal(view.threads.length, 0)
})

test('bots.chatTree host-qualified placements override legacy links without claiming a paired twin', async () => {
  const id = 'r::D:\\Work\\Demo'
  const host = 'runtime:peer'
  const inventory = await localInventory(async method => {
    if (method === 'worktree.ps') return { worktrees: [{ worktreeId: id, agents: [] }] }
    if (method === 'bots.list') return { bots: [{ id: 'bot', name: 'Bot' }] }
    if (method === 'bots.chatTree') return {
      chats: [{ chatId: 'local' }, { chatId: 'remote' }],
      workspaceChats: { [id]: 'remote' },
      workspaceChatsByHost: { ['local\0' + id]: 'local', [host + '\0' + id]: 'remote' }
    }
    return { terminals: [], snapshots: [], chats: [], groups: [] }
  })
  const sizes = () => project(inventory).view.bots[0].children!.map(chat => chat.children!.length)
  assert.deepEqual(sizes(), [1, 0])
  inventory.worktrees[0].hostId = host
  assert.deepEqual(sizes(), [0, 1])
  inventory.worktrees[0].hostId = 'local'
  delete inventory.bots[0].workspaceChatsByHost!['local\0' + id]
  assert.deepEqual(sizes(), [0, 0])
  delete inventory.bots[0].workspaceChatsByHost
  assert.deepEqual(sizes(), [0, 1])
})

test('a remote worker and agent with the same pane cannot claim a local terminal or rename it', () => {
  const worktreeId = 'same'
  const paneKey = 'tab:leaf'
  const pair = { hostId: 'runtime:other', worktreeId, paneKey }
  const { view, target } = project({
    worktrees: [{ worktreeId, hostId: 'local' }],
    agents: [{ ...pair, title: 'Wrong host' }],
    terminals: [{ worktreeId, tabId: 'tab', leafId: 'leaf', handle: 'local-pane', title: 'Local terminal' }],
    bots: [{ id: 'b', name: 'Bot', chats: [{ chatId: 'c', running: [{ ...pair, key: 'job', title: 'Remote' }] }] }]
  })
  const terminal = view.workspaces.same.children![0]
  assert.equal(terminal.label, 'Local terminal')
  assert.deepEqual(target(terminal), { kind: 'terminal', handle: 'local-pane' })
  assert.equal(terminal.botKey, undefined)
  assert.equal(target(view.bots[0].children![0].children![0]), undefined)
})

test('conflicting raw IDs in one inventory never inherit an arbitrary project or tab target', () => {
  const { view, targets } = project({
    worktrees: ['local', 'runtime:pair'].map(hostId => ({ hostId, worktreeId: 'twin' })),
    snapshots: [{ worktree: 'twin', tabs: [{ id: 'tab', type: 'agent-session', sessionId: 'unknown' }] }]
  })
  assert.equal(view.partial, true)
  assert.equal(targets.size, 0)
})

function botNavigation() {
  const worktree = 'repo::/project'
  const home = 'folder:home'
  const identity = 'identity:wt2:local:test'
  const chat = (id: string) => ({ type: 'agent-session', id: 'tab-' + id, sessionId: id, title: 'Same' })
  const { view, targets } = project({
    worktrees: [
      { worktreeId: home, botHome: true },
      { worktreeId: worktree, identity: { key: 'wt2:local:test' } }
    ],
    bots: [
      {
        id: 'owner',
        name: 'Assistant',
        folderWorkspaceId: 'home',
        workspaceChats: { [worktree]: 'private' },
        chats: [{ chatId: 'private', title: 'Same', live: 'idle' }]
      }
    ],
    snapshots: [
      { worktree: home, tabs: [chat('private')] },
      { worktree, tabs: [chat('first'), chat('second')] }
    ]
  })
  const lookup = (id: string) => {
    const row = conversations(view).find((c) => c.owners.has(view.bots[0].key) && JSON.parse(c.item.threadKey!).at(-1) === id)!
    return targets.get(row.item.open!)!
  }
  return { home, worktree, identity, privateChat: lookup('private'), linked: lookup('second'), chat }
}

test('a Bot project chat waits for its own workspace and switches the visible tab only once', async () => {
  const { worktree, identity, linked, chat } = botNavigation()
  let active = 'other'
  let selected = 'first'
  const mutations: unknown[] = []
  let waiting = 0
  const host = {
    call: async (method: string, params: unknown) => {
      if (method === 'workspace.readContext') {
        if (waiting && ++waiting === 3) active = identity
        return { workspaceId: active }
      }
      mutations.push([method, params])
      waiting = 1
      return { opened: true }
    }
  } as unknown as OrcaWorkerApi['host']
  const snapshot = () => ({
    worktree,
    activeTabId: 'tab-' + selected,
    tabs: ['first', 'second'].map((id) => ({ ...chat(id), isActive: id === selected }))
  })
  const result = await openTarget(linked, host, async (method, params) => {
    if (method === 'session.tabs.listAll') return { snapshots: [snapshot()] }
    mutations.push([method, params])
    // Orca ignores a generic chat focus while the previous workspace is visible.
    if (active === identity && params.tabId === 'tab-second') selected = 'second'
    return snapshot()
  })
  assert.equal(selected, 'second')
  assert.equal(result.opened, true)
  assert.deepEqual(mutations, [
    ['workspace.open', { workspaceId: identity }],
    ['session.tabs.activate', { worktree: 'id:' + worktree, tabId: 'tab-second', navigation: 'host' }]
  ])
})

test('a reused Bot project tab never opens another session or changes the workspace', async () => {
  const { worktree, linked, chat } = botNavigation()
  const sent: string[] = []
  const host = {
    call: async (method: string) => {
      if (method !== 'workspace.readContext') sent.push(method)
      return { workspaceId: 'elsewhere' }
    }
  } as unknown as OrcaWorkerApi['host']
  await assert.rejects(() =>
    openTarget(linked, host, async (method) => {
      if (method !== 'session.tabs.listAll') sent.push(method)
      const snapshot = { worktree, tabs: [{ ...chat('second'), sessionId: 'unrelated' }] }
      return { snapshots: [snapshot], ...snapshot }
    })
  )
  assert.deepEqual(sent, [])
})

test('Bot home follows the live session returned for a stable chat id, including after /clear', async () => {
  const { home, privateChat, chat } = botNavigation()
  const host = {
    call: async (method: string) => {
      assert.equal(method, 'workspace.readContext')
      return { workspaceId: home }
    }
  } as unknown as OrcaWorkerApi['host']
  const calls: string[] = []
  const result = await openTarget(privateChat, host, async (method, params) => {
    calls.push(method)
    if (method === 'session.tabs.listAll')
      return {
        snapshots: [{ worktree: home, tabs: [{ ...chat('successor'), isActive: true }], activeTabId: 'tab-successor' }]
      }
    assert.deepEqual(params, { bot: 'owner', chatId: 'private', focus: true })
    return { focused: true, chatId: 'private', sessionId: 'successor' }
  })
  assert.equal(result.opened, true)
  assert.deepEqual(calls, ['bots.chats.open', 'session.tabs.listAll'])
})

test('Bot focus acknowledgement cannot confirm a different chat', async () => {
  const { privateChat } = botNavigation()
  const host = { call: async () => null } as unknown as OrcaWorkerApi['host']
  await assert.rejects(() =>
    openTarget(privateChat, host, async () => ({ focused: true, chatId: 'wrong', sessionId: 'wrong' }))
  )
})

test('a newer click stops pending tab activation even if an older workspace just became active', async () => {
  const { worktree, identity, linked, chat } = botNavigation()
  let current = true
  const changes: string[] = []
  const host = {
    call: async (method: string) => {
      if (method === 'workspace.readContext') return { workspaceId: current ? 'elsewhere' : identity }
      changes.push(method)
      current = false
      return { opened: true }
    }
  } as unknown as OrcaWorkerApi['host']
  const result = await openTarget(
    linked,
    host,
    async (method) => {
      if (method !== 'session.tabs.listAll') changes.push(method)
      return { snapshots: [{ worktree, tabs: [chat('second')] }] }
    },
    undefined,
    false,
    () => current
  )
  assert.equal(result.opened, false)
  assert.deepEqual(changes, ['workspace.open'])
})

test('a Bot reply with focused true does not prove the user left the previous chat', async () => {
  const { privateChat, home, chat } = botNavigation()
  const host = { call: async () => ({ workspaceId: home }) } as unknown as OrcaWorkerApi['host']
  let opens = 0
  const result = await openTarget(privateChat, host, async (method) => {
    if (method === 'session.tabs.listAll')
      return { snapshots: [{ worktree: home, tabs: [chat('other'), chat('private')], activeTabId: 'tab-other' }] }
    opens++
    return { focused: true, chatId: 'private', sessionId: 'private' }
  })
  assert.equal(result.opened, false)
  assert.equal(opens, 1)
})

test('an unattached group, topic and bot reuse member identity and route to the right room', () => {
  const { view, target } = project({
    bots: [{ id: 'b', name: 'one', chats: [{ chatId: 'member', live: 'replying' }] }],
    groups: [
      {
        id: 'g',
        name: 'Team',
        folderWorkspaceId: 'w',
        members: [{ botId: 'b', sessionId: 'member' }],
        threads: [{ id: 'r', title: 'Planning', members: [] }]
      }
    ]
  })
  const group = view.groups[0]
  assert.deepEqual(group.count, { running: 1, total: 1 })
  assert.deepEqual(target(view.bots[0].children![0]), { kind: 'room', workspace: 'folder:w', room: 'g' })
  assert.deepEqual(target(group.children![1]), { kind: 'room', workspace: 'folder:w', room: 'r' })
  assert.equal(view.threads.length, 0)
})

test('room totals include other topics once and mark missing local member states', () => {
  const { view } = project({
    bots: [{ id: 'b', name: 'bot', chats: [{ chatId: 'sub', live: 'replying' }] }],
    groups: [
      {
        id: 'g',
        name: 'Room',
        folderWorkspaceId: 'group',
        members: [{ botId: 'b', sessionId: 'missing' }],
        threads: [{ id: 'thread', members: [{ botId: 'b', sessionId: 'sub' }] }]
      }
    ]
  })
  assert.deepEqual(view.groups[0].count, { running: 1, total: 2, uncertain: true })
  assert.equal(view.groups[0].children![0].state, 'unknown')
})

test('a bot keeps its home terminal and tab without adding them to its chat count', () => {
  const { view, target } = project({
    bots: [{ id: 'b', name: 'bot', folderWorkspaceId: 'b', chats: [{ chatId: 'root', live: 'idle' }] }],
    snapshots: [
      {
        worktree: 'folder:b',
        tabs: [
          { id: 'main', type: 'agent-session', sessionId: 'root' },
          { id: 'md', type: 'markdown' },
          { id: 'term::pane', type: 'terminal', parentTabId: 'term', leafId: 'pane' }
        ]
      }
    ]
  })
  assert.deepEqual(
    view.bots[0].children!.map((c) => c.kind),
    ['chat', 'tab', 'terminal']
  )
  assert.deepEqual(view.bots[0].count, { running: 0, total: 1 })
  assert.deepEqual(target(view.bots[0].children![2]), {
    kind: 'tab',
    worktree: 'folder:b',
    tabId: 'term::pane',
    leafId: 'pane'
  })
})

test('project session search preserves the parent folders and worktree even when folded', () => {
  const tree = buildTree(
    [{ id: 'p', path: '/root/app', name: 'app' }],
    [
      { id: 'main', projectId: 'p', path: '/root/app', branch: 'main', name: 'app' },
      { id: 'wt', projectId: 'p', path: '/sub', branch: 'dev', name: 'feature' }
    ],
    null
  )
  const rows = visibleRows(tree, new Set(['ws:main']), 'query', (n) => n.kind === 'workspace' && n.workspaceId === 'wt')
  assert.deepEqual(
    rows.map((r) => r.node.label),
    ['/root', 'app', 'feature']
  )
})

test('incomplete and refused sources preserve available data, keep previews out and mark counts incomplete', async () => {
  const inventory = await localInventory(async (method) => {
    switch (method) {
      case 'agent.list':
        return { agents: [], truncated: true }
      case 'worktree.ps':
        return { worktrees: [] }
      case 'terminal.list':
        return { terminals: [] }
      case 'bots.list':
        return { bots: [{ id: 'b', name: 'one' }] }
      case 'bots.chats':
        return { chats: [{ id: 'c', title: 'name', lastAsked: 'private prompt' }] }
      default:
        throw new Error('not available')
    }
  })
  const { view } = project(inventory)
  assert.ok(view.partial)
  assert.ok(view.warnings.length >= 3)
  assert.equal(view.bots[0].children![0].state, 'unknown')
  assert.equal(JSON.stringify(view).includes('private prompt'), false)
})

test('remote bot chat list uses the roster selector and never joins a local id', async () => {
  const data = await otherHosts(async (args) => {
    if (args[1] === 'list' && args[0] === 'bot') return { bots: [{ id: 'b', name: 'pair', server: { on: 'lab' } }] }
    assert.equal(args.at(-1), 'lab')
    if (args[1] === 'chats') return { chats: [{ id: 'c', title: 'Remote' }] }
    return { worktrees: [], agents: [], terminals: [] }
  })
  const { view, target } = project(data[0])
  const remote = view.bots[0].children![0]
  assert.deepEqual(target(remote), { kind: 'bot', bot: 'b', chatId: 'c', server: 'lab' })
  assert.equal(remote.state, 'unknown')
})

test('a tabless chat with a changed identity never activates a workspace or another tab', async () => {
  const host = {
    call: async () => {
      throw new Error('Unexpected workspace mutation')
    }
  } as unknown as OrcaWorkerApi['host']
  for (const reply of [
    { sessionId: 'another', workspaceId: 'project' },
    { sessionId: 'chat', workspaceId: 'another' },
    {}
  ]) {
    const sent: string[] = []
    await assert.rejects(
      () =>
        openTarget(
          { kind: 'chat', sessionId: 'chat', worktree: 'project', workspaceId: 'identity:project' },
          host,
          async (method) => {
            sent.push(method)
            return { ok: true, ...reply }
          }
        ),
      /会话或工作区/
    )
    assert.deepEqual(sent, ['agentSession.reveal'])
  }
})

test('an asynchronously restored chat uses the actual new tab slot exactly once', async () => {
  const host = {
    call: async (method: string) => {
      assert.equal(method, 'workspace.readContext')
      return { workspaceId: 'identity:project' }
    }
  } as unknown as OrcaWorkerApi['host']
  let reads = 0,
    active = false
  const sent: string[] = []
  const rpc = async (method: string, p: Record<string, unknown>) => {
    if (method === 'session.tabs.listAll' && ++reads === 1) return { snapshots: [] }
    if (method !== 'session.tabs.listAll') sent.push(method)
    if (method === 'agentSession.reveal') return { ok: true, sessionId: 'chat', workspaceId: 'project' }
    if (method === 'session.tabs.activate') {
      assert.deepEqual(p, { worktree: 'id:project', tabId: 'new-slot', navigation: 'host' })
      active = true
    }
    const frame = {
      worktree: 'project',
      activeTabId: active ? 'new-slot' : 'same-title',
      tabs: [
        { type: 'agent-session', id: 'same-title', sessionId: 'other', title: 'Same' },
        { type: 'agent-session', id: 'new-slot', sessionId: 'chat', title: 'Same' }
      ]
    }
    return method === 'session.tabs.listAll' ? { snapshots: [frame] } : frame
  }
  const result = await openTarget(
    { kind: 'chat', sessionId: 'chat', worktree: 'project', workspaceId: 'identity:project' },
    host,
    rpc
  )
  assert.ok(result.opened)
  assert.deepEqual(sent, ['agentSession.reveal', 'session.tabs.activate'])
})

test('a sibling split in the active parent cannot confirm a leaf until that leaf becomes active', async () => {
  const host = {} as OrcaWorkerApi['host']
  const sent: string[] = []
  const result = await openTarget(
    { kind: 'tab', worktree: 'w', tabId: 'split::left', leafId: 'left' },
    host,
    async (method) => {
      sent.push(method)
      const frame = {
        worktree: 'w',
        activeTabId: 'split',
        tabs: ['left', 'right'].map((side) => ({
          type: 'terminal',
          id: 'split::' + side,
          parentTabId: 'split',
          leafId: side,
          isActive: side === (method === 'session.tabs.activate' ? 'right' : 'left')
        }))
      }
      return method === 'session.tabs.activate' ? frame : { snapshots: [frame] }
    }
  )
  assert.ok(result.opened)
  assert.deepEqual(sent, ['session.tabs.activate', 'session.tabs.listAll'])
})

test('the right file active in the wrong workspace cannot count as a visible switch', async () => {
  const { view, target } = project({
    worktrees: [{ worktreeId: 'repo', identity: { key: 'test-id' } }],
    snapshots: [{ worktree: 'repo', tabs: [{ id: 'file', type: 'file' }] }]
  })
  const location = target(view.workspaces['identity:test-id'].children![0])!
  let checked = false
  const host = {
    call: async (method: string) => {
      assert.equal(method, 'workspace.readContext')
      checked = true
      return { workspaceId: 'identity:other' }
    }
  } as unknown as OrcaWorkerApi['host']
  const reply = await openTarget(
    location,
    host,
    async () => ({ worktree: 'repo', activeTabId: 'file', tabs: [{ id: 'file', type: 'file', isActive: true }] }),
    undefined,
    false,
    () => !checked
  )
  assert.equal(reply.opened, false)
  assert.ok(checked)
})

test('a stale file selection only retries reads and stops when another click supersedes it', async () => {
  const host = {} as OrcaWorkerApi['host']
  const sent: string[] = []
  const result = await openTarget(
    { kind: 'tab', worktree: 'w', tabId: 'note' },
    host,
    async (method) => {
      sent.push(method)
      const frame = { worktree: 'w', activeTabId: 'other', tabs: [{ type: 'file', id: 'note' }] }
      return method === 'session.tabs.activate' ? frame : { snapshots: [frame] }
    },
    undefined,
    false,
    () => sent.length < 2
  )
  assert.equal(result.opened, false)
  assert.deepEqual(sent, ['session.tabs.activate', 'session.tabs.listAll'])
})

test('late group publication cannot switch away from a newer destination', async () => {
  const calls: string[] = []
  const host = {
    call: async (method: string) => {
      calls.push(method)
    }
  } as unknown as OrcaWorkerApi['host']
  let current = true
  const result = await openTarget(
    { kind: 'room', workspace: 'folder:g', room: 'topic' },
    host,
    async (method, p) => {
      calls.push(method)
      assert.equal((p.command as { botGroupId: string }).botGroupId, 'topic')
      current = false
      return { ok: true, result: { tabId: 'existing' } }
    },
    undefined,
    false,
    () => current
  )
  assert.equal(result.opened, false)
  assert.deepEqual(calls, ['layout.apply'])
})

test('paired bot and terminal keep their original host and refuse a failed focus', async () => {
  const sent: string[][] = []
  const host = {} as OrcaWorkerApi['host']
  const rpc = async () => {
    throw new Error('Unexpected local request')
  }
  const cli = async (args: string[]) => {
    sent.push(args)
    return { focused: false, focus: { navigated: false } }
  }
  await assert.rejects(() => openTarget({ kind: 'bot', bot: 'b', chatId: 'a', server: 'lab' }, host, rpc, cli))
  await assert.rejects(() => openTarget({ kind: 'terminal', handle: 't', server: 'lab' }, host, rpc, cli))
  assert.deepEqual(sent, [
    ['bot', 'chats', 'open', 'a', '--bot', 'b', '--focus', '--environment', 'lab'],
    ['terminal', 'switch', '--terminal', 't', '--environment', 'lab']
  ])
})

test('navigation dispatch uses only original tabs, sessions, rooms or handles; refusals fail closed', async () => {
  const sent: unknown[] = []
  const host = {
    call: async (method: string, params: unknown) => {
      sent.push([method, params])
      return { opened: true, focused: true }
    }
  } as unknown as OrcaWorkerApi['host']
  const rpc = async (method: string, args: unknown) => {
    sent.push([method, args])
    return {
      ok: true,
      result: { tabId: 'g' },
      worktree: 'w',
      sessionId: 'native',
      activeTabId: 't',
      tabs: [{ id: 't' }],
      focused: true
    }
  }
  await openTarget({ kind: 'tab', worktree: 'w', tabId: 't' }, host, rpc)
  await openTarget({ kind: 'chat', sessionId: 'native' }, host, rpc)
  await openTarget({ kind: 'bot', bot: 'b', chatId: 'c' }, host, rpc)
  await openTarget({ kind: 'terminal', handle: 'h' }, host, rpc)
  assert.deepEqual(sent, [
    ['session.tabs.activate', { worktree: 'w', tabId: 't', navigation: 'host' }],
    ['agentSession.reveal', { sessionId: 'native' }],
    ['bots.chats.open', { bot: 'b', chatId: 'c', focus: true }],
    ['terminal.focus', { terminalId: 'h' }]
  ])
  await openTarget({ kind: 'room', workspace: 'folder:w', room: 'g' }, host, rpc)
  assert.equal((sent[4] as [string])[0], 'layout.apply')
  assert.deepEqual(sent[5], ['workspace.open', { workspaceId: 'folder:w' }])
  await assert.rejects(() => openTarget({ kind: 'chat', sessionId: 'gone' }, host, async () => ({ ok: false })))
  await assert.rejects(() => openTarget({ kind: 'tab', worktree: 'w', tabId: 'wrong' }, host, rpc))
})
