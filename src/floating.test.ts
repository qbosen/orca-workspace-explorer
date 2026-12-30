import { assert, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import { buildIndex, type Target, type Tab } from './sessions'
import { conversations, entryKey } from './panel/conversations'
import { openTarget } from './session-source'

const floating = 'global-floating-terminal'
const selector = 'id:global-floating-terminal'
const chat = {
  id: 'agent-session:original',
  type: 'agent-session',
  sessionId: 'original',
  title: 'Session',
  agent: 'pi'
}

function inventory(tabs: Tab[]) {
  const targets = new Map<string, Target>()
  const view = buildIndex(
    {
      snapshots: [{ worktree: floating, tabs }],
      worktrees: [],
      agents: [],
      bots: [],
      groups: [],
      terminals: [],
      partial: false,
      warnings: []
    },
    targets
  )
  const rows = conversations(view).filter((row) => row.source === 'Floating')
  return { targets, rows, workspace: view.workspaces[floating] }
}

function desktop(commands: unknown[]) {
  return {
    call: async (method: string, params: unknown) => {
      commands.push([method, params])
      return { ran: true }
    }
  } as unknown as OrcaWorkerApi['host']
}

const other = { ...chat, id: 'agent-session:other', sessionId: 'other', title: 'Second' }
const frame = (selected: Tab, tabs: Tab[] = [other, chat]) => ({
  snapshots: [
    {
      worktree: floating,
      activeTabId: selected.id,
      tabs: tabs.map((tab) => ({ ...tab, isActive: tab.id === selected.id }))
    }
  ]
})

function selectedTarget() {
  const { rows, targets } = inventory([other, chat])
  const row = rows.find((r) => r.item.key.includes(chat.id))!
  assert.equal(entryKey(row.item), 'entry:' + JSON.stringify(['', 'session', 'original']))
  return targets.get(row.item.open!)!
}

test('without consent an existing Floating chat cannot trigger any navigation or desktop access', async () => {
  const calls: unknown[] = []
  const reply = await openTarget(
    selectedTarget(),
    desktop(calls),
    async (m) => {
      calls.push(m)
      return frame(chat)
    },
    async (args) => {
      calls.push(args)
    }
  )
  assert.equal(reply.opened, false)
  assert.deepEqual(calls, [])
})

function harness(
  opts: {
    hidden?: boolean
    nested?: boolean
    ignored?: boolean
    stale?: boolean
    duplicate?: boolean
    closed?: boolean
    changed?: boolean
    truncated?: boolean
    wrongSibling?: boolean
    otherApp?: boolean
    desktopOnly?: boolean
    twoWindows?: boolean
    reject?: boolean
  } = {}
) {
  const commands: unknown[] = []
  let selected = other
  let reads = 0
  let clicks = 0
  const tabList = async (method: string) => {
    commands.push(method)
    if (method === 'agentSession.reveal') {
      // 0.5.5 could update the inventory but the desktop remained on the other chat.
      selected = chat
      return { ok: true, workspaceId: floating, sessionId: chat.sessionId }
    }
    if (method !== 'session.tabs.listAll') throw Error('unexpected mutation')
    const second = opts.duplicate ? { ...other, title: chat.title } : other
    const original = opts.stale || (opts.changed && reads > 0) ? { ...chat, sessionId: 'new' } : chat
    reads++
    return frame(selected, [second, original])
  }
  const app = { bundleId: 'com.stablyai.orca', pid: 87 }
  const window = { id: 123, isOffscreen: false, isMinimized: false }
  const main = '22 button Session, Pi, Floating workspace, ' + (opts.closed ? '已关闭' : '代理已完成')
  const card = '21 container\n\t' + main + '\n\t23 button 移至“已完成”: ' + (opts.wrongSibling ? 'X' : 'Session')
  const cli = async (args: string[]) => {
    commands.push(args[1])
    const flag = (name: string) => args[args.indexOf(name) + 1]
    assert.equal(args[0], 'computer')
    assert.equal(flag('--app'), app.bundleId)
    assert.equal(flag('--environment'), 'local')
    if (args[1] === 'list-windows') return { app, windows: opts.twoWindows ? [window, window] : [window] }
    assert.ok(args.includes('--no-screenshot') && !args.includes('--restore-window'))
    assert.equal(flag('--window-id'), '123')
    if (args[1] === 'click') {
      assert.equal(flag('--element-index'), '22')
      clicks++
      if (opts.reject) throw new Error('Sensitive text')
      if (!opts.desktopOnly) selected = chat
      return { action: { delivery: 'background', verification: opts.ignored ? { reason: 'suspected_noop' } : null } }
    }
    assert.equal(args[1], 'get-app-state')
    const sub = args.includes('--element-index')
    if (sub) assert.equal(flag('--element-index'), '21')
    const visible = clicks > 0 && !opts.hidden
    const treeText = sub
      ? card
      : '1 HTML\n' +
        (opts.nested ? '\t11 HTML\n\t\t21 container\n\t\t\t' : '\t21 container\n\t\t') +
        main +
        '\n' +
        (visible ? '35 button 最小化浮动工作区' : '55 button 显示浮动工作区')
    return {
      snapshot: {
        app: opts.otherApp ? { ...app, pid: 89 } : app,
        window,
        treeText,
        rootElementIndex: sub ? 21 : undefined,
        truncation: { truncated: !!opts.truncated }
      }
    }
  }
  return {
    open: (allowed = async () => true) => openTarget(selectedTarget(), desktop(commands), tabList, cli, true, undefined, allowed),
    commands,
    clicks: () => clicks
  }
}

test('revoking permission during a Floating lookup prevents the simulated click', async () => {
  const h = harness()
  assert.equal((await h.open(async () => false)).opened, false)
  assert.equal(h.clicks(), 0)
})

test('revocation stops the next Floating read or click, including checks after the click', async () => {
  const baseline = harness()
  await baseline.open()
  const timeline = baseline.commands
  assert.ok(timeline.indexOf('click') > 0 && timeline.at(-1) === 'get-app-state')
  for (let stop = 0; stop <= timeline.length; stop++) {
    const h = harness()
    const result = await h.open(async () => h.commands.length < stop)
    assert.equal(result.opened, false, 'revoked after ' + stop)
    assert.deepEqual(h.commands, timeline.slice(0, stop))
    assert.equal(h.clicks(), stop > timeline.indexOf('click') ? 1 : 0)
  }
})

test('the synthetic Floating flow requires one activation, a visible panel and the matching host tab', async () => {
  const h = harness()
  const result = await h.open()
  assert.ok(result.opened)
  assert.equal(h.clicks(), 1)
  assert.ok(
    h.commands.every((m) => ['get-app-state', 'list-windows', 'click', 'session.tabs.listAll'].includes(String(m)))
  )
})

test('host selection alone is not desktop success, nor is a visible panel on the old chat', async () => {
  for (const opts of [{ ignored: true }, { hidden: true }, { desktopOnly: true }]) {
    const h = harness(opts)
    assert.equal((await h.open()).opened, false)
    assert.equal(h.clicks(), 1)
  }
})

test('ambiguous, stale, closed or unverified native buttons cannot be clicked', async () => {
  for (const opts of [
    { nested: true },
    { stale: true },
    { duplicate: true },
    { closed: true },
    { changed: true },
    { truncated: true },
    { wrongSibling: true },
    { otherApp: true },
    { twoWindows: true }
  ]) {
    const h = harness(opts)
    await assert.rejects(() => h.open())
    assert.equal(h.clicks(), 0)
  }
})

test('a failed native click is never retried or replaced by a second activation', async () => {
  const h = harness({ reject: true })
  await assert.rejects(() => h.open())
  assert.equal(h.clicks(), 1)
  assert.equal(h.commands.includes('agentSession.reveal'), false)
})

test('Floating selector is also used for disconnected split leaves, preserving tab and leaf IDs', async () => {
  const tab = { type: 'terminal', parentTabId: 'panel', leafId: 'right', id: 'panel::right' }
  const { workspace, targets } = inventory([tab])
  const target = targets.get(workspace.children![0].open!)!
  const sent: unknown[] = []
  await openTarget(target, desktop(sent), async (method, params) => {
    sent.push([method, params])
    return { worktree: floating, activeTabId: tab.id, tabs: [tab] }
  })
  assert.deepEqual(sent, [
    ['session.tabs.activate', { worktree: selector, tabId: tab.id, leafId: 'right', navigation: 'host' }]
  ])
})

test('a session without a known workspace can be revealed but cannot confirm selection', async () => {
  const calls: unknown[] = []
  const result = await openTarget(
    { kind: 'chat', sessionId: chat.sessionId },
    desktop(calls),
    async (method, params) => {
      calls.push([method, params])
      return { ok: true, workspaceId: 'project', sessionId: chat.sessionId }
    }
  )
  assert.equal(result.opened, false)
  assert.deepEqual(calls, [['agentSession.reveal', { sessionId: chat.sessionId }]])
})
