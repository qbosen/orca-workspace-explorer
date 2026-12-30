// Every destination is synthetic. The worker can only mutate this fixture.
const assert = require('node:assert/strict')
const { mountPanel, withBrowser, selectConversationTab } = require('./panel-harness.cjs')
const home = 'folder:local',
  room = 'folder:room',
  repo = 'repo::/test/repo',
  branch = 'repo::/test/branch',
  other = 'docs::/test/docs'
const primary = 'identity:main',
  linked = 'identity:feature',
  docs = 'identity:docs'
const chat = (id, title) => ({
  type: 'agent-session',
  id: 'tab-' + id,
  sessionId: id,
  title,
  agent: 'pi',
  chatStatus: { state: 'done' }
})
function frame(worktree, tabs) {
  return { worktree, tabs: tabs.map((t, i) => ({ ...t, isActive: i === 0 })), activeTabId: tabs[0].id }
}
function fixture() {
  const actions = []
  const ui = { workspace: docs, tab: 'tab-d', leaf: null, chat: 'd' }
  const controls = { refuse: null, stale: false, wrongRoom: false }
  const inventory = {
    projects: [
      { id: 'repo', path: '/test/repo', name: 'App' },
      { id: 'docs', path: '/test/docs', name: 'Guides' }
    ],
    workspaces: [
      { id: primary, path: '/test/repo', branch: 'main', projectId: 'repo', name: 'App' },
      { id: linked, path: '/test/branch', branch: 'topic', projectId: 'repo', name: 'Feature' },
      { id: docs, path: '/test/docs', branch: 'manual', projectId: 'docs', name: 'Guides' }
    ],
    worktrees: [
      { worktreeId: repo, identity: { key: 'main' } },
      { worktreeId: branch, identity: { key: 'feature' } },
      { worktreeId: other, identity: { key: 'docs' } },
      { worktreeId: home, botHome: true }
    ],
    bots: [
      {
        id: 'bot',
        name: 'Local',
        agent: 'pi',
        folderWorkspaceId: 'local',
        workspaceChats: { [branch]: 'b' },
        chats: [
          { chatId: 'a', title: 'Private', live: 'idle' },
          { chatId: 'b', title: 'Twin', live: 'replying' },
          { chatId: 'old', title: 'Restore', closed: true },
          { chatId: 'member', title: 'Member' }
        ]
      }
    ],
    folders: [{ id: 'team', keys: ['local/bot'], name: 'Team', folded: false }],
    groups: [
      {
        id: 'room-id',
        name: 'Design',
        folderWorkspaceId: 'room',
        members: [{ botId: 'bot', sessionId: 'member' }],
        threads: [{ id: 'topic-id', title: 'Topic', members: [{ botId: 'bot', sessionId: 'topic-member' }] }]
      }
    ],
    terminals: [
      { handle: 'left-handle', worktreeId: branch, tabId: 'split', leafId: 'left', connected: true },
      { handle: 'stale-handle', worktreeId: branch, tabId: 'split', leafId: 'right', connected: false }
    ],
    agents: [
      { kind: 'chat', worktreeId: other, orcaSessionId: 'hidden', title: 'Without tab', state: 'idle' },
      { kind: 'terminal', worktreeId: branch, paneKey: 'split:left', orcaSessionId: 'shell', state: 'waiting' }
    ],
    snapshots: [
      frame(home, [chat('a', 'Private'), chat('b', 'Twin')]),
      frame(repo, [chat('m', 'Main chat')]),
      frame(other, [chat('d', 'Manual chat')]),
      frame(branch, [
        chat('first', 'First'),
        {
          ...chat('second', 'Linked chat'),
          chatStatus: { state: 'working', children: [{ id: 'step', name: 'Read-only child', state: 'working' }] }
        },
        { type: 'file', id: 'file', title: 'notes.md' },
        { type: 'browser', id: 'browser', title: 'Web preview' },
        ...['left', 'right'].map((side) => ({
          id: 'split::' + side,
          parentTabId: 'split',
          leafId: side,
          type: 'terminal',
          title: 'Pane ' + side
        }))
      ])
    ]
  }
  const identity = (w) =>
    new Map([
      [branch, linked],
      [repo, primary],
      [other, docs]
    ]).get(w) ?? w
  const snapshot = (w) => inventory.snapshots.find((f) => f.worktree === w)
  function select(w, id) {
    const s = snapshot(w)
    const tab = s.tabs.find((t) => t.id === id)
    assert.ok(tab)
    s.activeTabId = id
    for (const item of s.tabs) item.isActive = item === tab
    Object.assign(ui, { workspace: identity(w), tab: id, chat: tab.sessionId ?? null, leaf: tab.leafId ?? null })
  }
  function record(...args) {
    actions.push(args)
    if (controls.refuse === args[0]) throw new Error('Host refused ' + args[0])
  }
  async function host(method, p) {
    if (method === 'workspace.readContext') return { workspaceId: ui.workspace }
    if (method === 'workspace.open') {
      record('open', p.workspaceId)
      if (controls.refuse === 'open-result') return { opened: false }
      ui.workspace = p.workspaceId
      return { opened: true }
    }
    if (method === 'terminal.focus') {
      record('focus', p.terminalId)
      if (controls.refuse === 'focus-result') return { focused: false }
      if (p.terminalId === 'left-handle') select(branch, 'split::left')
      else if (p.terminalId === 'new-terminal') ui.tab = p.terminalId
      else throw Error('unexpected terminal')
      return { focused: true }
    }
    if (method === 'terminal.create') {
      record('create', p.workspaceId)
      return { terminalId: 'new-terminal' }
    }
    if (method === 'workspace.rename') {
      record('rename', p.workspaceId, p.name)
      inventory.workspaces.find((w) => w.id === p.workspaceId).name = p.name
      return { name: p.name }
    }
    throw Error('Unexpected SDK ' + method)
  }
  async function rpc(method, p) {
    if (method === 'bots.chats.open') {
      record('private', p.bot, p.chatId, p.focus)
      const id = p.chatId === 'old' ? 'successor' : p.chatId
      if (!snapshot(home).tabs.some((t) => t.sessionId === id)) snapshot(home).tabs.push(chat(id, 'Restore'))
      if (!controls.stale) select(home, 'tab-' + id)
      return { chatId: p.chatId, sessionId: id, focused: true }
    }
    if (method === 'session.tabs.activate') {
      const w = p.worktree.replace(/^id:/, '')
      record('tab', w, p.tabId, p.leafId ?? null, p.navigation)
      const s = snapshot(w)
      const tab = s.tabs.find((t) => t.id === p.tabId)
      if (!controls.stale && (tab.type !== 'agent-session' || ui.workspace === identity(w))) select(w, p.tabId)
      return s
    }
    if (method === 'agentSession.reveal') {
      record('restore', p.sessionId)
      // Publishing a tab changes the host inventory, not the selected desktop chat.
      if (!controls.stale && !snapshot(other).tabs.some((t) => t.sessionId === p.sessionId))
        snapshot(other).tabs.push(chat(p.sessionId, 'Restored'))
      return { ok: true, sessionId: controls.stale ? 'wrong' : p.sessionId, workspaceId: other }
    }
    if (method === 'layout.apply') {
      const cmd = p.command
      record('room', cmd.type, cmd.workspace, cmd.botGroupId)
      if (controls.wrongRoom) return { ok: false }
      if (controls.roomWait) await controls.roomWait
      ui.tab = 'room-' + cmd.botGroupId
      return { ok: true, result: { tabId: ui.tab } }
    }
    throw Error('Unexpected RPC ' + method)
  }
  async function cli(args) {
    const [scope, action, verb] = args
    if (scope === 'bot' && action === 'list') return { bots: [{ id: 'bot', name: 'Remote', server: { on: 'lab' } }] }
    if (scope === 'environment') return { environments: [{ id: 'paired', name: 'lab' }] }
    assert.equal(args.at(-1), 'lab')
    if (action === 'chats' && verb === 'open') {
      record('remote', ...args)
      ui.remote = args[3]
      return { focused: true }
    }
    if (action === 'chats') return { chats: [{ id: 'b', title: 'Twin' }] }
    if (scope === 'worktree') return { worktrees: [] }
    if (scope === 'agent') return { agents: [] }
    if (scope === 'terminal') return { terminals: [] }
    throw Error('Unexpected CLI')
  }
  async function effect(name, ...args) {
    record(name, ...args)
    if (name === 'delete' && controls.dirty && !args[1])
      throw Error('It has changed files. Use Force Delete to delete it anyway.')
    if (name === 'delete') inventory.workspaces = inventory.workspaces.filter((w) => w.id !== args[0])
    if (name === 'unread')
      inventory.workspaces.find((w) => w.id === args[0]).status = { state: 'idle', unread: args[1] }
  }
  return {
    host,
    rpc,
    cli,
    effect,
    inventory,
    actions,
    ui,
    controls,
    snapshot,
    models: (agent) => ({
      agent,
      supported: true,
      models: [{ id: 'test-model', label: 'Synthetic', efforts: ['low', 'high'] }],
      fetchedAt: 1
    })
  }
}

async function run(browser) {
  const f = fixture()
  Object.assign(f.inventory.worktrees.find(w => w.worktreeId === branch), {
    repo: 'App', branch: 'refs/heads/topic', displayName: 'Feature'
  })
  const { page, invoke, button, row, open, close, emit, store } = await mountPanel(browser, f)
  const { ui, actions, controls } = f
  const directory = page.locator('.directory'),
    feed = page.locator('.session-list'),
    fav = page.locator('.fav-tree')
  const projects = page.getByRole('tree', { name: '项目', exact: true })
  const source = (name) => selectConversationTab(page, name)
  const homeTab = page.getByRole('tab', { name: '主面板' })
  const favTab = page.getByRole('tab', { name: '收藏' })
  const line = (name, scope = feed) => row(name, scope).locator('.session-item')
  const treeRow = (key, scope = projects) => scope.locator('.row[data-key="ws:' + key + '"]')
  const menu = (label) => page.getByRole('menuitem', { name: label, exact: true })
  const footer = page.locator('.footer')
  let tests = 0
  function verify(label, ...expected) {
    assert.deepEqual(actions.splice(0), expected, label)
    tests++
  }
  async function ok() {
    assert.equal(await footer.isVisible(), false, await footer.innerText())
  }
  async function error(pattern) {
    await footer.waitFor({ state: 'visible' })
    assert.match(await footer.innerText(), pattern)
    await button('关闭提示').click()
  }
  await line('Private').waitFor()
  const detail = (name, scope) => line(name, scope).locator('.session-detail').textContent()
  assert.equal(await detail('Linked chat'), 'App · topic')
  assert.equal(await detail('Private'), 'Local')
  await button('查看 Team 的对话', directory).click()
  assert.equal(await row('Twin').count(), 1)
  assert.equal(await line('Main chat').count(), 0)
  assert.equal(await line('Linked chat').count(), 1)
  assert.equal(await detail('Linked chat'), 'App · topic')
  verify('folder filters only')
  await button('取消对话筛选').click()
  await open(button('Local', directory))
  assert.equal(ui.workspace, home)
  verify('Bot Home', ['open', home])
  await button('查看 Local 的对话', directory).click()
  assert.equal(await line('Twin').count(), 1)
  verify('Bot count filters only')
  await open(line('Twin'))
  assert.equal(ui.chat, 'b')
  verify('local same-title chat', ['private', 'bot', 'b', true])
  await ok()
  await open(line('Linked chat'))
  assert.equal(ui.workspace, linked)
  assert.equal(ui.chat, 'second')
  verify('linked Bot project', ['open', linked], ['tab', branch, 'tab-second', null, 'host'])
  await ok()
  await button('收藏 Linked chat', feed).click()
  await open(line('Restore'))
  assert.equal(ui.chat, 'successor')
  verify('closed private chat', ['private', 'bot', 'old', true])
  await ok()
  await button('取消对话筛选').click()
  await source('机器人')
  assert.equal(await line('Linked chat').count(), 0)
  assert.equal(await line('Twin').count(), 2)
  await open(row('Twin').filter({ hasText: 'Remote' }).locator('.session-item'))
  assert.equal(ui.remote, 'b')
  assert.equal(ui.chat, 'successor')
  verify('paired selector', ['remote', 'bot', 'chats', 'open', 'b', '--bot', 'bot', '--focus', '--environment', 'lab'])
  await favTab.click()
  assert.equal(await detail('Linked chat', fav), 'App · topic')
  await invoke('sessions.open', () => line('Linked chat', fav).press('Enter'))
  assert.equal(ui.workspace, linked)
  assert.equal(ui.chat, 'second')
  verify('keyboard favorite', ['open', linked], ['tab', branch, 'tab-second', null, 'host'])
  await homeTab.click()
  await source('项目')
  assert.equal(await detail('Linked chat'), 'App · topic')
  await open(line('Main chat'))
  assert.equal(ui.chat, 'm')
  verify('project workspace', ['open', primary], ['tab', repo, 'tab-m', null, 'host'])
  await open(line('Without tab'))
  assert.equal(ui.chat, 'hidden')
  verify('tabless chat', ['restore', 'hidden'], ['open', docs], ['tab', other, 'tab-hidden', null, 'host'])
  await source('群聊')
  await open(line('Design'))
  assert.equal(ui.workspace, room)
  assert.equal(ui.tab, 'room-room-id')
  verify('group', ['room', 'openRoomTab', room, 'room-id'], ['open', room])
  await open(line('Topic'))
  assert.equal(ui.tab, 'room-topic-id')
  verify('topic', ['room', 'openRoomTab', room, 'topic-id'], ['open', room])
  await button('展开 Topic', feed).click()
  await open(line('Local'))
  verify('member opens containing topic', ['room', 'openRoomTab', room, 'topic-id'], ['open', room])
  controls.wrongRoom = true
  await open(line('Design'))
  await error(/群聊/)
  verify('refused room does not navigate', ['room', 'openRoomTab', room, 'room-id'])
  controls.wrongRoom = false
  await source('全部')
  const feature = treeRow(linked)
  await feature.locator('.inline-toggle').click()
  const tabs = projects.locator('.session-branch')
  await button('展开 Linked chat', tabs).click()
  assert.ok(await line('Read-only child', tabs).isDisabled())
  await tabs.locator('.session-item').filter({ hasText: '分屏终端' }).click()
  verify('expand controls never navigate')
  await open(line('Pane left', tabs))
  assert.equal(ui.leaf, 'left')
  verify('live split handle', ['focus', 'left-handle'])
  await open(line('Pane right', tabs))
  assert.equal(ui.leaf, 'right')
  verify('disconnected split leaf', ['tab', branch, 'split::right', 'right', 'host'])
  await open(line('notes.md', tabs))
  assert.equal(ui.tab, 'file')
  verify('file', ['tab', branch, 'file', null, 'host'])
  await open(line('Web preview', tabs))
  assert.equal(ui.tab, 'browser')
  verify('browser', ['tab', branch, 'browser', null, 'host'])
  console.log('Panel destinations passed:', tests)
  await close()
}

async function refusalTests(browser) {
  const f = fixture()
  const { page, open, row, invoke, emit, button, close, calls } = await mountPanel(browser, f)
  const { controls, ui, actions } = f
  const projects = page.getByRole('tree', { name: '项目', exact: true })
  const treeRow = (key) => projects.locator('.row[data-key="ws:' + key + '"]')
  const feedback = page.locator('.footer-text')
  const failures = []
  async function needsFeedback(label, expected) {
    if (!(await feedback.isVisible()) || !(await feedback.textContent()).includes(expected)) failures.push(label)
  }
  await emit('workspace.changed', { context: { workspaceId: docs } })
  assert.ok(await treeRow(docs).evaluate((el) => el.classList.contains('current')))
  controls.refuse = 'open'
  await invoke('workspace.open', () => treeRow(linked).locator('.label').click())
  await needsFeedback('workspace error not shown', 'Host refused open')
  if (!(await treeRow(docs).evaluate((el) => el.classList.contains('current'))))
    failures.push('rejected workspace marked current')
  assert.equal(ui.workspace, docs)
  assert.deepEqual(actions.splice(0), [['open', linked]])
  controls.refuse = 'open-result'
  await invoke('workspace.open', () => treeRow(linked).locator('.label').click())
  await needsFeedback('negative workspace reply treated as success', 'Orca 未确认打开工作区')
  assert.ok(await treeRow(docs).evaluate(el => el.classList.contains('current')))
  assert.equal(ui.workspace, docs)
  assert.deepEqual(actions.splice(0), [['open', linked]])
  controls.refuse = 'focus-result'
  await treeRow(linked).click({ button: 'right' })
  await page.getByRole('menuitem', { name: '新建标签页' }).click()
  await invoke('terminal.launch', () => button('终端').click())
  assert.deepEqual(actions.splice(0), [
    ['create', linked],
    ['focus', 'new-terminal']
  ])
  await needsFeedback('terminal created but focus refused', '终端已创建')
  controls.refuse = null
  controls.stale = true
  await open(row('Without tab').locator('.session-item'))
  await needsFeedback('wrong session id returned by reveal', '会话或工作区与目标不符')
  assert.deepEqual(actions.splice(0), [['restore', 'hidden']])
  await treeRow(linked).locator('.inline-toggle').click()
  const tabs = projects.locator('.session-branch')
  await open(row('notes.md', tabs).locator('.session-item'))
  assert.equal(f.snapshot(branch).activeTabId, 'tab-first')
  await needsFeedback('unchanged file selection', '原标签或分屏')
  assert.deepEqual(actions.splice(0), [['tab', branch, 'file', null, 'host']])
  await open(row('Private').locator('.session-item'))
  assert.equal(ui.workspace, docs)
  await needsFeedback('Bot focused true while its workspace is not active', '尚未确认目标工作区')
  assert.deepEqual(actions.splice(0), [['private', 'bot', 'a', true]])
  controls.stale = false
  let resumeRoom
  const startedCount = calls.filter(([name]) => name === 'sessions.open').length
  controls.roomWait = new Promise((ok) => {
    resumeRoom = ok
  })
  await row('Design').locator('.session-item').click()
  assert.equal(calls.filter(([name]) => name === 'sessions.open').length, startedCount + 1)
  const started = actions.splice(0)
  assert.deepEqual(started, [['room', 'openRoomTab', room, 'room-id']])
  await invoke('workspace.open', () =>
    treeRow(primary + ':primary')
      .locator('.label')
      .click()
  )
  const oldCount = await page.evaluate(() => done['sessions.open'])
  resumeRoom()
  await page.waitForFunction((n) => done['sessions.open'] === n + 1, oldCount)
  if (ui.workspace !== primary) failures.push('late room response stole the newer project selection')
  assert.deepEqual(actions.splice(0), [['open', primary]])
  const current = f.snapshot(branch).tabs.find((t) => t.sessionId === 'second')
  current.sessionId = 'reused'
  await open(row('Linked chat').locator('.session-item'))
  await needsFeedback('reused tab', '原对话标签已关闭或变更')
  assert.deepEqual(actions, [])
  await close()
  assert.deepEqual(failures, [])
  console.log('Refusals and stale destinations passed')
}

async function platformFallbacks(browser) {
  for (const platform of ['win32', 'linux']) {
    const f = fixture()
    f.platform = platform
    const folder = platform === 'win32' ? 'D:\\项目 Files\\Demo' : '/work/Demo'
    const rawId = 'docs::' + folder + '::workspace:extra'
    f.catalogCli = platform === 'win32'
    let failOnce = f.catalogCli
    const catalogs = []
    f.inventory.projects[1].path = folder
    Object.assign(f.inventory.workspaces[2], { id: rawId, path: folder })
    f.inventory.snapshots.push(frame('global-floating-terminal', [chat('target', 'Destination')]))
    f.inventory.agents.push({
      kind: 'chat', worktreeId: 'global-floating-terminal', orcaSessionId: 'no-tab', title: 'Floating without tab'
    })
    const cached = { light: { background: '#123456', accent: '#ffffff' }, dark: null }
    f.settings = { 'nativeThreads:v1': platform === 'win32', 'sidebar:v1': cached }
    let reads = 0
    f.sidebar = () => { reads++; return cached }
    const cli = f.cli
    f.cli = args => {
      if (args[0] === 'agent' && ['installed', 'models'].includes(args[1])) {
        catalogs.push(args)
        if (args[1] === 'installed' && failOnce) {
          failOnce = false
          throw new Error('Workspace temporarily unavailable')
        }
        if (args[1] === 'installed') return { agents: [{ id: 'pi', name: 'Pi' }] }
        const model = args.at(-1) === linked ? 'WSL' : 'Synthetic'
        return { models: [{ id: 'test-model', label: model, efforts: [{ value: 'low' }] }] }
      }
      if (args[0] === 'computer') f.actions.push(args)
      return cli(args)
    }
    const { page, invoke, emit, calls, responses, row, open, button, store, close } = await mountPanel(browser, f, 340)
    await emit('theme', {})
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--panel-bg')), '')
    assert.equal(calls.some(([name]) => name === 'theme.get'), false)
    assert.deepEqual(store['sidebar:v1'], cached)
    const tree = page.getByRole('tree', { name: '项目', exact: true })
    const main = tree.locator('.row[data-key="ws:' + primary + '"]')
    const menu = name => page.getByRole('menuitem', { name, exact: true })
    for (const show of [() => main.click({ button: 'right' }), () => button('新建…').click()]) {
      await show()
      await menu('新建标签页').waitFor()
      assert.equal(await menu('新建工作区').count(), 0)
      await page.keyboard.press('Escape')
    }
    await button('对话设置').click()
    assert.equal(await page.getByRole('switch', { name: '浮动对话定位' }).count(), 0)
    await page.keyboard.press('Escape')
    await open(row('Destination').locator('.session-item'))
    assert.match(await page.locator('.footer-text').innerText(), /Orca 原生 Threads/)
    assert.equal(responses.get('sessions.open').askThreads, undefined)
    await open(row('Floating without tab').locator('.session-item'))
    assert.match(responses.get('sessions.open').notice, /Orca 原生 Threads/)
    assert.equal(store['nativeThreads:v1'], f.settings['nativeThreads:v1'])
    // Direct requests must still fail closed, even with stale consent and forged capabilities.
    await assert.rejects(() => page.evaluate(workspaceId =>
      request('worktree.new', { workspaceId, workspaceDialog: true }), primary), /请从 Orca 新建工作区/)
    assert.deepEqual(await page.evaluate(() => request('theme.get')), { light: null, dark: null })
    assert.equal(reads, 0)
    assert.deepEqual(f.actions, [], platform + ' changed the project or used Accessibility')
    assert.equal(f.ui.workspace, docs)
    const newTab = async () => {
      await tree.getByText('Guides', { exact: true }).first().click({ button: 'right' })
      await menu('新建标签页').click()
    }
    await newTab()
    if (platform === 'win32') {
      await page.getByText('无法获取此工作区的 Agent。请重新打开菜单重试。', { exact: true }).waitFor()
      assert.equal(await page.locator('.launch-row').count(), 0)
    }
    await invoke('terminal.launch', () => button('终端').click())
    await newTab()
    await button('设置 Pi').click()
    await page.getByRole('option', { name: 'Synthetic', exact: true }).click()
    assert.match(await button('启动终端').innerText(), /Ctrl/)
    await invoke('agent.launch', () => page.getByRole('textbox', { name: '提示词' }).press('Control+Enter'))
    assert.deepEqual(f.actions.splice(0), [
      ['create', rawId], ['focus', 'new-terminal'],
      ['launch', { agent: 'pi', workspaceId: rawId, model: 'test-model', effort: 'low', surface: 'terminal', prompt: '' }]
    ])
    if (platform === 'win32') {
      await tree.locator('.row[data-key="ws:' + linked + '"]').click({ button: 'right' })
      await menu('新建标签页').click()
      await button('设置 Pi').click()
      await page.getByRole('option', { name: 'WSL', exact: true }).waitFor()
      assert.equal(await page.getByRole('option', { name: 'Synthetic', exact: true }).count(), 0)
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      await assert.rejects(() => page.evaluate(() => request('models.get', { agent: 'pi', workspaceId: 'unknown' })))
      assert.deepEqual(catalogs, [
        ['agent', 'installed', '--worktree', 'id:' + rawId],
        ['agent', 'installed', '--worktree', 'id:' + rawId],
        ['agent', 'models', '--agent', 'pi', '--worktree', 'id:' + rawId],
        ['agent', 'installed', '--worktree', linked],
        ['agent', 'models', '--agent', 'pi', '--worktree', linked]
      ])
      assert.equal(store['models-v3:pi'], undefined)
    }
    await open(row('Linked chat').locator('.session-item'))
    assert.equal(f.ui.workspace, linked)
    assert.equal(f.ui.tab, 'tab-second')
    assert.equal(calls.filter(([name]) => name === 'platform.get').length, 1)
    await close()
  }
  console.log('Windows and Linux simulated workers skip macOS theme and shortcut actions')
}

async function controlsTest(browser) {
  const f = fixture()
  const { page, invoke, button, close, emit, store } = await mountPanel(browser, f, 340)
  const tree = page.getByRole('tree', { name: '项目', exact: true })
  const project = (id) => tree.locator('.row[data-key="ws:' + id + '"]')
  const main = project(primary),
    feature = project(linked),
    guides = project(docs)
  const menu = (name) => page.getByRole('menuitem', { name, exact: true })
  const radio = (name) => page.getByRole('radio', { name, exact: true })
  const context = async (el, name) => {
    await el.click({ button: 'right' })
    await menu(name).click()
  }
  const edit = async (name) => {
    await page.locator('.edit-input').fill(name)
    await page.keyboard.press('Enter')
  }
  const check = (...expected) => assert.deepEqual(f.actions.splice(0), expected)
  const event = (id) => emit('workspace.changed', { context: { workspaceId: id } })
  await feature.waitFor()
  await main.locator('.label').click()
  assert.equal(await feature.count(), 0)
  await main.locator('.label').click()
  await feature.waitFor()
  check()
  await event(linked)
  assert.equal(await tree.locator('.current').getAttribute('data-key'), 'ws:' + linked)
  await tree.press('Enter')
  await page.waitForFunction(() => done['workspace.open'] === 1)
  check(['open', linked])
  await page.locator('.search').fill('Guides')
  await page.locator('.search').press('ArrowDown')
  await page.keyboard.press('End')
  assert.equal(await tree.locator('.selected').getAttribute('data-key'), 'ws:' + docs)
  await invoke('workspace.open', () => page.keyboard.press('Enter'))
  check(['open', docs])
  assert.equal(await tree.locator('.current').getAttribute('data-key'), 'ws:' + docs)
  await event(docs)
  await button('清空主面板搜索').click()
  assert.equal(await tree.locator('.current').getAttribute('data-key'), 'ws:' + docs)
  await context(main, '新建工作区')
  await page.waitForFunction(() => done['worktree.new'] === 1)
  check(['open', primary], ['dialog'])
  await button('新建…').click()
  await invoke('worktree.new', () => menu('新建工作区').click())
  check(['dialog'])
  await button('新建…').click()
  await menu('新建标签页').click()
  await page.getByRole('menuitem', { name: '项目 · Guides' }).click()
  await page.getByRole('textbox', { name: '搜索项目' }).fill('App')
  await page.getByRole('option', { name: 'App', exact: true }).click()
  await invoke('workspace.open', () => button('打开工作区').click())
  check(['open', primary])
  await context(feature, '新建标签页')
  await invoke('terminal.launch', () => button('终端').click())
  check(['create', linked], ['focus', 'new-terminal'])
  assert.equal(f.ui.tab, 'new-terminal')
  await context(feature, '新建标签页')
  await button('设置 Pi').click()
  await page.getByRole('option', { name: 'Synthetic', exact: true }).click()
  await radio('高').click()
  assert.match(await button('启动终端').innerText(), /⌘/)
  await page.getByRole('textbox', { name: '提示词' }).fill('fixture input')
  await invoke('agent.launch', () => button('启动对话').click())
  check([
    'launch',
    { agent: 'pi', workspaceId: linked, model: 'test-model', effort: 'high', surface: 'chat', prompt: 'fixture input' }
  ])
  assert.deepEqual(store['last:pi'], { model: 'test-model', effort: 'high' })
  assert.ok(!JSON.stringify(store).includes('fixture input'))
  await context(guides, '新建标签页')
  await button('设置 Pi').click()
  assert.equal(await radio('高').getAttribute('aria-checked'), 'true')
  await invoke('agent.launch', () => button('启动终端').click())
  check([
    'launch',
    { agent: 'pi', workspaceId: docs, model: 'test-model', effort: 'high', surface: 'terminal', prompt: '' }
  ])

  await invoke('workspace.rename', () => context(feature, '编辑详情…').then(() => edit('Updated')))
  await feature.getByText('Updated', { exact: true }).waitFor()
  check(['rename', linked, 'Updated'])
  await invoke('workspace.setUnread', () => context(feature, '标为未读'))
  await tree.locator('.row.unread[data-key="ws:' + linked + '"]').waitFor()
  await invoke('workspace.setUnread', () => context(feature, '标为已读'))
  await tree.locator('.row.unread[data-key="ws:' + linked + '"]').waitFor({ state: 'detached' })
  check(['unread', linked, true], ['unread', linked, false])
  await context(guides, '隐藏')
  assert.equal(await guides.count(), 0)
  await page.locator('.hidden-header').click()
  await context(page.locator('.hidden-tree .row').filter({ hasText: 'Guides' }), '取消隐藏')
  await guides.waitFor()
  assert.deepEqual(store['hidden:v1'], [])
  await button('显示设置').click()
  await radio('宽松行高').click()
  await radio('不分组').click()
  await page.keyboard.press('Escape')
  assert.equal(store['display:v1'].density, 'spacious')
  assert.equal(store['display:v1'].group, 'none')
  await context(guides, '从项目新建分组')
  await edit('Workbench')
  const group = tree.locator('[data-user-group="true"]')
  await group.getByText('Workbench', { exact: true }).waitFor()
  await context(group, '编辑…')
  await edit('Lab')
  await group.getByText('Lab', { exact: true }).waitFor()
  await context(main, '移至分组')
  await menu('Lab').click()
  assert.equal(store['groups:v1'][0].projects.length, 2)
  await context(group, '解散分组并保留项目')
  assert.deepEqual(store['groups:v1'], [])
  await button('排序').click()
  const byName = page.getByRole('menuitemradio', { name: '名称' })
  await byName.click()
  const order = await tree.locator('.row[aria-level="1"] .label').allTextContents()
  await byName.click()
  assert.deepEqual(await tree.locator('.row[aria-level="1"] .label').allTextContents(), order.reverse())
  await page.keyboard.press('Escape')
  check()
  await feature.click({ button: 'right' })
  assert.equal(await menu('新建工作区').count(), 0)
  await menu('删除').click()
  assert.equal(await page.evaluate(() => document.activeElement.textContent), '取消')
  await page.keyboard.press('Enter')
  check()
  await context(feature, '删除')
  f.controls.dirty = true
  await invoke('workspace.delete', () => button('删除').click())
  await button('强制删除').waitFor()
  check(['delete', linked, false])
  await button('取消').click()
  await feature.waitFor()
  check()
  await context(feature, '删除')
  await invoke('workspace.delete', () => button('删除').click())
  await invoke('workspace.delete', () => button('强制删除').click())
  await feature.waitFor({ state: 'detached' })
  check(['delete', linked, false], ['delete', linked, true])
  await main.waitFor()
  assert.equal(await project(primary + ':primary').count(), 0)
  assert.equal(await page.locator('.footer.error').count(), 0)
  console.log('Project actions, launch settings, grouping and deletion guards passed')
  await close()
}

async function refreshRaces(browser) {
  const f = fixture()
  const oldTree = Promise.withResolvers()
  const oldTheme = Promise.withResolvers()
  const oldTitle = Promise.withResolvers()
  const looks = background => ({ light: { background, accent: '#ffffff' }, dark: null })
  let trees = 0, themes = 0
  f.projectList = () => ++trees === 2 ? oldTree.promise : { projects: f.inventory.projects }
  f.sidebar = () => ++themes === 2 ? oldTheme.promise : looks('#223344')
  f.settings = { 'agents:v1': [{ id: 'retired', name: 'Retired' }], 'display:v1': { detail: 'title' } }
  f.installed = async () => []
  f.host = async name => {
    assert.equal(name, 'agents.list')
    return oldTitle.promise
  }
  const { page, calls, emit, store, close } = await mountPanel(browser, f)
  await page.clock.install()
  await page.waitForFunction(() => done['theme.get'] && done['agents.installed'])
  assert.deepEqual(store['agents:v1'], [])
  await emit('agent.status.changed', { workspaceListId: docs, title: 'Latest status' })
  await page.getByText('Latest status').waitFor()
  oldTitle.resolve({ agents: [{ title: 'Older title' }] })
  await page.waitForFunction(() => done['agents.text'])
  assert.equal(await page.getByText('Latest status').count(), 1)

  await page.clock.runFor(400)
  await page.waitForFunction(() => done['tree.load'] === 1)
  await emit('tree.changed', {})
  await page.clock.runFor(400)
  await page.waitForFunction(() => done['tree.load'] === 2)
  oldTree.reject(new Error('Outdated failure'))
  await page.waitForFunction(() => done['tree.load'] === 3)
  assert.equal(await page.locator('.footer.error').count(), 0)

  await emit('theme', {})
  await emit('theme', {})
  await page.waitForFunction(() => done['theme.get'] === 2)
  oldTheme.resolve(looks('#112233'))
  await page.waitForFunction(() => done['theme.get'] === 3)
  assert.equal(store['sidebar:v1'].light.background, '#223344')
  assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--panel-bg')), '#223344')

  const visible = hidden => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  await visible(true)
  const before = calls.length
  await emit('agent.status.changed', { workspaceListId: docs, title: 'Hidden' })
  await page.clock.runFor(30500)
  assert.deepEqual(calls.slice(before).filter(([name]) => ['agents.text', 'tree.load', 'sessions.load'].includes(name)), [])
  await visible(false)
  await page.clock.runFor(2700)
  await page.waitForFunction(() => done['tree.load'] === 4 && done['sessions.load'] === 2)
  await close()
}

async function refreshTests(browser) {
  const f = fixture()
  const { page, row, open, button, close, invoke, emit, store } = await mountPanel(browser, f, 260)
  const feed = page.locator('.session-list'),
    fav = page.locator('.fav-tree')
  const project = page.locator('.row[data-key="ws:' + linked + '"]')
  const linkedCount = project.locator('.session-count')
  const countBefore = await linkedCount.innerText()
  await button('收藏 Linked chat', feed).click()
  await page.getByRole('tab', { name: '收藏' }).click()
  const saved = store['favorites:v1'].slice()
  const tab = f.snapshot(branch).tabs.find((t) => t.sessionId === 'second')
  assert.equal(await row('Linked chat', fav).count(), 1)
  const refresh = () =>
    invoke('sessions.load', () =>
      emit('agent.status.changed', { workspaceId: linked, state: 'done', paneKey: 'fixture' })
    )
  tab.title = 'Changed title'
  tab.chatStatus = { state: 'done' }
  await refresh()
  await row('Changed title', fav).waitFor()
  assert.equal(await row('Linked chat', feed).count(), 0)
  assert.deepEqual(store['favorites:v1'], saved)
  await open(row('Changed title', fav).locator('.session-item'))
  assert.equal(f.ui.chat, 'second')
  await page.getByRole('tab', { name: '主面板' }).click()
  assert.notEqual(await linkedCount.innerText(), countBefore)
  await page.getByRole('tab', { name: '收藏' }).click()
  f.snapshot(branch).tabs = f.snapshot(branch).tabs.filter((t) => t !== tab)
  await refresh()
  const unavailable = button('暂不可用的收藏', fav)
  await unavailable.waitFor()
  assert.ok(await unavailable.isDisabled())
  assert.deepEqual(store['favorites:v1'], saved)
  assert.equal(await row('Changed title', feed).count(), 0)
  f.snapshot(branch).tabs.push({ ...tab, id: 'replacement-slot' })
  await refresh()
  await row('Changed title', fav).waitFor()
  assert.deepEqual(store['favorites:v1'], saved)
  await open(row('Changed title', fav).locator('.session-item'))
  assert.equal(f.ui.tab, 'replacement-slot')
  assert.deepEqual(f.actions, [
    ['open', linked],
    ['tab', branch, 'tab-second', null, 'host'],
    ['tab', branch, 'replacement-slot', null, 'host']
  ])
  await close()
  console.log('Status refresh and saved session across rename, removal and re-open passed')
}

function favoriteFixture(projectCount) {
  const f = fixture()
  f.settings = { 'favoritesInMain:v1': true, 'favorites:v1': ['ws:' + linked] }
  for (let i = 0; f.inventory.projects.length < projectCount; i++) {
    const id = 'a' + i, path = '/test/' + id, name = 'A' + i
    f.inventory.projects.push({ id, path, name })
    f.inventory.workspaces.push({ id: 'identity:' + id, projectId: id, path, name, branch: 'main' })
  }
  return f
}

// Release and explicit local runs only. Measure synchronous panel work in the page,
// excluding the host round trip and Playwright's wait for the worker.
async function favoriteScaleTest(browser) {
  for (const size of [20, 200, 1000]) {
    const f = favoriteFixture(size)
    f.settings['favorites:v1'].push('ws:' + docs)
    const { page, invoke, close } = await mountPanel(browser, f, 340)
    const rows = page.locator('.scroll .row[data-workspace-id]')
    assert.ok(await rows.count() >= size, 'fixture did not render the requested project count')
    const original = await rows.first().elementHandle()
    const timings = []
    const warmups = 3
    for (let i = 0; i < warmups + 20; i++) {
      const id = i % 2 === 0 ? linked : docs
      const favorite = page.locator('.fav-tree .row[data-key="fav:ws:' + id + '"]')
      let clickMs
      await invoke('workspace.open', async () => {
        clickMs = await favorite.evaluate(el => {
          const start = performance.now()
          el.click()
          return performance.now() - start
        })
      })
      assert.deepEqual(f.actions.splice(0), [['open', id]])
      const result = await page.evaluate(workspaceId => {
        const pane = document.querySelector('.upper-pane')
        const start = performance.now()
        events['workspace.changed']({ context: { workspaceId } })
        const top = pane.scrollTop
        return { top, ms: performance.now() - start }
      }, id)
      assert.equal(result.top, 0, 'scale run scrolled away from favorites')
      assert.equal(await favorite.getAttribute('aria-selected'), 'true')
      assert.ok(await original.evaluate(el => el.isConnected), 'scale run rebuilt unrelated rows')
      if (i >= warmups) timings.push(clickMs + result.ms)
    }
    await close()
    if (process.env.ORCA_SCALE_RESULTS) {
      const record = { projects: size, browser: browser.version(), node: process.version, warmups, samplesMs: timings }
      require('node:fs').appendFileSync(process.env.ORCA_SCALE_RESULTS, JSON.stringify(record) + '\n')
    }
    timings.sort((a, b) => a - b)
    const middle = timings.length / 2
    const median = (timings[middle - 1] + timings[middle]) / 2
    const p95 = timings[Math.ceil(timings.length * 0.95) - 1]
    console.log('Favorite navigation', {
      projects: size, samples: timings.length, medianMs: median.toFixed(2), p95Ms: p95.toFixed(2)
    })
  }
}

async function favoriteNavigationTest(browser) {
  // Keep the project copy below the fold in the shared scroll container.
  const f = favoriteFixture(26)
  const { page, button, row, invoke, emit, close } = await mountPanel(browser, f, 340)
  const favorites = page.locator('.fav-tree')
  const projects = page.getByRole('tree', { name: '项目', exact: true })
  const shortcut = favorites.locator('.row[data-key="fav:ws:' + linked + '"]')
  const scroll = () => page.locator('.upper-pane').evaluate(el => el.scrollTop)
  const changed = id => emit('workspace.changed', { context: { workspaceId: id } })
  await page.addStyleTag({ content: ':root { --panel-active: rgb(40, 60, 80); }' })
  const highlighted = async id => {
    assert.equal(await projects.locator('.current').getAttribute('data-workspace-id'), id)
    assert.equal(await shortcut.evaluate(el => getComputedStyle(el).backgroundColor === 'rgb(40, 60, 80)'), id === linked)
  }
  await button('收藏 Main chat', page.locator('.session-list')).click()
  const chat = row('Main chat', favorites).locator('.session-item')
  const original = await shortcut.elementHandle()
  const untouched = await projects.locator('.row').first().elementHandle()
  const originalChat = await chat.elementHandle()
  // Starting at zero would hide accidental resets to the top.
  await page.locator('.upper-pane').evaluate(el => { el.scrollTop = 12 })
  const offset = await scroll()
  assert.ok(offset > 0)
  await invoke('workspace.open', async () => {
    const immediate = await shortcut.evaluate(el => {
      el.querySelector('.label').click()
      return getComputedStyle(el).backgroundColor
    })
    assert.equal(immediate, 'rgb(40, 60, 80)', 'highlight must follow the click before the host responds')
  })
  await highlighted(linked)
  await changed(linked)
  assert.equal(await scroll(), offset, 'favorite workspace scrolled to Projects')
  assert.equal(await shortcut.getAttribute('aria-selected'), 'true')
  assert.equal(await shortcut.evaluate(el => el.classList.contains('current')), true)
  assert.ok(await original.evaluate(el => el.isConnected), 'selection rebuilt the favorites list')
  await invoke('sessions.open', () => chat.press('Enter'))
  await highlighted(primary)
  await changed(primary)
  assert.equal(f.ui.chat, 'm')
  assert.equal(await scroll(), offset, 'favorite conversation scrolled to Projects')
  assert.ok(await untouched.evaluate(el => el.isConnected), 'chat navigation rebuilt unrelated projects')
  assert.ok(await originalChat.evaluate(el => el.isConnected), 'chat navigation rebuilt favorites')
  assert.equal(await projects.locator('.selected').count(), 0)
  assert.ok(await chat.evaluate(el => document.activeElement === el))
  assert.deepEqual(f.actions, [['open', linked], ['open', primary], ['tab', repo, 'tab-m', null, 'host']])

  // Both opens can finish before the panel receives either workspace notification.
  await invoke('workspace.open', () => shortcut.press('Enter'))
  await highlighted(linked)
  await invoke('sessions.open', () => chat.click())
  await highlighted(primary)
  await changed(linked)
  await highlighted(primary)
  await changed(primary)
  await highlighted(primary)
  assert.equal(await scroll(), offset, 'delayed favorite notifications scrolled to Projects')
  assert.equal(await projects.locator('.selected').count(), 0)

  f.inventory.workspaces.find(w => w.id === linked).name = 'Renamed'
  await invoke('tree.load', () => emit('tree.changed', {}))
  await shortcut.getByText('Renamed', { exact: true }).waitFor()
  assert.equal(await scroll(), offset, 'refresh revealed the conversation’s project')
  assert.ok(await chat.evaluate(el => document.activeElement === el))

  // A → B → A may be reported as a single notification for the already active A.
  await invoke('workspace.open', () => shortcut.press('Enter'))
  await invoke('sessions.open', () => chat.click())
  await changed(primary)
  assert.equal(await scroll(), offset)
  await changed(linked)
  assert.ok((await scroll()) > offset, 'coalesced notifications swallowed a later external switch')
  await changed(primary)

  // A refused open must not intercept a later external switch to the same workspace.
  f.controls.refuse = 'open'
  await invoke('workspace.open', () => shortcut.locator('.label').click())
  await page.locator('.footer.error').waitFor()
  await highlighted(primary)
  await changed(linked)
  assert.equal(await projects.locator('.selected').getAttribute('data-key'), 'ws:' + linked)
  assert.ok((await scroll()) > offset, 'external workspace changes should still reveal the project')

  // A rejected second request to the same destination cannot erase the first bookmark.
  f.controls.refuse = null
  await changed(primary)
  await page.locator('.upper-pane').evaluate(el => { el.scrollTop = 12 })
  await invoke('workspace.open', () => shortcut.press('Enter'))
  f.controls.refuse = 'open'
  await invoke('workspace.open', () =>
    projects.locator('[data-workspace-id="' + linked + '"] .label').evaluate(el => el.click()))
  await highlighted(linked)
  await changed(linked)
  assert.equal(await scroll(), offset)

  // A successful response alone cannot leave a workspace highlighted indefinitely.
  f.controls.refuse = null
  await changed(primary)
  await page.clock.install()
  await invoke('workspace.open', () => shortcut.locator('.label').click())
  await highlighted(linked)
  await page.clock.fastForward(2100)
  await highlighted(primary)
  await close()
  console.log('Favorite workspace and chat navigation, delayed events, refresh and refusal passed')
}

async function repeatedWorkspaceOpen(browser) {
  const f = favoriteFixture(26)
  const first = Promise.withResolvers()
  const host = f.host
  let opens = 0
  f.host = async (name, args) => {
    if (name === 'workspace.open' && ++opens === 1) return first.promise
    return host(name, args)
  }
  const { page, emit, calls, close } = await mountPanel(browser, f)
  const changed = workspaceId => emit('workspace.changed', { context: { workspaceId } })
  const pick = scope => page.locator(scope + ' .row[data-workspace-id="' + linked + '"] .label').evaluate(el => el.click())
  const selected = () => page.locator('.row.selected').getAttribute('data-key')
  const highlighted = () => page.locator('.scroll .current').getAttribute('data-workspace-id')
  await changed(primary)
  await page.locator('.upper-pane').evaluate(el => { el.scrollTop = 12 })
  await pick('.scroll')
  await pick('.fav-tree')
  await changed(linked)
  assert.equal(await selected(), 'fav:ws:' + linked, 'the last click was a Favorite')
  assert.equal(await page.locator('.upper-pane').evaluate(el => el.scrollTop), 12)
  assert.equal(calls.filter(([name]) => name === 'workspace.open').length, 1)

  // Host events can arrive before the first request returns. Once confirmed,
  // a later visit to the same workspace must dispatch a fresh request.
  await changed(docs)
  await pick('.scroll')
  assert.equal(await highlighted(), linked)
  await page.waitForFunction(() => done['workspace.open'] === 1)
  first.resolve({ opened: true })
  await page.waitForFunction(() => done['workspace.open'] === 2)
  assert.equal(opens, 2)
  assert.equal(await highlighted(), linked)
  await changed(linked)
  assert.equal(await selected(), 'ws:' + linked)
  await close()
}

async function navigationRaces(browser) {
  await repeatedWorkspaceOpen(browser)
  const f = favoriteFixture(26)
  f.settings['favorites:v1'].push('ws:' + docs)
  const { page, invoke, emit, open, row, close } = await mountPanel(browser, f)
  await page.clock.install()
  const event = workspaceId => emit('workspace.changed', { context: { workspaceId } })
  const pick = id => invoke('workspace.open', () =>
    page.locator('.fav-tree [data-key="fav:ws:' + id + '"] .label').evaluate(el => el.click()))
  const active = () => page.locator('.scroll .current').getAttribute('data-workspace-id')
  const y = () => page.locator('.upper-pane').evaluate(el => el.scrollTop)
  await event(primary)
  await page.locator('.upper-pane').evaluate(el => { el.scrollTop = 12 })
  await pick(linked)
  await pick(docs)
  await pick(linked)
  await event(linked)
  await event(docs)
  assert.equal(await active(), linked)
  await event(linked)
  assert.equal(await page.locator('.fav-tree .selected').getAttribute('data-workspace-id'), linked)
  assert.equal(await y(), 12)

  await open(row('Private').locator('.session-item'))
  await pick(docs)
  await event(home)
  assert.equal(await active(), docs)
  await event(docs)
  assert.equal(await y(), 12)

  await pick(linked)
  await page.clock.fastForward(1800)
  await open(row('Main chat').locator('.session-item'))
  await page.clock.fastForward(400)
  await event(linked)
  assert.equal(await active(), primary)
  await event(primary)
  await close()

  // A stale row can still be visible while the worker has already swapped indexes.
  const delayed = fixture()
  const host = delayed.host
  const held = Promise.withResolvers()
  const started = Promise.withResolvers()
  delayed.host = async (name, args) => {
    if (name === 'workspace.open') {
      started.resolve()
      await held.promise
    }
    return host(name, args)
  }
  const p = await mountPanel(browser, delayed)
  await p.row('Linked chat').locator('.session-item').click()
  await started.promise
  delayed.snapshot(repo).tabs = []
  await p.page.evaluate(() => orca.plugin.request('sessions.load'))
  await p.open(p.row('Main chat').locator('.session-item'))
  await p.page.locator('.footer.error').waitFor()
  held.resolve()
  await p.page.waitForFunction(() => done['sessions.open'] === 2)
  assert.ok(!delayed.actions.some(([name]) => name === 'tab'))
  await p.close()
}

async function floatingRevocation(browser) {
  const f = fixture()
  f.settings = { 'nativeThreads:v1': true }
  f.inventory.snapshots.push(frame('global-floating-terminal', [chat('target', 'Destination')]))
  const started = Promise.withResolvers()
  const held = Promise.withResolvers()
  const fallback = f.cli
  const commands = []
  f.cli = async args => {
    if (args[0] !== 'computer') return fallback(args)
    commands.push(args[1])
    started.resolve()
    await held.promise
    return { app: { bundleId: 'com.stablyai.orca', pid: 123 }, windows: [{ id: 88, isMinimized: false, isOffscreen: false }] }
  }
  const p = await mountPanel(browser, f)
  await p.row('Destination').locator('.session-item').click()
  await started.promise
  await p.button('对话设置').click()
  await p.page.getByRole('switch', { name: '浮动对话定位' }).click()
  await p.page.waitForFunction(() => settings['nativeThreads:v1'] === false)
  assert.equal(p.store['nativeThreads:v1'], false)
  held.resolve()
  await p.page.waitForFunction(() => done['sessions.open'] === 1)
  assert.deepEqual(commands, ['list-windows'])
  assert.equal(p.responses.get('sessions.open').opened, false)
  await p.close()
  console.log('Revoking Floating during a window lookup stopped further reads and clicks')
}

async function floatingDoubleClick(browser) {
  const f = fixture()
  f.settings = { 'nativeThreads:v1': true }
  const floating = frame('global-floating-terminal', [chat('other', 'Other floating'), chat('target', 'Destination')])
  f.inventory.snapshots.push(floating)
  const started = Promise.withResolvers()
  const held = Promise.withResolvers()
  const fallback = f.cli
  let clicks = 0
  f.cli = async args => {
    if (args[0] !== 'computer') return fallback(args)
    const app = { bundleId: 'com.stablyai.orca', pid: 123 }
    const win = { id: 88, isMinimized: false, isOffscreen: false }
    if (args[1] === 'list-windows') {
      started.resolve()
      await held.promise
      return { app, windows: [win] }
    }
    if (args[1] === 'click') {
      clicks++
      floating.activeTabId = 'tab-target'
      for (const tab of floating.tabs) tab.isActive = tab.id === floating.activeTabId
      return { action: { delivery: 'background' } }
    }
    assert.equal(args[1], 'get-app-state')
    const card = args.includes('--element-index')
    const treeText = (card ? '' : '9 HTML desktop\n') +
      '\t1 container\n\t\t2 button Destination, Pi, Floating workspace, Open\n\t\t3 button Move to Done: Destination' +
      (clicks ? '\n10 button Minimize floating workspace' : '')
    return { snapshot: { app, window: win, treeText, rootElementIndex: card ? 1 : 9, truncation: { truncated: false } } }
  }
  const p = await mountPanel(browser, f)
  const target = p.row('Destination').locator('.session-item')
  await target.click()
  await started.promise
  await target.click()
  await p.page.waitForFunction(() => done['sessions.open'] === 1)
  held.resolve()
  await p.page.waitForFunction(() => done['sessions.open'] === 2)
  assert.equal(clicks, 1)
  assert.equal(p.responses.get('sessions.open').opened, true)
  await p.close()
}

async function favoriteGroupDrop(browser) {
  for (const scope of ['.scroll', '.fav-tree']) {
    const f = fixture()
    f.settings = {
      'display:v1': { group: 'none', sort: 'name' },
      'favoritesInMain:v1': true,
      'groups:v1': [{ id: 'demo', name: 'Demo', projects: ['ws:' + docs] }],
      'favorites:v1': ['group:demo']
    }
    const { page, store, close } = await mountPanel(browser, f, 520)
    const source = page.locator('.scroll .row[data-key="ws:' + primary + '"]')
    const targetKey = (scope === '.scroll' ? '' : 'fav:') + 'ws:' + docs
    const target = page.locator(scope + ' .row[data-key="' + targetKey + '"]')
    await source.dragTo(target, { targetPosition: { x: 30, y: (await target.boundingBox()).height * 0.65 } })
    await page.waitForFunction(() => done['preferences.backup'])
    assert.deepEqual(store['groups:v1'][0].projects, ['ws:' + docs, 'ws:' + primary], scope)
    assert.deepEqual(store['favorites:v1'], ['group:demo'])
    assert.equal(f.actions.length, 0)
    await close()
  }
}

async function viewOptionsTest(browser) {
  const f = fixture()
  f.inventory.snapshots.push(frame('global-floating-terminal', [chat('float', 'Scratch')]))
  const panel = await mountPanel(browser, f, 340)
  const { page, button, store, row, invoke, open } = panel
  const upper = page.locator('.upper-pane')
  const projects = page.getByRole('tree', { name: '项目', exact: true })
  const favoriteTree = page.locator('.fav-tree')
  const shortcut = (key) => favoriteTree.locator('.row[data-key="fav:ws:' + key + '"]')
  const scratch = row('Scratch', favoriteTree)
  const directory = favoriteTree.locator('.bookmark-toggle')
  const checkbox = (name) => page.getByRole('switch', { name, exact: true })
  const toggle = async (name) => {
    await button('显示设置').click()
    await checkbox(name).click()
    await page.keyboard.press('Escape')
  }
  const feeds = page.locator('.session-nav')
  const tabs = page.getByRole('tablist')
  const split = page.getByRole('separator')
  await row('Scratch').waitFor()
  await button('收藏 Scratch').click()
  await button('收藏 Linked chat').click()
  const feature = projects.locator('.row[data-key="ws:' + linked + '"]')
  await feature.hover()
  await feature.locator('.fav').click()
  await page.getByRole('tab', { name: '收藏' }).click()
  await button('新建收藏目录').click()
  await page.getByRole('textbox', { name: '目录名称' }).fill('Daily')
  await page.keyboard.press('Enter')
  await scratch.dragTo(directory)
  const saved = () => [store['favorites:v1'], store['favoriteFolders:v1']]
  const before = structuredClone(saved())
  assert.equal(before[1].find((n) => n.id === before[0][0]).parent, before[1].find((n) => n.name === 'Daily').id)
  await toggle('在主面板显示收藏')
  assert.equal(await tabs.count(), 0)
  assert.ok(await projects.isVisible())
  assert.ok(await favoriteTree.isVisible())
  assert.deepEqual(saved(), before)
  assert.equal(await split.getAttribute('aria-valuenow'), '60')
  await invoke('workspace.open', () => shortcut(linked).locator('.label').click())
  assert.equal(f.ui.workspace, linked)
  assert.deepEqual(f.actions.splice(0), [['open', linked]])
  await open(row('Linked chat', favoriteTree).locator('.session-item'))
  assert.equal(f.ui.chat, 'second')
  assert.deepEqual(f.actions.splice(0), [['tab', branch, 'tab-second', null, 'host']])
  await selectConversationTab(page, '浮动对话')
  await button('对话设置').click()
  await button('隐藏页签 浮动对话').click()
  await page.keyboard.press('Escape')
  assert.equal(await button('全部', feeds).getAttribute('aria-pressed'), 'true')
  assert.ok(await scratch.isVisible())
  assert.deepEqual(saved(), before)
  assert.equal(store['nativeThreads:v1'], undefined)
  assert.equal(await button('收藏').locator('.section-count').textContent(), '3')
  await button('收藏').click()
  assert.ok(await favoriteTree.isHidden())
  await page.locator('.search').fill('Linked chat')
  assert.ok(await row('Linked chat', favoriteTree).and(page.locator('.entry-favorite')).isVisible())
  assert.ok(await row('Linked chat', favoriteTree.locator('.session-branch')).isVisible())
  assert.equal(await button('收藏').isDisabled(), true)
  await page.locator('.search').press('ArrowDown')
  assert.ok(await page.evaluate(() => document.activeElement.closest('.fav-tree') !== null))
  await button('清空主面板搜索').click()
  assert.ok(await favoriteTree.isHidden())
  await button('收藏').click()
  await button('收起主面板全部分区').click()
  assert.ok(await favoriteTree.isHidden())
  assert.ok(await projects.isHidden())
  await button('展开主面板全部分区').click()
  assert.ok(await favoriteTree.isVisible())
  assert.ok(await projects.isVisible())
  await page.setViewportSize({ width: 340, height: 1050 })
  await projects.locator('.row[data-key="ws:' + docs + '"]').dragTo(directory)
  await shortcut(docs).waitFor()
  assert.deepEqual(f.actions, [])
  assert.equal(
    store['favoriteFolders:v1'].find((n) => n.id === 'ws:' + docs).parent,
    before[1].find((n) => n.name === 'Daily').id
  )
  await page.setViewportSize({ width: 260, height: 370 })
  assert.ok(await upper.evaluate((el) => el.scrollHeight > el.clientHeight))
  await upper.evaluate((el) => {
    el.scrollTop = 80
  })
  assert.equal(await page.locator('.session-list').evaluate((el) => el.scrollTop), 0)
  const after = structuredClone(saved())
  await panel.close()

  const fresh = await mountPanel(browser, { ...f, settings: store }, 260)
  const again = fresh.page
  assert.ok(await again.locator('.upper-pane.combined').isVisible())
  assert.ok(await again.locator('.fav-tree .bookmark-folder').isVisible())
  assert.ok(await fresh.row('Scratch', again.locator('.fav-tree')).isVisible())
  await fresh.button('对话设置').click()
  await fresh.button('显示页签 浮动对话').click()
  await again.keyboard.press('Escape')
  await fresh.button('显示设置').click()
  await again.getByRole('switch', { name: '在主面板显示收藏' }).click()
  await again.keyboard.press('Escape')
  assert.equal(await again.getByRole('tab', { name: '收藏' }).getAttribute('aria-selected'), 'true')
  assert.ok(await fresh.row('Scratch', again.locator('.fav-tree')).isVisible())
  assert.ok(await fresh.row('Scratch').isVisible())
  assert.deepEqual([fresh.store['favorites:v1'], fresh.store['favoriteFolders:v1']], after)
  assert.equal(fresh.store['nativeThreads:v1'], undefined)
  assert.deepEqual(f.actions, [])
  await fresh.close()
  console.log('Inline favorites and Floating tab visibility survived refresh, drag and reload')
}

// Exercise a real disk backup and a second, empty plugin store with synthetic settings.
// The harness injects the temporary directory instead of resolving a user profile.
async function configRecoveryTest(browser) {
  const fs = require('node:fs/promises')
  const path = require('node:path')
  const base = await fs.mkdtemp(path.join(await fs.realpath(require('node:os').tmpdir()), 'we-backup-check-'))
  try {
    const mod = { exports: {} }
    const { outputFiles } = require('esbuild').buildSync({
      entryPoints: [path.resolve(__dirname, '../src/config-backup.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      write: false
    })
    require('node:vm').runInNewContext(outputFiles[0].text, {
      module: mod,
      require,
      crypto: require('node:crypto').webcrypto,
      Buffer,
      TextDecoder,
      process: { getuid: process.getuid }
    })
    const f = fixture()
    const source = path.join(base, 'workspace-explorer', 'profile')
    const target = path.join(base, 'workspace-explorer-dev', 'profile')
    f.backup = (store) => mod.exports.createBackup(store, async () => source)
    const ids = Array.from({ length: 12 }, (_, i) => 'ws:example' + i)
    f.settings = {
      'favorites:v1': ids,
      'favoriteFolders:v1': [
        { id: 'favdir:test', parent: '', name: 'Pinned' },
        ...ids.map((id) => ({ id, parent: 'favdir:test' }))
      ],
      'remoteIcons:v1': true,
      'nativeThreads:v1': true
    }
    const original = await mountPanel(browser, f)
    await original.invoke('preferences.backup', () => original.page.getByRole('tab', { name: '收藏' }).click())
    assert.equal(await original.page.locator('.bookmark-block').count(), 13)
    await original.button('显示设置').click()
    await original.invoke('preferences.backup', () =>
      original.page.getByRole('switch', { name: '在主面板显示收藏' }).click()
    )
    await original.page.keyboard.press('Escape')
    await original.button('对话设置').click()
    await original.invoke('preferences.backup', () => original.button('插入换行').click())
    await original.invoke('preferences.backup', () => original.button('拖动排序 换行符').press('Alt+ArrowUp'))
    await original.page.keyboard.press('Escape')
    await original.invoke('preferences.backup', () => selectConversationTab(original.page, '未读'))
    await original.page.locator('.conversation-search').fill('temporary search')
    const latest = JSON.parse(await fs.readFile(path.join(source, 'config.json'), 'utf8'))
    const tabBackup = JSON.parse(await fs.readFile(path.join(source, 'tabs', 'config.json'), 'utf8'))
    assert.equal(latest.values['conversationTabs:v1'], undefined)
    assert.equal(tabBackup.values['conversationTabs:v1'].active, 'unread')
    assert.equal(tabBackup.values['conversationTabs:v1'].entries.at(-2).kind, 'break')
    assert.deepEqual(latest.values['favorites:v1'], ids)
    assert.equal(latest.values['favoritesInMain:v1'], true)
    assert.deepEqual(latest.values['favoriteFolders:v1'], f.settings['favoriteFolders:v1'])
    assert.equal(latest.values['nativeThreads:v1'], undefined)
    assert.equal(latest.values['remoteIcons:v1'], undefined)
    await original.close()
    f.settings = {}
    const fresh = await mountPanel(browser, f)
    await fresh.page.locator('.favorites-header').waitFor()
    assert.equal(await fresh.page.locator('.favorites-header .section-count').textContent(), '12')
    assert.equal(await fresh.page.locator('.bookmark-block.nested').count(), 12)
    assert.deepEqual(fresh.store['favorites:v1'], ids)
    assert.deepEqual(fresh.store['conversationTabs:v1'], tabBackup.values['conversationTabs:v1'])
    assert.equal(await fresh.page.locator('.conversation-search').inputValue(), '')
    assert.equal(await fresh.page.locator('.conversation-row:visible').count(), 2)
    assert.equal(fresh.store['nativeThreads:v1'], undefined)
    assert.equal(fresh.store['remoteIcons:v1'], undefined)
    assert.deepEqual(f.actions, [])
    await fresh.close()
    console.log('Local backup and empty-profile recovery passed (12 nested shortcuts)')
    f.backup = (store) => mod.exports.createBackup(store, async () => target)
    f.settings = { 'favorites:v1': ['ws:mine'] }
    const receiver = await mountPanel(browser, f, 260)
    const preview = async () => {
      await receiver.button('显示设置').click()
      await receiver.invoke('preferences.previewImport', () => receiver.button('从社区版导入设置').click())
      const dialog = receiver.page.getByRole('alertdialog')
      await dialog.waitFor()
      assert.match(await dialog.textContent(), /收藏将替换为 12 条/)
      assert.equal(await receiver.page.evaluate(() => document.activeElement.textContent), '取消')
    }
    await preview()
    await receiver.button('取消').click()
    assert.deepEqual(receiver.store['favorites:v1'], ['ws:mine'])
    await preview()
    await receiver.invoke('preferences.applyImport', () => receiver.button('确认导入').click())
    await receiver.page.locator('.favorites-header').waitFor()
    assert.equal(await receiver.page.locator('.bookmark-block.nested').count(), 12)
    assert.deepEqual(receiver.store['conversationTabs:v1'], tabBackup.values['conversationTabs:v1'])
    assert.equal(receiver.store['nativeThreads:v1'], undefined)
    assert.equal(receiver.store['remoteIcons:v1'], undefined)
    await receiver.close()
    f.locale = 'en-US'
    f.settings = {}
    const english = await mountPanel(browser, f, 340)
    await english.button('Display options').click()
    await english.invoke('preferences.previewImport', () => english.button('Import community settings').click())
    await english.page.getByText('Settings are up to date.', { exact: true }).waitFor()
    assert.equal(await english.page.getByRole('alertdialog').count(), 0)
    await english.close()
    console.log('Manual cross-edition import, cancel and visible settings refresh passed')
  } finally {
    await fs.rm(base, { recursive: true, force: true })
  }
}

// Use synthetic pixels and the actual worker transport, including a multi-part image.
async function avatarTests(browser) {
  const f = fixture()
  const maker = await browser.newPage({ offline: true })
  const png = await maker.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 512
    const g = c.getContext('2d')
    const pixels = g.createImageData(c.width, c.height)
    for (let i = 0; i < pixels.data.length; i += 65536) crypto.getRandomValues(pixels.data.subarray(i, i + 65536))
    g.putImageData(pixels, 0, 0)
    return c.toDataURL('image/png').split(',')[1]
  })
  await maker.close()
  assert.ok(png.length > 1024 * 1024)
  const bot = f.inventory.bots[0]
  bot.avatar = 'upload:sample'
  f.inventory.worktrees.push({ worktreeId: 'folder:orphan', displayName: 'Cabin' })
  f.inventory.snapshots.push(frame('folder:orphan', [chat('f', 'Folder chat')]))
  f.inventory.bots.push(
    { id: 'm', name: 'Mascot', avatar: 'mascot:A1', chats: [] },
    { id: 'e', name: 'Emoji', avatar: '🌊', chats: [] }
  )
  f.inventory.groups[0].members.push({ botId: 'm', sessionId: 'other-member' })
  f.looks = new Map([
    ['repo', { icon: { type: 'letters', text: 'AX' }, color: '#227788' }],
    ['docs', { icon: { type: 'emoji', emoji: '📚' } }]
  ])
  let reads = 0
  const rpc = f.rpc
  f.rpc = async (method, params) => {
    if (method !== 'bots.avatar.read') return rpc(method, params)
    reads++
    assert.deepEqual(params, { botId: 'bot' })
    return { png, avatar: 'upload:sample' }
  }
  const { page, row, button, store, emit, invoke, calls, close } = await mountPanel(browser, f, 260)
  const directory = page.locator('.directory')
  const fav = page.locator('.fav-tree')
  const local = row('Local', directory)
  const avatar = local.locator('.session-icon img')
  await avatar.waitFor()
  const src = await avatar.evaluate(async (img) => {
    await img.decode()
    return img.src
  })
  assert.equal(await avatar.evaluate((img) => img.naturalWidth), 48)
  assert.equal((await row('Private').locator('.bot-face img').getAttribute('src')) === src, true)
  assert.equal(await row('Remote', directory).locator('.bot-face').textContent(), 'R')
  assert.equal(await row('Remote', directory).locator('img').count(), 0)
  assert.equal(await row('Emoji', directory).locator('.bot-face').textContent(), '🌊')
  assert.ok(
    (await row('Mascot', directory).locator('.bot-face img').getAttribute('src')).startsWith('data:image/webp;')
  )
  for (const room of [row('Design', directory), row('Design'), row('Topic')]) {
    assert.equal(await room.locator('.group-face img').count(), 2)
    assert.ok((await room.locator('.group-face img').last().getAttribute('src')) === src)
  }
  await button('展开 Design').click()
  assert.ok((await row('Local').locator('.bot-face img').getAttribute('src')) === src)
  for (const name of ['Main chat', 'Linked chat']) {
    assert.equal(await row(name).locator('.project-letters').textContent(), 'AX')
    assert.equal(await row(name).locator('.session-brand [data-agent-icon=pi]').count(), 1)
  }
  assert.equal(await row('Manual chat').locator('.project-emoji').textContent(), '📚')
  assert.equal(await row('Folder chat').locator('.project-letters').textContent(), 'CA')
  await button('收藏 Private').click()
  await button('收藏 Design', directory).click()
  await button('收藏 Linked chat').click()
  await page.getByRole('tab', { name: '收藏' }).click()
  assert.ok((await row('Private', fav).locator('.bot-face img').getAttribute('src')) === src)
  assert.equal(await row('Design', fav).locator('.group-face img').count(), 2)
  assert.equal(await row('Linked chat', fav).locator('.project-letters').textContent(), 'AX')
  assert.equal(reads, 1)
  assert.ok(calls.filter(([method]) => method === 'sessions.avatar').length > 1)
  const saved = store['favorites:v1'].slice()
  bot.avatar = '🌱'
  await invoke('sessions.load', () =>
    emit('agent.status.changed', { workspaceId: linked, state: 'done', paneKey: 'fixture' })
  )
  await row('Private', fav).locator('.bot-face.emoji').waitFor()
  assert.equal(await row('Private', fav).locator('.bot-face').textContent(), '🌱')
  assert.equal(await row('Design', fav).locator('.group-face .emoji').textContent(), '🌱')
  assert.equal(await row('Private').locator('img').count(), 0)
  assert.deepEqual(store['favorites:v1'], saved)
  assert.ok(!JSON.stringify(store).includes('upload:sample') && !JSON.stringify(store).includes(src))
  assert.deepEqual(f.actions, [])
  await close()
  console.log('Bot pictures, revision changes, group faces, project marks and favorites passed')
}

async function foldingTest(browser) {
  const f = fixture()
  f.settings = { 'favoritesInMain:v1': true, 'favorites:v1': ['ws:' + primary] }
  f.inventory.bots[0].avatar = 'mascot:A1'
  f.inventory.bots.push({ id: 'studio', name: 'Studio', avatar: 'mascot:R3', chats: [] })
  f.inventory.groups[0].members.push({ botId: 'studio', sessionId: 'other-member' })
  const { page, row, store, button, open, close } = await mountPanel(browser, f, 340)
  const tree = page.getByRole('tree', { name: '项目', exact: true })
  const upper = page.locator('.upper-pane')
  const lower = page.locator('.session-list')
  const directory = page.locator('.directory')
  const fav = page.locator('.fav-tree')
  const branchRows = upper.locator('.session-branch')
  const all = button('收起工作树和子会话')
  const project = tree.locator('.row[data-key="ws:' + primary + '"]')
  const child = tree.locator('.row[data-key="ws:' + linked + '"]')
  const kinds = { bots: '机器人对话', groups: '群聊与话题', worktrees: '项目下的工作树', sessions: '工作树内的会话' }
  const show = async (choices) => {
    await button('显示设置').click()
    const header = button('主面板展开选项')
    assert.equal(await header.getAttribute('aria-expanded'), 'false')
    await header.press('Enter')
    assert.equal(await header.getAttribute('aria-expanded'), 'true')
    for (const [key, value] of Object.entries(choices)) {
      const toggle = page.getByRole('switch', { name: kinds[key], exact: true })
      if ((await toggle.getAttribute('aria-checked')) !== String(value)) await toggle.click()
      assert.equal(await toggle.getAttribute('aria-checked'), String(value))
    }
    await shot('settings')
    await header.click()
    assert.equal(await page.getByRole('switch', { name: kinds.bots }).count(), 0)
    await page.keyboard.press('Escape')
  }
  const below = { bots: false, groups: false, worktrees: false, sessions: false }
  const inline = { bots: true, groups: true, worktrees: true, sessions: true }
  const shot = async (name) => {
    if (!process.env.SHOTS) return
    await page.mouse.move(0, 0)
    await page.screenshot({ path: require('node:path').join(process.env.SHOTS, name + '.png') })
  }
  await page.addStyleTag({
    content:
      ':root{--orca-background:#1b1c1f;--orca-popover:#252629;--orca-popover-foreground:#e6e8ed;--panel-bg:#1b1c1f;--orca-foreground:#e6e8ed;--orca-border:#3a3b3f;--orca-muted-foreground:#acb0b8;--panel-accent:#303236;--orca-destructive:#fc9076;--orca-ring:#76a5fc;--orca-radius:7px}'
  })
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await button('查看 App 的工作树', tree).click()
  assert.equal(await row('Feature').count(), 1)
  await button('展开 Feature', lower).click()
  assert.ok(await row('Linked chat').isVisible())
  await child.locator('.inline-toggle').click()
  await button('展开 Local 的子项', directory).click()
  await button('展开 Design 的子项', directory).click()
  assert.ok(await row('Private', directory).isVisible())
  assert.ok(await row('Topic', directory).isVisible())
  assert.equal(await branchRows.count(), 3)
  await button('收起所有项目文件夹').click()
  assert.equal(await child.count(), 0)
  await button('展开所有项目文件夹').click()
  assert.equal(await branchRows.count(), 3)
  assert.ok(await row('Linked chat', tree).isVisible())
  await button('收起所有机器人文件夹').click()
  await button('展开 Linked chat', tree).click()
  const savedBeforeFold = [...store.collapsed]
  await all.click()
  assert.deepEqual(store.collapsed, savedBeforeFold)
  assert.equal(await branchRows.count(), 0)
  assert.equal(await child.count(), 0)
  assert.equal(await fav.locator('.row').count(), 1)
  assert.equal(await project.getAttribute('aria-expanded'), 'false')
  assert.equal(await button('展开所有机器人文件夹').count(), 1)
  assert.ok(await row('Linked chat').isVisible())
  await button('展开所有机器人文件夹').click()
  assert.equal(await branchRows.count(), 0)
  await shot('folded')
  const restore = button('恢复上次展开')
  await page.locator('.search').fill('Private')
  assert.ok(await restore.isDisabled())
  await page.locator('.search').fill('')
  await restore.press('Enter')
  assert.equal(await branchRows.count(), 3)
  assert.ok(await row('Read-only child', tree).isVisible())
  assert.ok(await row('Linked chat').isVisible())
  assert.ok(await row('Topic', directory).isVisible())
  assert.ok(await row('Private', directory).isVisible())
  assert.equal(await fav.locator('.row').count(), 3)
  assert.equal(await button('收起所有机器人文件夹').count(), 1)
  await button('收起 Linked chat', tree).click()
  await button('收起 Design 的子项', directory).click()
  // A second round restores just this subset, never expands a closed group or favorite.
  await fav.locator('.row[aria-level="1"] > .label').click()
  assert.equal(await fav.locator('.row').count(), 1)
  await all.press('Enter')
  await restore.click()
  assert.equal(await fav.locator('.row').count(), 1)
  assert.equal(await row('Topic', directory).count(), 0)
  assert.ok(await row('Private', directory).isVisible())
  assert.ok(await row('Linked chat', tree).isVisible())
  assert.equal(await row('Read-only child', tree).count(), 0)
  await button('取消对话筛选').click()
  await button('收起 Local 的子项', directory).click()
  await shot('inline')
  for (const width of [240, 260, 340, 520]) {
    await page.setViewportSize({ width, height: 810 })
    assert.equal(
      await upper
        .locator('.row,.session-line')
        .evaluateAll((rows) => rows.filter((r) => r.scrollWidth > r.clientWidth + 1).length),
      0
    )
  }
  await page.setViewportSize({ width: 340, height: 810 })
  await button('展开 Local 的子项', directory).click()
  const before = [...store.collapsed]
  await show({ bots: false, groups: true, worktrees: true, sessions: false })
  assert.ok(await child.isVisible())
  assert.equal(await child.locator('.inline-toggle').count(), 0)
  assert.equal(await row('Private', directory).count(), 0)
  assert.ok(await button('展开 Design 的子项', directory).isVisible())
  await show({ worktrees: false, sessions: true })
  assert.equal(await child.count(), 0)
  assert.ok(await button('展开 Guides 的子项', tree).isVisible())
  await show(below)
  assert.deepEqual(store['inlineChildren:v1'], below)
  assert.deepEqual(store.collapsed, before)
  assert.equal(await upper.locator('.inline-toggle,.session-branch').count(), 0)
  assert.equal(await child.count(), 0)
  assert.equal(await all.count(), 0)
  await button('对话').click()
  await project.locator('.label').click()
  assert.ok(await lower.isVisible())
  await row('Linked chat').waitFor()
  await shot('below')
  await row('Feature').click({ button: 'right' })
  assert.ok(await page.getByRole('menuitem', { name: /编辑详情/ }).isVisible())
  await page.keyboard.press('Escape')
  await page.locator('.conversation-search').fill('notes.md')
  assert.equal(await child.count(), 0)
  assert.equal(await branchRows.count(), 0)
  assert.ok(await row('notes.md').isVisible())
  await page.locator('.conversation-search').fill('')
  assert.ok(await row('Linked chat').isVisible())
  assert.deepEqual(f.actions, [])
  await open(row('Linked chat').locator('.session-item'))
  assert.equal(f.ui.workspace, linked)
  assert.equal(f.ui.chat, 'second')
  await button('查看 Guides 的会话与标签').click()
  assert.ok(await row('Manual chat').isVisible())
  assert.equal(await row('Feature').count(), 0)
  await button('查看 Local 的对话').click()
  assert.ok(await row('Private').isVisible())
  await show(inline)
  assert.ok(await child.isVisible())
  assert.ok(await row('Linked chat', tree).isVisible())
  assert.ok(await row('Private', directory).isVisible())
  assert.ok(await row('Private').isVisible())
  await page.locator('.search').fill('Private')
  assert.ok(await all.isDisabled())
  await page.locator('.search').fill('')
  await show(below)
  await close()
  f.settings = store
  const fresh = await mountPanel(browser, f, 240)
  assert.equal(await fresh.page.locator('.upper-pane .inline-toggle,.upper-pane .session-branch').count(), 0)
  await fresh.button('查看 App 的工作树', fresh.page.locator('.fav-tree')).click()
  await fresh.button('展开 Feature', fresh.page.locator('.session-list')).click()
  assert.ok(await fresh.row('Linked chat').isVisible())
  assert.equal(await fresh.page.locator('.session-list').evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true)
  await fresh.open(fresh.row('Feature').locator('.session-item'))
  assert.equal(f.ui.workspace, linked)
  await fresh.emit('workspace.changed', { context: { workspaceId: linked } })
  assert.equal(await fresh.page.locator('.upper-pane .row[data-key="ws:' + linked + '"]').count(), 0)
  assert.ok(
    await fresh.page
      .locator('.scroll .row[data-key="ws:' + primary + '"]')
      .evaluate((el) => el.classList.contains('current'))
  )
  assert.deepEqual(fresh.store['favorites:v1'], ['ws:' + primary])
  await fresh.button('显示设置').click()
  await fresh.button('主面板展开选项').click()
  assert.ok(await fresh.page.locator('.popover').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await fresh.page.getByRole('switch', { name: kinds.worktrees }).click()
  assert.deepEqual(fresh.store['inlineChildren:v1'], { ...below, worktrees: true })
  await fresh.close()
  console.log('Independent folder, worktree and conversation folding passed')
}

async function languageTest(browser) {
  const f = fixture()
  f.locale = 'zh-Hans'
  f.settings = {
    'favorites:v1': ['ws:' + linked],
    'favoriteFolders:v1': [
      { id: 'favdir:one', parent: '', name: '收藏' },
      { id: 'ws:' + linked, parent: 'favdir:one' }
    ]
  }
  f.inventory.bots[0].chats[0].title = '新对话'
  f.inventory.bots[0].avatar = 'mascot:A1'
  f.inventory.bots[0].chats[0].unread = true
  f.inventory.bots[0].chats[0].lastActiveAt = Date.now() - 120000
  const { page, store, calls, button, row, close, invoke } = await mountPanel(browser, f, 340)
  const title = page.locator('.session-list')
  const nav = page.locator('.session-nav')
  const radio = (name) => page.getByRole('radio', { name, exact: true })
  const snap = async (name) => {
    if (process.env.SHOTS) await page.screenshot({ path: require('node:path').join(process.env.SHOTS, name + '.png') })
  }
  const prefs = structuredClone([store['favorites:v1'], store['favoriteFolders:v1']])
  await page.addStyleTag({
    content:
      ':root{--orca-background:#fafafa;--orca-muted:#eee;--orca-popover:#fff;--orca-popover-foreground:#222;--panel-bg:#fafafa;--panel-accent:#eee;--orca-foreground:#222;--orca-muted-foreground:#62676d;--orca-border:#ddd;--orca-ring:#3180df;--orca-destructive:#b04632;--orca-radius:7px}'
  })
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
  await selectConversationTab(page, '机器人')
  await page.locator('.conversation-search').fill('新对话')
  assert.equal(await row('新对话').count(), 1)
  await button('显示设置').click()
  const prior = calls.filter(([k]) => k === 'sessions.load').length
  await invoke('preferences.backup', () => radio('English').click())
  assert.equal(store['language:v1'], 'en')
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  assert.equal(await button('Bots', nav).getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.conversation-search').inputValue(), '新对话')
  assert.equal(await radio('English').getAttribute('aria-checked'), 'true')
  assert.equal(await page.getByRole('radio', { name: '中文' }).getAttribute('aria-checked'), 'false')
  assert.equal(await page.getByRole('dialog', { name: 'Display options' }).count(), 1)
  assert.equal(calls.filter(([k]) => k === 'sessions.load').length, prior)
  assert.equal(await row('新对话').locator('.age').textContent(), '2m')
  await page.keyboard.press('Escape')
  await button('Clear chat search').click()
  await selectConversationTab(page, 'All')
  await page.locator('.conversation-search').fill('Unread')
  assert.equal(await row('新对话').count(), 1)
  assert.equal(await row('Manual chat').count(), 0)
  await button('Clear chat search').click()
  assert.ok(await button('Favorite 新对话', title).isVisible())
  for (const width of [240, 340]) {
    await page.setViewportSize({ width, height: 720 })
    await button('Chat settings').click()
    const panel = page.locator('.popover')
    assert.ok(await page.getByRole('switch', { name: /Open floating chats/ }).isVisible())
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && !/[\u4e00-\u9fff]/.test(el.innerText)))
    await snap('tabs-en-' + width)
    await button('Edit tab Running or unread').click()
    assert.equal(await panel.locator('.tab-preview div').first().textContent(), 'Show chats that are running or unread.')
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await snap('editor-en-' + width)
    await page.keyboard.press('Escape')
  }
  assert.equal(
    await row('新对话').locator('.entry-star').getAttribute('aria-description'),
    'Favorite this conversation only'
  )
  await page.getByRole('tab', { name: 'Favorites' }).click()
  assert.equal(await page.locator('.bookmark-name').textContent(), '收藏')
  await button('Folder actions for 收藏').click()
  await page.getByRole('menuitem', { name: 'Rename', exact: true }).click()
  assert.equal(await page.getByRole('textbox', { name: 'Folder name' }).inputValue(), '收藏')
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Main' }).click()
  await button('Sort bots').click()
  await page.getByRole('menuitemradio', { name: 'Name', exact: true }).click()
  assert.equal(store['bot-sort:v1'], '名称')
  const feature = page.locator('.scroll .row[data-key="ws:' + linked + '"]')
  await feature.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
  assert.ok(await button('Cancel').isVisible())
  await page.keyboard.press('Escape')
  await feature.locator('.inline-toggle').click()
  assert.ok(await page.locator('.scroll').getByText('Split terminal', { exact: true }).isVisible())
  assert.ok((await page.locator('.scroll .session-state.working').count()) > 0)
  for (const width of [240, 260, 340, 520]) {
    await page.setViewportSize({ width, height: 720 })
    await page.mouse.move(0, 0)
    const overflow = await page
      .locator('.session-nav,.session-tab,.upper-nav,.upper-tabs,.session-line,.scroll,.toolbar,.row')
      .evaluateAll((nodes) =>
        nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => [n.className, n.clientWidth, n.scrollWidth])
      )
    await snap('en-' + width)
    assert.deepEqual(overflow, [])
    await button('Display options').click()
    assert.ok(await page.getByRole('switch', { name: 'Show favorites in the main pane' }).isVisible())
    await button('Expandable items').click()
    await snap('en-options-' + width)
    const menu = page.getByRole('dialog', { name: 'Display options' })
    assert.ok(await menu.getByRole('switch', { name: 'Worktree sessions' }).isVisible())
    const frame = menu.locator('..')
    assert.ok(
      await frame.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          [...el.querySelectorAll('button')].every((b) => b.scrollWidth <= b.clientWidth + 1)
      )
    )
    assert.ok(await menu.evaluate((el) => !/[\u4e00-\u9fff]/.test(el.innerText.replace('中文', ''))))
    await page.keyboard.press('Escape')
  }
  assert.deepEqual([store['favorites:v1'], store['favoriteFolders:v1']], prefs)
  assert.deepEqual(f.actions, [])
  await close()
  const fresh = await mountPanel(browser, { ...f, settings: store }, 340)
  await fresh.button('Display options').click()
  await fresh.button('Expandable items').click()
  await fresh.invoke('preferences.backup', () => fresh.page.getByRole('radio', { name: 'English' }).press('ArrowLeft'))
  assert.equal(await fresh.button('主面板展开选项').getAttribute('aria-expanded'), 'true')
  assert.equal(fresh.store['language:v1'], 'zh')
  assert.ok(await fresh.page.getByRole('dialog', { name: '显示设置' }).isVisible())
  await fresh.close()
  const initial = await mountPanel(browser, { ...f, locale: 'en-US', settings: {} }, 340)
  assert.ok(await initial.button('Display options').isVisible())
  assert.equal(initial.store['language:v1'], undefined)
  await initial.close()
  console.log('Chinese and English language selection, labels, widths, unchanged user names and reload passed')
}

async function botOwnershipTest(browser) {
  const f = fixture()
  const work = f.inventory.worktrees.find(w => w.worktreeId === branch)
  Object.assign(work, { repo: 'App', branch: 'refs/heads/topic' })
  f.inventory.worktrees.find(w => w.worktreeId === repo).isArchived = true
  f.inventory.worktrees.find(w => w.worktreeId === other).orchestrationProvenance = { task: 'worker' }
  const worker = { key: 'worker', title: 'Linked chat', worktreeId: branch, paneKey: 'slot' }
  f.inventory.agents.push({ worktreeId: branch, orcaSessionId: 'second', paneKey: 'slot', kind: 'chat' })
  const local = f.inventory.bots[0]
  Object.assign(local.workspaceChats, { [repo]: 'b', [other]: 'b' })
  local.chats.find(c => c.chatId === 'b').running = [worker]
  const otherBot = {
    id: 'other', name: 'Other', workspaceChats: { [branch]: 'r' },
    chats: [{ chatId: 'r', title: 'Other private', running: [worker] }]
  }
  f.inventory.bots.push(otherBot)
  const { page, row, button, open, invoke, emit, store, close } = await mountPanel(browser, f)
  const conflict = row('Linked chat')
  await conflict.waitFor()
  assert.equal(await row('Main chat').count(), 0)
  assert.equal(await row('Manual chat').count(), 0)
  assert.equal(await conflict.locator('.session-detail').textContent(), 'App · topic · 机器人归属冲突')
  await selectConversationTab(page, '机器人')
  assert.equal(await conflict.count(), 0)
  await selectConversationTab(page, '项目')
  await button('收藏 Linked chat', page.locator('.session-list')).click()
  const saved = store['favorites:v1'].slice()
  await page.getByRole('tab', { name: '收藏' }).click()
  const favorite = row('Linked chat', page.locator('.fav-tree'))
  assert.equal(await favorite.locator('.session-detail').textContent(), 'App · topic · 机器人归属冲突')
  await open(favorite.locator('.session-item'))
  assert.deepEqual(f.actions, [['open', linked], ['tab', branch, 'tab-second', null, 'host']])
  otherBot.chats[0].running = []
  await invoke('sessions.load', () =>
    emit('agent.status.changed', { workspaceId: linked, state: 'done', paneKey: 'slot' })
  )
  await favorite.getByText('Local · App · topic', { exact: true }).waitFor()
  assert.deepEqual(store['favorites:v1'], saved)
  await close()
  console.log('Excluded workspace links, disputed Bot claims and favorite recovery passed')
}

async function refreshDuringLoad(browser) {
  const f = fixture()
  const first = Promise.withResolvers()
  const empty = { partial: false, bots: [], groups: [], threads: [], workspaces: {}, warnings: [] }
  const threads = [{ key: 't', kind: 'chat', label: 'Chat', threadKey: 't', unread: true }]
  let loads = 0
  f.loadSessions = () => ++loads === 1 ? first.promise : { ...empty, threads }
  const { page, button, emit, close } = await mountPanel(browser, f, 300)
  await page.clock.install()
  await button('对话设置').click()
  await button('编辑页签 未读').click()
  for (let i = 0; i < 2; i++) {
    await emit('agent.status.changed', { workspaceListId: linked, state: 'done', paneKey: 'fixture' })
    await page.clock.runFor(2600)
  }
  assert.equal(loads, 1, 'avoid concurrent inventory requests')
  first.resolve(empty)
  await page.waitForFunction(() => done['sessions.load'])
  await page.clock.runFor(2600)
  assert.equal(loads, 2, 'coalesce missed notifications into one follow-up load')
  await page.waitForFunction(() => done['sessions.load'] === 2)
  assert.equal(await page.locator('.tab-preview .tab-note').textContent(), '当前匹配 1 条对话')
  assert.equal(await page.locator('.chats-header .section-count').textContent(), '1')
  await close()
}

async function previewRefreshTest(browser) {
  await refreshDuringLoad(browser)
  let resolve
  let next = new Promise(r => { resolve = r })
  const f = fixture()
  f.loadSessions = () => {
    if (next === null) throw new Error('synthetic load failure')
    return next
  }
  const { page, button, emit, invoke, close } = await mountPanel(browser, f, 240)
  await page.locator('.conversation-search').fill('not in this chat')
  await button('对话设置').click()
  await button('编辑页签 未读').click()
  const count = page.locator('.tab-preview .tab-note')
  const expectCount = text => page.getByText(text, { exact: true }).and(count).waitFor()
  const index = { partial: false, bots: [], groups: [], threads: [], workspaces: {}, warnings: [] }
  await expectCount('正在加载对话…')
  resolve(index)
  await expectCount('当前匹配 0 条对话')
  const refresh = async response => {
    next = response
    await invoke('sessions.load', () => emit('agent.status.changed', { workspaceId: linked, state: 'done', paneKey: 'fixture' }))
  }
  await refresh({ ...index, partial: true })
  await expectCount('对话列表不完整，暂时无法确认匹配数量')
  const threads = [{ key: 't', kind: 'chat', label: 'Chat', threadKey: 't', unread: true }]
  await refresh({ ...index, threads, warnings: ['有配对主机不可达'] })
  await expectCount('列表不完整，至少匹配 1 条对话')
  await refresh(null)
  await expectCount('对话加载失败，无法统计')
  await refresh({ ...index, threads })
  await expectCount('当前匹配 1 条对话')
  assert.ok(await page.getByText('预览只按页签条件统计，不计入搜索词。').isVisible())
  await button('保存').click()
  assert.equal(await page.locator('.chats-header .section-count').innerText(), '0')
  await button('清空搜索').click()
  assert.equal(await page.locator('.chats-header .section-count').innerText(), '1')
  await close()
  console.log('Tab preview follows initial load, empty, partial, failure and recovery independently of search')
}

async function tabKeyboardTest(browser) {
  for (const width of [240, 340]) {
    const { page, button, close, invoke } = await mountPanel(browser, fixture(), width)
    const press = name => invoke('preferences.backup', () => button(name).press('Enter'))
    const focused = async name => assert.ok(await button(name).evaluate(el => document.activeElement === el), name)
    await button('对话设置').press('Enter')
    await button('添加页签').press('Enter')
    await button('取消').press('Enter')
    await focused('添加页签')
    await press('插入换行')
    await focused('拖动排序 换行符')
    await invoke('preferences.backup', () => page.keyboard.press('Alt+ArrowUp'))
    await focused('拖动排序 换行符')
    assert.ok(await button('合并上下两行').isVisible())
    await press('隐藏页签 浮动对话')
    await focused('显示页签 浮动对话')
    await press('移除换行符')
    await focused('拖动排序 浮动对话')
    await button('编辑页签 浮动对话').press('Enter')
    await button('取消').press('Enter')
    await focused('编辑页签 浮动对话')
    await button('编辑页签 浮动对话').press('Enter')
    await press('移除页签')
    await focused('拖动排序 项目')
    for (const title of ['项目', '群聊', '机器人', '运行中或未读', '运行中', '未读']) await press('隐藏页签 ' + title)
    assert.ok(await button('隐藏页签 全部').isDisabled())
    await focused('显示页签 未读')
    await page.keyboard.press('Escape')
    await focused('对话设置')
    await close()
  }
  console.log('Tab keyboard focus and visible row boundaries passed')
}

async function conversationTabsTest(browser) {
  const f = fixture()
  f.inventory.bots[0].chats[0].unread = true
  const { page, row, button, store, invoke, close } = await mountPanel(browser, f, 340)
  await page.addStyleTag({ content: ':root{--orca-background:#1b1c1f;--orca-popover:#252629;--orca-popover-foreground:#e6e8ed;--panel-bg:#1b1c1f;--orca-foreground:#e6e8ed;--orca-border:#3a3b3f;--orca-muted-foreground:#acb0b8;--panel-accent:#303236;--orca-destructive:#fc9076;--orca-ring:#679ded;--orca-radius:7px}' })
  const snap = async name => {
    if (process.env.SHOTS) await page.screenshot({ path: require('node:path').join(process.env.SHOTS, 'tabs-' + name + '.png') })
  }
  const settings = button('对话设置')
  const nav = page.locator('.session-nav')
  const rows = nav.locator('.conversation-row:visible')
  const save = act => invoke('preferences.backup', act)
  await row('Private').waitFor()
  await settings.click()
  await save(() => button('插入换行').click())
  assert.equal(await rows.count(), 1)
  assert.ok(await button('移除换行符').isVisible())
  await save(() => button('拖动排序 换行符').dragTo(button('编辑页签 机器人')))
  assert.equal(await rows.count(), 2)
  assert.deepEqual(await rows.nth(1).locator('.session-tab:visible').allTextContents(), ['机器人', '群聊', '项目', '浮动对话'])
  await snap('manager')
  await page.keyboard.press('Escape')
  await save(() => button('未读', nav).dragTo(button('群聊', nav)))
  assert.ok(await button('未读', rows.nth(1)).isVisible())
  await snap('two')
  await settings.click()
  await button('添加页签').click()
  await page.getByRole('textbox', { name: '页签名称' }).fill('待跟进')
  const editor = page.locator('.tab-editor')
  await button('机器人', editor).click()
  await button('群聊', editor).click()
  await button('未读', editor).click()
  await button('运行中', editor).click()
  assert.equal(await editor.locator('.tab-preview div').first().textContent(), '在机器人和群聊中，显示未读或运行中的对话。')
  await snap('editor')
  await save(() => button('保存', editor).click())
  assert.ok(await row('Private').isVisible())
  assert.equal(await row('Main chat').count(), 0)
  const field = page.locator('.conversation-search')
  await field.fill('no chat with this name')
  assert.match(await page.locator('.session-list .session-heading').innerText(), /未找到匹配的对话/)
  await button('清空搜索').click()
  assert.equal(await field.inputValue(), '')
  await field.fill('Private')
  assert.equal(await page.locator('.chats-header .section-count').textContent(), '1')
  assert.equal(await page.locator('.search').inputValue(), '')
  await save(() => button('全部', nav).click())
  assert.equal(await field.inputValue(), 'Private')
  await field.press('Escape')
  assert.ok(await row('Main chat').isVisible())
  await settings.click()
  await button('编辑页签 待跟进').click()
  await page.getByRole('textbox', { name: '页签名称' }).fill('跟进')
  await save(() => button('保存', editor).click())
  await page.setViewportSize({ width: 240, height: 640 })
  await rows.nth(1).locator('.conversation-more').waitFor()
  assert.equal(await button('跟进', nav).getAttribute('aria-pressed'), 'true')
  await snap('narrow')
  await rows.nth(1).locator('.conversation-more').press('Enter')
  await save(() => button('项目', page.locator('.conversation-overflow')).press('Enter'))
  assert.ok(await button('项目', nav).evaluate(el => el === document.activeElement))
  assert.equal(await button('项目', nav).getAttribute('aria-pressed'), 'true')
  assert.equal(JSON.stringify(store['conversationTabs:v1']).includes('Private'), false)
  await close()
  const fresh = await mountPanel(browser, { ...f, settings: store }, 520)
  const bar = fresh.page.locator('.session-nav')
  assert.equal(await bar.locator('.conversation-row:visible').count(), 2)
  assert.equal(await fresh.button('项目', bar).getAttribute('aria-pressed'), 'true')
  await fresh.button('对话设置').click()
  await fresh.button('编辑页签 跟进').click()
  assert.deepEqual(await fresh.page.locator('.tab-editor [aria-pressed=true]').allTextContents(), ['机器人','群聊','未读','运行中'])
  await fresh.invoke('preferences.backup', () => fresh.button('移除页签').click())
  await fresh.invoke('preferences.backup', () => fresh.button('合并上下两行').click())
  assert.equal(await bar.locator('.conversation-row:visible').count(), 1)
  await fresh.invoke('preferences.backup', () => fresh.button('插入换行').click())
  await fresh.page.keyboard.press('Escape')
  await fresh.invoke('preferences.backup', async () => {
    // A trailing row is revealed by dragstart. Cross the pointer threshold before locating it.
    const start = await fresh.button('机器人', bar).boundingBox()
    const mouse = fresh.page.mouse
    await mouse.move(start.x + 6, start.y + 10)
    await mouse.down()
    await mouse.move(start.x + 18, start.y + 10, { steps: 5 })
    const target = bar.locator('.empty-row')
    await target.waitFor()
    const end = await target.boundingBox()
    await mouse.move(end.x + 20, end.y + 10, { steps: 8 })
    await mouse.up()
  })
  assert.equal(await bar.locator('.conversation-row:visible').count(), 2)
  assert.deepEqual(await bar.locator('.conversation-row').last().locator('.session-tab').allTextContents(), ['机器人'])
  await fresh.close()
  assert.deepEqual(f.actions, [])
  console.log('Custom tabs, row breaks, drag, search, overflow and persisted selection passed')
}

async function threadIndicatorTest(browser) {
  const f = fixture()
  const work = f.inventory.worktrees.find((w) => w.worktreeId === branch)
  const now = Date.now()
  const agent = (id, state, unread, min) => ({
    paneKey: 'structured-agent-session-' + id + ':slot',
    orcaSessionId: id,
    agentType: 'pi',
    state,
    activity: { listed: true, status: state, unread },
    updatedAt: now - min * 60000
  })
  work.agents = [agent('first', 'done', true, 5), agent('second', 'working', true, 26)]
  f.inventory.workspaces.find((w) => w.id === linked).status = { state: 'active', unread: true }
  const privateChat = f.inventory.bots[0].chats.find((c) => c.chatId === 'a')
  Object.assign(privateChat, { unread: true, lastActiveAt: now - 2 * 60000 })
  const { page, button, row, invoke, emit, store, close } = await mountPanel(browser, f, 340)
  const feed = page.locator('.session-list')
  const first = row('First'),
    busy = row('Linked chat'),
    local = row('Private')
  const refresh = () =>
    invoke('sessions.load', () =>
      emit('agent.status.changed', { workspaceId: linked, state: 'done', paneKey: 'fixture' })
    )
  assert.equal(await busy.locator('.thread-meta .age').textContent(), '26分钟')
  assert.equal(await first.locator('.thread-meta .age').textContent(), '5分钟')
  assert.equal(await busy.locator('.thread-mark .dot.working').count(), 1)
  assert.equal(await busy.locator('.thread-mark .dot.unread').count(), 0)
  assert.equal(await first.locator('.thread-mark .dot.unread').count(), 1)
  assert.equal(await local.locator('.thread-mark .dot.unread').count(), 1)
  assert.match(await busy.locator('.session-item').getAttribute('aria-label'), /运行中/)
  assert.match(await first.locator('.session-item').getAttribute('aria-label'), /未读/)
  assert.equal(await row('Main chat').locator('.thread-mark > *').count(), 0)
  for (const width of [240, 260, 340, 520]) {
    await page.setViewportSize({ width, height: 810 })
    const right = async (session) => session.locator('.thread-mark').evaluate((el) => el.getBoundingClientRect().right)
    const expected = await right(first)
    assert.equal(await right(busy), expected)
    assert.equal(await right(local), expected)
    await busy.hover()
    assert.equal(await right(busy), expected)
    assert.ok(await feed.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  await button('收藏 Linked chat', feed).click()
  assert.equal(await busy.locator('.thread-mark .working').count(), 1)
  assert.equal(await busy.locator('.entry-star').getAttribute('aria-pressed'), 'true')
  await page.locator('.conversation-search').fill('未读')
  assert.equal(await first.count(), 1)
  assert.equal(await row('Manual chat').count(), 0)
  await page.locator('.conversation-search').fill('')
  work.agents[0].activity.unread = false
  work.agents[1].activity.status = 'done'
  privateChat.unread = false
  await refresh()
  await busy.locator('.thread-mark .unread').waitFor()
  assert.equal(await local.locator('.thread-mark .dot').count(), 0)
  assert.equal(await first.locator('.thread-mark .dot').count(), 0)
  assert.equal(await busy.locator('.thread-mark .working').count(), 0)
  assert.equal(await busy.locator('.thread-meta .age').textContent(), '26分钟')
  assert.equal(store['favorites:v1'].length, 1)
  assert.deepEqual(f.actions, [])
  await close()
  console.log('Thread timestamps, active and unread markers, stable hover and refresh passed')
}

async function nativeSessionTest(browser) {
  const f = fixture()
  const native = {
    paneKey: 'structured-agent-session-second:slot',
    orcaSessionId: 'second',
    agentType: 'codex',
    state: 'working',
    activity: { listed: true, status: 'working', title: 'Native task' }
  }
  const work = f.inventory.worktrees.find((w) => w.worktreeId === branch)
  work.agents = [native]
  work.sidebarStatus = 'working'
  const frame = f.snapshot(branch)
  frame.tabs.find((t) => t.sessionId === 'first').title = 'Native task'
  const panel = await mountPanel(browser, f, 340)
  const { page, row, store, button } = panel
  const project = page.locator('.scroll .row[data-key="ws:' + linked + '"]')
  await project.locator('.inline-toggle').click()
  const branchRows = page.locator('.scroll .session-branch')
  const entries = row('Native task', branchRows)
  assert.equal(await entries.count(), 2)
  const running = entries.filter({ has: page.locator('.session-state.working') })
  assert.equal(await running.locator('.session-detail').textContent(), 'Codex')
  assert.ok(await project.locator('.working').isVisible())
  await project.locator('.label').hover()
  await page.locator('.tip-tabs').waitFor()
  assert.match(await page.locator('.tip-tabs').textContent(), /Codex · Native task/)
  const star = running.locator('.entry-star')
  assert.equal(await star.getAttribute('aria-description'), '仅收藏此会话')
  await star.click()
  const saved = store['favorites:v1'].slice()
  assert.deepEqual(saved, ['entry:' + JSON.stringify(['', 'session', 'second'])])
  assert.ok(!(await project.locator('.fav').evaluate((el) => el.classList.contains('active'))))
  assert.deepEqual(f.actions, [])
  await button('查看 Feature 的会话与标签').click()
  assert.equal(
    await row('Native task')
      .filter({ has: page.locator('.thread-mark .working') })
      .locator('.entry-star')
      .getAttribute('aria-pressed'),
    'true'
  )
  await panel.close()
  native.activity = { listed: true, status: 'interrupted', title: 'Renamed native task' }
  work.sidebarStatus = 'interrupted'
  const again = await mountPanel(browser, { ...f, settings: store })
  await again.page.getByRole('tab', { name: '收藏' }).click()
  const fav = again.page.locator('.fav-tree')
  assert.equal(await fav.locator('.row').count(), 0)
  assert.equal(await fav.locator('.entry-favorite').count(), 1)
  assert.equal(await again.row('Renamed native task', fav).locator('.session-state').textContent(), '已停止')
  await again.open(again.row('Renamed native task', fav).locator('.session-item'))
  assert.equal(f.ui.workspace, linked)
  assert.equal(f.ui.chat, 'second')
  assert.deepEqual(again.store['favorites:v1'], saved)
  await again.close()
  console.log('Native titles, status and one exact conversation favorite across reload passed')
}

async function hoverStabilityTest(browser) {
  const f = fixture()
  const favKey = 'ws:' + linked
  f.settings = {
    'favoritesInMain:v1': true,
    'favorites:v1': [favKey],
    'favoriteFolders:v1': [
      { id: 'favdir:test', name: 'Team', parent: '' },
      { id: favKey, parent: 'favdir:test' }
    ],
    'display:v1': { time: 'show' }
  }
  f.inventory.workspaces.find((w) => w.id === linked).status = {
    state: 'working',
    lastActivityAt: Date.now() - 3600_000
  }
  const { page, store, close } = await mountPanel(browser, f, 340)
  const favorite = page.locator('.fav-tree .row[data-key="fav:ws:' + linked + '"]')
  const project = page.locator('.scroll .row[data-key="ws:' + docs + '"]')
  const layout = (row) =>
    row.evaluate((el) =>
      ['.label', '.session-count', '.inline-toggle'].map((selector) => {
        const { x, width } = el.querySelector(selector).getBoundingClientRect()
        return [x, width]
      })
    )
  const before = structuredClone(store['favorites:v1'])
  for (const width of [340, 240, 260, 520]) {
    await page.setViewportSize({ width, height: 810 })
    for (const r of [favorite, project]) {
      await r.scrollIntoViewIfNeeded()
      await page.mouse.move(0, 0)
      const original = await layout(r)
      const take = async (name) => {
        if (process.env.SHOTS && width === 340 && r === favorite)
          await page.screenshot({ path: require('node:path').join(process.env.SHOTS, name + '.png') })
      }
      await take('resting')
      const arrow = r.locator('.inline-toggle')
      const { x, y, width: w, height: h } = await arrow.boundingBox()
      await page.mouse.move(x + w / 2, y + h / 2)
      await r.locator('.more').waitFor({ state: 'visible' })
      const hovered = await layout(r)
      await take('hovered')
      assert.deepEqual(hovered, original, 'hover shifted the label, count or arrow at ' + width + ' px')
      assert.ok(await arrow.evaluate((el) => el.matches(':hover')))
      // Click the coordinates observed before pointer entry. Auto-waiting locators
      // would track a moving button and fail to expose a missed human click.
      await page.mouse.click(x + w / 2, y + h / 2)
      assert.equal(await arrow.getAttribute('aria-expanded'), 'true')
      await page.mouse.move(0, 0)
      assert.deepEqual(await layout(r), original)
      await page.mouse.click(x + w / 2, y + h / 2)
      assert.equal(await arrow.getAttribute('aria-expanded'), 'false')
      assert.equal(await page.locator('.popover').count(), 0)
      assert.deepEqual(store['favorites:v1'], before)
    }
  }
  assert.equal(await favorite.locator('.age').count(), 1)
  assert.deepEqual(f.actions, [])
  await close()
  console.log('Hover kept click targets stationary at all four widths')
}

withBrowser(async (browser) => {
  if (process.argv[2] === '--favorites') {
    await favoriteNavigationTest(browser)
    await navigationRaces(browser)
    return favoriteGroupDrop(browser)
  }
  if (process.argv[2] === '--refresh') {
    await refreshRaces(browser)
    return floatingDoubleClick(browser)
  }
  if (process.argv[2] === '--scale') return favoriteScaleTest(browser)
  assert.equal(process.argv[2], undefined, 'Unknown panel action suite')
  await tabKeyboardTest(browser)
  await previewRefreshTest(browser)
  await conversationTabsTest(browser)
  await languageTest(browser)
  await botOwnershipTest(browser)
  await threadIndicatorTest(browser)
  await nativeSessionTest(browser)
  await hoverStabilityTest(browser)
  await foldingTest(browser)
  await favoriteNavigationTest(browser)
  await navigationRaces(browser)
  await favoriteGroupDrop(browser)
  await avatarTests(browser)
  await configRecoveryTest(browser)
  await viewOptionsTest(browser)
  await refreshRaces(browser)
  await floatingDoubleClick(browser)
  await floatingRevocation(browser)
  await refreshTests(browser)
  await controlsTest(browser)
  await platformFallbacks(browser)
  await refusalTests(browser)
  await run(browser)
}).catch((e) => {
  console.error(e)
  process.exitCode = 1
})
