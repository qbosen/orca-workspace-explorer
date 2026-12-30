import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import type { OrcaWorkerApi } from 'orca/worker'
import * as main from './worker'
import { parseCliAgents } from './titles'

const project = { id: 'p1', name: 'app', kind: 'git', hostId: 'local', path: '/Users/me/Space/app' }
const workspace = {
  id: 'w1',
  kind: 'worktree',
  name: 'main',
  project: 'app',
  projectId: 'p1',
  path: project.path,
  branch: 'main',
  hostId: 'local'
}

function host() {
  return mockHost({
    capabilities: ['workspace:read', 'workspace:write', 'terminal:send', 'storage:own'],
    results: {
      'project.list': { projects: [project], truncated: false },
      'workspace.list': { workspaces: [workspace], truncated: false },
      'terminal.create': { terminalId: 't1' },
      'terminal.focus': { focused: true },
      'workspace.open': { opened: true }
    }
  })
}

test('loads projects and workspaces as one tree', async () => {
  const worker = await mountWorker({ default: api => main.default(api, { looks: async () => new Map() }) }, { host: host() })
  const tree = await worker.request('tree.load')
  assert.equal(tree.nodes.length, 1)
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('a terminal starts in the workspace and is brought to the front', async () => {
  const h = host()
  const worker = await mountWorker(main, { host: h })
  await worker.request('terminal.launch', { workspaceId: 'w1' })
  assert.deepEqual(h.callsOf('terminal.create'), [{ workspaceId: 'w1' }])
  assert.deepEqual(h.callsOf('terminal.focus'), [{ terminalId: 't1' }])
  await worker.deactivate()
})

test('a rejected terminal focus does not silently switch to another tab or start a second terminal', async () => {
  for (const focus of [{ focused: false }, () => { throw new Error('Synthetic terminal failure') }]) {
    const h = mockHost({
      capabilities: ['workspace:read', 'workspace:write', 'terminal:send', 'storage:own'],
      results: { 'terminal.create': { terminalId: 'new' }, 'terminal.focus': focus }
    })
    const worker = await mountWorker(main, { host: h })
    try {
      await assert.rejects(() => worker.request('terminal.launch', { workspaceId: 'w1' }), /终端已创建/)
      assert.deepEqual(h.callsOf('terminal.create'), [{ workspaceId: 'w1' }])
      assert.deepEqual(h.callsOf('terminal.focus'), [{ terminalId: 'new' }])
      assert.deepEqual(h.callsOf('workspace.open'), [])
    } finally {
      await worker.deactivate()
    }
  }
})

test('the panel cannot send raw destinations to the worker or reuse an unknown key', async () => {
  const h = host()
  const worker = await mountWorker(main, { host: h })
  try {
    for (const key of ['', 'unknown', JSON.stringify(['', 'chat', 'bot', 'missing'])]) {
      await assert.rejects(() => worker.request('sessions.open', { key }))
    }
    assert.deepEqual(h.callsOf('workspace.open'), [])
    assert.deepEqual(h.callsOf('terminal.focus'), [])
  } finally {
    await worker.deactivate()
  }
})

test('a rename passes the trimmed name to the host and refuses a blank one', async () => {
  const h = mockHost({ capabilities: ['workspace:write'], results: { 'workspace.rename': { name: 'docs' } } })
  const worker = await mountWorker(main, { host: h })
  assert.deepEqual(await worker.request('workspace.rename', { workspaceId: 'w1', name: '  docs ' }), { name: 'docs' })
  assert.deepEqual(h.callsOf('workspace.rename'), [{ workspaceId: 'w1', name: 'docs' }])
  await assert.rejects(() => worker.request('workspace.rename', { workspaceId: 'w1', name: '   ' }))
  await assert.rejects(() => worker.request('workspace.rename', { workspaceId: '', name: 'docs' }))
  await worker.deactivate()
})

test('models of an agent that cannot list them come back empty and unsupported', async () => {
  const worker = await mountWorker({ default: api => main.default(api, { models: async () => [] }) }, { host: host() })
  const catalog = await worker.request('models.get', { agent: 'copilot' })
  assert.deepEqual(catalog, { agent: 'copilot', models: [], fetchedAt: 0, supported: false })
  await assert.rejects(() => worker.request('models.get', { agent: 'Bad Agent' }))
  await worker.deactivate()
})

test('refuses a request without a workspace id', async () => {
  const worker = await mountWorker(main, { host: host() })
  await assert.rejects(() => worker.request('workspace.open', { workspaceId: '' }))
  await worker.deactivate()
})

test('the worker strips an in-flight preview after switching to Title', async () => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  let started!: () => void
  const reading = new Promise<void>(resolve => { started = resolve })
  const worker = await mountWorker({ default: api => main.default(api, {
    texts: async () => {
      started()
      await gate
      return { w1: { title: 'Example', message: 'Preview', messageAt: 1 } }
    }
  }) }, { host: host() })
  await worker.request('preferences.write', { key: 'display:v1', value: { detail: 'message' } })
  const pending = worker.request('agents.text', { includeMessage: true })
  await reading
  await worker.request('preferences.write', { key: 'display:v1', value: { detail: 'title' } })
  release()
  assert.deepEqual(await pending, { w1: { title: 'Example' } })
  await worker.request('preferences.write', { key: 'display:v1', value: { detail: 'message' } })
  assert.equal((await worker.request('agents.text', { includeMessage: true })).w1.message, 'Preview')
  await worker.deactivate()
})

test('out-of-contract launch surfaces never reach the CLI', async () => {
  const calls: unknown[] = []
  const worker = await mountWorker({ default: api => main.default(api, {
    launch: async input => { calls.push(input.surface) }
  }) }, { host: host() })
  for (const surface of ['chat', 'terminal', 'invalid' as 'chat'] as const) {
    await worker.request('agent.launch', { workspaceId: 'w1', agent: 'pi', surface })
  }
  assert.deepEqual(calls, ['chat', 'terminal', undefined])
  await worker.deactivate()
})

function titlesHost(agentLists: Record<string, unknown> = {}, firstPath = '/Users/me/app/') {
  const calls: unknown[] = []
  const api = {
    host: {
      call: async (method: string, params: { workspaceId?: string }) => {
        if (method === 'workspace.list') {
          return {
            workspaces: [
              { id: 'w1', path: firstPath },
              { id: 'w2', path: '/Users/me/other' }
            ]
          }
        }
        calls.push(params)
        return agentLists[params.workspaceId ?? ''] ?? { agents: [] }
      }
    }
  }
  return { orca: api as unknown as OrcaWorkerApi, calls }
}

test('titles come from the CLI by folder path, with a trailing slash ignored', async () => {
  const { orca, calls } = titlesHost()
  const agents = [{ path: '/Users/me/app', title: 'Fix tests', message: 'Done.', updatedAt: 1 }]
  assert.deepEqual(await main.loadTitles(orca, async () => agents), {
    w1: { title: 'Fix tests', message: 'Done.', messageAt: 1 }
  })
  assert.deepEqual(calls, [])
})

test('Windows titles distinguish projects that share a path and preserve secondary folder IDs', async () => {
  const path = 'D:\\项目\\App'
  const workspaces = [
    { id: 'identity:first', projectId: 'r1', path },
    { id: 'identity:second', projectId: 'r2', path },
    { id: 'r1::' + path + '::workspace:more', projectId: 'r1', path },
    { id: 'identity:third', projectId: 'r3', path },
    { id: 'identity:paired', projectId: 'r1', path, hostId: 'runtime:other' }
  ]
  const api = { host: { call: async () => ({ workspaces }) } } as unknown as OrcaWorkerApi
  const agents = parseCliAgents(JSON.stringify({ result: { agents: [
    { worktreeId: 'r1::d:/项目/App', title: 'First' },
    { worktreeId: 'r1::d:/项目/App', hostId: 'runtime:other', title: 'Paired', updatedAt: 9 },
    { worktreeId: 'r2::' + path, title: 'Second' },
    { worktreeId: 'r1::d:/项目/App::workspace:more', title: 'More' }
  ] } }))
  assert.deepEqual(await main.loadTitles(api, async () => agents), {
    'identity:first': { title: 'First' },
    'identity:paired': { title: 'Paired' },
    'identity:second': { title: 'Second' },
    ['r1::' + path + '::workspace:more']: { title: 'More' }
  })
})

test('without the CLI, titles come from agents.list per workspace', async () => {
  const { orca } = titlesHost({ w2: { agents: [{ title: 'Review PR', task: null }] } })
  assert.deepEqual(await main.loadTitles(orca, async () => null), { w2: { title: 'Review PR' } })
})

test('a workspace path through a symlink matches the real folder the CLI reports', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'titles-'))
  try {
    const real = join(dir, 'real')
    const link = join(dir, 'link')
    await mkdir(real)
    await symlink(real, link)
    const { orca } = titlesHost({}, link)
    const agents = [{ path: await realpath(real), title: 'Fix tests', updatedAt: 1 }]
    assert.deepEqual(await main.loadTitles(orca, async () => agents), { w1: { title: 'Fix tests' } })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('two folder workspaces on one folder keep their own agents, told apart by the ::workspace: suffix', async () => {
  const api = {
    host: {
      call: async () => ({
        workspaces: [
          { id: 'r1::/Users/me/hacks', path: '/Users/me/hacks' },
          { id: 'r1::/Users/me/hacks::workspace:abc', path: '/Users/me/hacks' }
        ]
      })
    }
  }
  const agents = [
    { path: '/Users/me/hacks::workspace:abc', title: 'MMM chat', message: 'Hi', updatedAt: 2 },
    { path: '/Users/me/hacks', title: 'main chat', updatedAt: 1 }
  ]
  assert.deepEqual(await main.loadTitles(api as unknown as OrcaWorkerApi, async () => agents), {
    'r1::/Users/me/hacks': { title: 'main chat' },
    'r1::/Users/me/hacks::workspace:abc': { title: 'MMM chat', message: 'Hi', messageAt: 2 }
  })
})
