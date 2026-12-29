import { assert, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import { buildIndex, type Inventory, type Item, type Target } from './sessions'
import { localInventory, openTarget, otherHosts } from './session-source'
import { conversations } from './panel/conversations'
import { filterItems } from './panel/session-view'
import { visibleRows } from './panel/rows'
import { buildTree } from './tree'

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

test('agent list adds Floating to a complete worktree page without duplicating agent rows', async () => {
  for (const mode of ['complete', 'legacy', 'truncated']) {
    const calls: string[] = []
    const inventory = await localInventory(async (args) => {
      assert.equal(args.at(-1), 'local')
      const method = args.slice(0, 2).join('.')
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
            { worktreeId: 'global-floating-terminal', orcaSessionId: 'float', kind: 'chat', title: 'Floating', state: 'idle' },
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
    assert.equal(calls.filter((c) => c === 'agent.list').length, 1)
    const { view } = project(inventory)
    assert.equal(view.threads.length, 2)
    assert.equal(view.threads.find(t => t.floating)?.label, 'Floating')
    const projectRow = view.threads.find(t => !t.floating)!
    assert.equal(projectRow.label, 'Agent name')
    assert.equal(projectRow.state, 'done')
    assert.equal(view.workspaces.a.count?.running, 0)
    assert.equal(view.partial, mode === 'truncated')
    assert.ok(!/not-for-panel|private-test/.test(JSON.stringify(view)))
  }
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

test('a newer click cancels a delayed workspace lookup without sending a switch', async () => {
  let current = true
  const host = { call: async (method: string) => {
    assert.equal(method, 'workspace.readContext')
    current = false
    return { workspaceId: 'other' }
  } } as unknown as OrcaWorkerApi['host']
  const result = await openTarget({ kind: 'workspace', workspaceId: 'w' }, host, undefined, () => current)
  assert.deepEqual(result, { opened: false, notice: '' })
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
  const inventory = await localInventory(async args => {
    if (args[0] === 'bot' && args[1] === 'list') return { bots: [{ id: 'b', name: 'one' }] }
    switch (args[0]) {
      case 'agent':
        return { agents: [], truncated: true }
      case 'worktree':
        return { worktrees: [] }
      case 'terminal':
        return { terminals: [] }
      case 'bot':
        return { chats: [{ id: 'c', title: 'name', lastAsked: 'private prompt' }] }
      default:
        throw new Error('not available')
    }
  })
  const { view } = project(inventory)
  assert.ok(view.partial)
  assert.ok(view.warnings.length >= 1)
  assert.equal(view.bots[0].children![0].state, 'unknown')
  assert.equal(JSON.stringify(view).includes('private prompt'), false)
})

test('remote bot chat list uses the roster selector and never joins a local id', async () => {
  const data = await otherHosts(async (args) => {
    if (args[1] === 'list' && args[0] === 'bot') return { bots: [{ id: 'b', name: 'pair', server: { on: 'lab' } }] }
    if (args[0] === 'environment') return { environments: [{ id: 'stable', name: 'lab' }] }
    assert.equal(args.at(-1), 'stable')
    if (args[1] === 'chats') return { chats: [{ id: 'c', title: 'Remote' }] }
    return { worktrees: [], agents: [], terminals: [] }
  })
  const { view, target } = project(data[0])
  const remote = view.bots[0].children![0]
  assert.deepEqual(target(remote), { kind: 'bot', bot: 'b', chatId: 'c', server: 'stable' })
  assert.equal(remote.state, 'unknown')
})

test('tabless chats only open their known workspace and never launch an agent', async () => {
  const calls: string[] = []
  let shown = 'elsewhere'
  const host = {
    call: async (method: string, args: { workspaceId: string }) => {
      if (method === 'workspace.readContext') return { workspaceId: shown }
      assert.equal(method, 'workspace.open')
      calls.push(args.workspaceId)
      shown = args.workspaceId
      return { opened: true }
    }
  } as unknown as OrcaWorkerApi['host']
  const known = await openTarget({ kind: 'chat', sessionId: 'x', worktree: 'w', workspaceId: 'identity:w' }, host)
  assert.ok(!known.opened && known.workspaceOpened)
  const unknown = await openTarget({ kind: 'chat', sessionId: 'x' }, host)
  assert.ok(!unknown.opened && !unknown.workspaceOpened)
  assert.deepEqual(calls, ['identity:w'])
})

test('local inventory relies only on documented CLI lists', async () => {
  const cli: string[][] = []
  const inventory = await localInventory(async args => {
    cli.push(args)
    return { bots: [{ id: 'bot', name: 'Bot' }], worktrees: [], agents: [], terminals: [], chats: [{ id: 'chat', title: 'Title', lastAsked: 'secret' }] }
  })
  assert.deepEqual(cli.map(args => args.join(' ')).sort(), [
    'agent list --environment local',
    'bot chats --bot bot --all --environment local',
    'bot list --environment local',
    'terminal list --limit 2000 --include-visual-layouts --environment local',
    'worktree ps --limit 2000 --environment local'
  ])
  const { view } = project(inventory)
  assert.equal(view.bots[0].children![0].label, 'Title')
  assert.ok(!JSON.stringify(view).includes('secret'))
})

test('a failed local Bot command never switches hosts or falls back to private navigation', async () => {
  const calls: string[][] = []
  const host = { call: async () => { throw Error('unexpected host request') } } as unknown as OrcaWorkerApi['host']
  await assert.rejects(() => openTarget({ kind: 'bot', bot: 'owner', chatId: 'private' }, host, async args => {
    calls.push(args)
    throw Error('unavailable')
  }), /unavailable/)
  assert.deepEqual(calls, [['bot', 'chats', 'open', 'private', '--bot', 'owner', '--focus', '--environment', 'local']])
})

test('an unconfirmed workspace switch cannot report tab or workspace success', async () => {
  const host = { call: async (method: string) => method === 'workspace.open'
    ? { opened: false } : { workspaceId: 'other' } } as unknown as OrcaWorkerApi['host']
  const result = await openTarget({ kind: 'chat', sessionId: 'x', worktree: 'w', workspaceId: 'w' }, host)
  assert.ok(!result.opened && !result.workspaceOpened && result.notice)
})

test('paired bot and terminal keep their original host and refuse a failed focus', async () => {
  const sent: string[][] = []
  const host = {} as OrcaWorkerApi['host']
  const cli = async (args: string[]) => {
    sent.push(args)
    return { focused: false, focus: { navigated: false } }
  }
  await assert.rejects(() => openTarget({ kind: 'bot', bot: 'b', chatId: 'a', server: 'lab' }, host, cli))
  await assert.rejects(() => openTarget({ kind: 'terminal', handle: 't', server: 'lab' }, host, cli))
  assert.deepEqual(sent, [
    ['bot', 'chats', 'open', 'a', '--bot', 'b', '--focus', '--environment', 'lab'],
    ['terminal', 'switch', '--terminal', 't', '--environment', 'lab']
  ])
})

test('direct workspace and terminal picks use public host methods only', async () => {
  const sent: unknown[] = []
  let workspaceId = 'elsewhere'
  const host = {
    call: async (method: string, params: { workspaceId: string }) => {
      if (method === 'workspace.readContext') return { workspaceId }
      if (method === 'workspace.open') workspaceId = params.workspaceId
      sent.push([method, params])
      return { opened: true, focused: true }
    }
  } as unknown as OrcaWorkerApi['host']
  const unexpected = async () => { throw Error('unexpected request') }
  await openTarget({ kind: 'workspace', workspaceId: 'w' }, host, unexpected)
  await openTarget({ kind: 'terminal', handle: 'h' }, host, unexpected)
  assert.deepEqual(sent, [['workspace.open', { workspaceId: 'w' }], ['terminal.focus', { terminalId: 'h' }]])
})
