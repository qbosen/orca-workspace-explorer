// Offline renderer test. Use existing Playwright, esbuild and Chrome; no Orca profile is touched.
const { chromium } = require('playwright')
const { selectConversationTab } = require('./panel-harness.cjs')
const { buildSync } = require('esbuild')
const assert = require('node:assert/strict')
const path = require('node:path')
process.chdir(path.resolve(__dirname, '..'))
const { outputFiles } = buildSync({
  entryPoints: ['src/panel/main.ts'],
  bundle: true,
  write: false,
  platform: 'browser'
})
const { buildIndex } = new Function(
  'module',
  buildSync({ entryPoints: ['src/sessions.ts'], bundle: true, write: false, format: 'cjs' }).outputFiles[0].text +
    ';return module.exports'
)({ exports: {} })
const inventory = {
  worktrees: [
    {
      worktreeId: 'core',
      displayName: 'core',
      agents: [
        {
          paneKey: 'p',
          orcaSessionId: 'a',
          updatedAt: Date.now() - 360000,
          kind: 'chat',
          agentType: 'Pi',
          state: 'working',
          children: [{ id: '1', kind: 'agent', name: '测试工具', state: 'blocked' }]
        },
        { paneKey: 't:a', orcaSessionId: 'b', kind: 'terminal', agentType: 'Codex', state: 'working' },
        { paneKey: 't:b', orcaSessionId: 'c', kind: 'terminal', agentType: 'Pi', state: 'waiting' }
      ]
    },
    { worktreeId: 'link', displayName: 'feature', agents: [] },
    { worktreeId: 'other', displayName: 'other' },
    { worktreeId: 'app', displayName: 'Docs' }
  ],
  agents: [],
  terminals: [
    { handle: 'a', worktreeId: 'core', tabId: 't', leafId: 'a' },
    { handle: 'b', worktreeId: 'core', tabId: 't', leafId: 'b' }
  ],
  folders: [{ id: 'f1', name: '工作搭档', keys: ['local/1', 'local/2'], folded: false }],
  snapshots: [
    {
      worktree: 'global-floating-terminal',
      activeTabId: 'second',
      tabs: [
        {
          type: 'agent-session',
          id: 'second',
          agent: 'pi',
          sessionId: 'second-session',
          title: '临时讨论',
          isActive: true
        },
        {
          type: 'agent-session',
          id: 'floating',
          agent: 'pi',
          sessionId: 'float',
          title: '侧栏布局想法',
          chatStatus: { updatedAt: Date.now() - 240000, state: 'done' }
        }
      ]
    },
    {
      worktree: 'core',
      tabGroups: [
        { id: 'g', tabOrder: ['a'] },
        { id: 'h', tabOrder: ['t'] }
      ],
      tabs: [
        { id: 'a', type: 'agent-session', title: '排查深色主题下的文字对比度', sessionId: 'a', agent: 'Pi' },
        { id: 't::a', parentTabId: 't', leafId: 'a', type: 'terminal', title: 'API 校验' },
        { id: 't::b', parentTabId: 't', leafId: 'b', type: 'terminal', title: '部署日志' }
      ]
    }
  ],
  bots: [
    {
      id: '1',
      name: '工作助手',
      avatar: 'mascot:A1',
      folderWorkspaceId: 'home',
      agent: 'Pi',
      chats: [
        { chatId: 'ch', live: 'idle', title: '产品与设计', lastActiveAt: Date.now() - 3600000 },
        { chatId: 'plan', live: 'replying', title: '今日工作计划', lastActiveAt: Date.now() - 3000 },
        { chatId: 'arch', unread: true, closed: true, title: '历史对话', lastActiveAt: Date.now() - 300000 }
      ]
    },
    {
      id: '2',
      name: 'Review',
      avatar: 'mascot:R3',
      workspaceChats: { core: 's' },
      agent: 'Codex',
      chats: [{ chatId: 's', title: '核对界面文案', live: 'waiting', lastActiveAt: Date.now() - 90000 }]
    }
  ],
  groups: [{ id: 'g', name: '产品与设计', folderWorkspaceId: 'room', members: [{ sessionId: 'ch', botId: '1' }, { sessionId: 'ch2', botId: '2' }] }],
  partial: false,
  warnings: []
}
const targets = new Map()
const index = buildIndex(inventory, targets)
// Drive the real worker navigation logic. Only the SDK and RPC boundary are simulated.
const { openTarget } = new Function(
  'module',
  'require',
  buildSync({ entryPoints: ['src/session-source.ts'], bundle: true, write: false, format: 'cjs', platform: 'node' })
    .outputFiles[0].text + ';return module.exports'
)({ exports: {} }, require)
const floatingCalls = []
const coreFrame = inventory.snapshots.find((s) => s.worktree === 'core')
const botFrame = { worktree: 'folder:home', tabs: [] }
let desktop = 'elsewhere'
const projectActions = []
let focusedHandle = null
let openedRoom = null
function selectTab(frame, tabId) {
  frame.activeTabId = tabId
  for (const tab of frame.tabs) tab.isActive = tab.id === tabId
}
const floatingFrame = inventory.snapshots.find((s) => s.worktree === 'global-floating-terminal')
async function openFixture(key, allowed) {
  const target = targets.get(key)
  assert.ok(target, 'unregistered panel key')
  const host = {
    call: async (method, params) => {
      if (target.kind === 'tab' && target.worktree === 'global-floating-terminal') floatingCalls.push([method, params])
      if (method === 'terminal.focus') focusedHandle = params.terminalId
      if (method === 'workspace.readContext') return { workspaceId: desktop }
      if (method === 'workspace.open') {
        desktop = params.workspaceId
        projectActions.push([method, desktop])
      }
      return { ran: true, focused: true, opened: true }
    }
  }
  const rpc = async (method, params) => {
    if (method === 'session.tabs.listAll') {
      if (target.worktree === 'global-floating-terminal') floatingCalls.push([method, params])
      return { snapshots: [...inventory.snapshots, botFrame] }
    }
    if (method === 'agentSession.reveal') {
      floatingCalls.push([method, params])
      const chat = floatingFrame.tabs.find((t) => t.sessionId === params.sessionId)
      if (!chat) return { ok: false }
      floatingFrame.activeTabId = chat.id
      for (const tab of floatingFrame.tabs) tab.isActive = tab === chat
      return { ok: true, sessionId: chat.sessionId, workspaceId: floatingFrame.worktree }
    }
    if (method === 'session.tabs.activate') {
      const snapshot = inventory.snapshots.find((s) => s.tabs.some((t) => t.id === params.tabId))
      if (!snapshot) throw Error('tab_not_found')
      if (snapshot.worktree === 'global-floating-terminal') {
        floatingCalls.push([method, params])
        return snapshot // An accepted generic focus may leave the other chat selected.
      }
      if (params.worktree === 'id:core' && desktop === 'core') {
        selectTab(snapshot, params.tabId)
        projectActions.push([method, params.tabId])
      }
      return snapshot
    }
    if (method === 'bots.chats.open') {
      assert.equal(params.bot, '1')
      assert.equal(params.focus, true)
      desktop = botFrame.worktree
      const id = 'chat-' + params.chatId
      botFrame.tabs = [{ id, type: 'agent-session', sessionId: params.chatId }]
      selectTab(botFrame, id)
      return { focused: true, chatId: params.chatId, sessionId: params.chatId }
    }
    if (method === 'layout.apply') {
      assert.equal(params.command.type, 'openRoomTab')
      openedRoom = params.command.botGroupId
      return { ok: true, result: { tabId: 'room' } }
    }
    throw Error('unexpected fixture method')
  }
  const cli = async (args) => {
    const app = { bundleId: 'com.stablyai.orca', pid: 123 }
    const window = { id: 88, isMinimized: false, isOffscreen: false }
    if (args[1] === 'list-windows') return { app, windows: [window] }
    const n = Number(args[args.indexOf('--element-index') + 1])
    if (args[1] === 'click') {
      const chat = floatingFrame.tabs.find((_, i) => n === i * 10 + 2)
      assert.ok(chat)
      floatingCalls.push(['native', chat.sessionId])
      floatingFrame.activeTabId = chat.id
      for (const tab of floatingFrame.tabs) tab.isActive = tab === chat
      return { action: { delivery: 'background' } }
    }
    assert.equal(args[1], 'get-app-state')
    const treeText =
      (n ? '' : '1 HTML content\n') +
      floatingFrame.tabs
        .map(
          (tab, i) =>
            '\t' +
            (i * 10 + 1) +
            ' container\n\t\t' +
            (i * 10 + 2) +
            ' button ' +
            tab.title +
            ', Pi, Floating workspace, 代理已完成\n\t' +
            (i * 10 + 3) +
            ' button 移至“已完成”: ' +
            tab.title
        )
        .filter((_, i) => !n || n === i * 10 + 1)
        .join('\n') +
      (n ? '' : '\n100 button 最小化浮动工作区')
    return { snapshot: { app, window, treeText, rootElementIndex: n, truncation: { truncated: false } } }
  }
  return openTarget(target, host, rpc, cli, allowed)
}
const ws = (id, label, detail, extra = {}) => ({
  kind: 'workspace',
  workspaceId: id,
  key: 'ws:' + id,
  label,
  linked: false,
  detail,
  children: [],
  attention: 'none',
  ...extra
})
const tree = {
  nodes: [
    {
      kind: 'group',
      label: '~/workspace',
      key: 'f',
      children: [
        ws('core', 'sample-app', 'main', {
          attention: 'working',
          activeAt: Date.now(),
          icon: { type: 'letters', text: 'SA' },
          color: '#227788'
        }),
        ws('link', 'design-kit', 'main', {
          icon: { type: 'letters', text: 'DK' },
          color: '#6478bc',
          children: [
            ws('link', 'design-kit', 'main', { linked: true, primary: true, key: 'ws:link:primary' }),
            ws('other', 'interface', 'feat/typography', { linked: true })
          ]
        }),
        ws('app', 'Docs', 'guide', { activeAt: Date.now(), icon: { type: 'letters', text: 'D' }, color: '#2266bb' })
      ]
    }
  ]
}
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({
      viewport: { width: 340, height: 650 },
      deviceScaleFactor: process.env.STORE_SHOTS ? 2 : 1
    })
    page.setDefaultTimeout(3000)
    const errors = []
    await page.exposeFunction('openFixture', openFixture)
    let networkRequests = 0
    await page.route(/^https?:/, (route) => {
      networkRequests++
      return route.abort()
    })
    page.on('pageerror', (e) => errors.push(e.message))
    await page.setContent(
      '<!doctype html><html><head><style>:root{--orca-background:#fafafa;--orca-muted:#eee;--orca-popover:#fff;--orca-popover-foreground:#222;--panel-bg:#fafafa;--panel-accent:#eee;--orca-foreground:#222;--orca-muted-foreground:#62676d;--orca-border:#ddd;--orca-ring:#3180df;--orca-destructive:#b04632;--orca-radius:7px}.dark{--orca-background:#1b1c1f;--orca-popover:#252629;--orca-popover-foreground:#e6e8ed;--panel-bg:#1b1c1f;--orca-foreground:#e6e8ed;--orca-border:#3a3b3f;--orca-muted-foreground:#acb0b8;--panel-accent:#303236;--orca-destructive:#fc9076}</style></head><body></body></html>'
    )
    await page.evaluate(
      ({ index, tree }) => {
        window.calls = []
        window.store = {}
        window.events = {}
        window.orca = {
          on: (k, f) => (events[k] = f),
          storage: {
            get: async (k) => store[k] ?? null,
            set: async (k, v) => (store[k] = v),
            delete: async (k) => delete store[k]
          },
          plugin: {
            on() {},
            request: async (name, args) => {
              calls.push([name, args])
              if (name === 'preferences.write') {
                store[args.key] = args.value
                return { ok: true }
              }
              if (name === 'sessions.open') return window.openFixture(args.key, store['nativeThreads:v1'] === true)
              if (name === 'agent.launch') throw new Error('SYNTHETIC-PRIVATE-PROMPT')
              return {
                'sessions.load': index,
                'tree.load': tree,
                'platform.get': { workspaceDialog: true, floatingThreads: true, sidebarTheme: true, commandKey: true, workspaceCatalogs: false },
                'theme.get': { dark: null, light: null },
                'agents.installed': null,
                'agents.text': {}
              }[name]
            }
          }
        }
      },
      { index, tree }
    )
    await page.addScriptTag({ content: outputFiles[0].text })
    await page.waitForSelector('.session-count')
    const btn = (text) => page.getByRole('button', { name: text, exact: true })
    const textReads = () => page.evaluate(() => calls.filter(([name]) => name === 'agents.text'))
    assert.deepEqual(await textReads(), [])
    const favTab = page.getByRole('tab', { name: '收藏' })
    const homeTab = page.getByRole('tab', { name: '主面板' })
    assert.equal(await homeTab.getAttribute('aria-selected'), 'true')
    assert.equal(await page.locator('.directory .group-face img').count(), 2)
    assert.equal(await page.locator('.directory .session-icon > .bot-face img').count(), 2)
    await page.locator('.bot-face img').evaluateAll((images) => Promise.all(images.map((i) => i.decode())))
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'overview.png') })
    assert.equal(await page.locator('.directory [data-agent-icon="codex"]').count(), 1)
    assert.equal(await page.locator('.directory [data-agent-icon="pi"]').count(), 1)
    assert.ok((await page.locator('.session-list [data-agent-icon="pi"]').count()) > 0)
    await favTab.click()
    assert.equal(await page.locator('.fav-tree .favorite-empty').count(), 1)
    assert.equal(await page.locator('.upper-tabs .section-count').textContent(), '0')
    await homeTab.click()
    const sample = page.locator('.scroll .row').filter({ hasText: 'sample-app' }).first()
    await sample.hover()
    await sample.locator('.fav').click()
    await favTab.click()
    await page.waitForSelector('.fav-tree .session-count')
    assert.equal(await page.locator('.directory').isVisible(), false)
    assert.equal(await page.locator('.session-list').isVisible(), true)
    assert.equal(await page.locator('.fav-tree').getAttribute('data-density'), 'compact')
    assert.equal(await page.evaluate(() => Object.hasOwn(store, 'texts:v1')), false)
    assert.equal(await page.locator('.fav-tree .session-count').textContent(), '2/3')
    assert.equal(
      await page
        .locator('.fav-tree .row')
        .first()
        .evaluate((e) => e.clientHeight),
      24
    )
    assert.equal(await page.evaluate(() => store['favorites:v1'].length), 1)
    await homeTab.click()
    assert.ok((await page.locator('.scroll .row').filter({ hasText: 'sample-app' }).count()) > 0)
    const feed = page.locator('.session-list .session-line')
    const tab = (name) => page.locator('.session-nav').getByRole('button', { name, exact: true })
    assert.equal(await feed.count(), 9)
    assert.equal(await feed.first().locator('.session-title').textContent(), '今日工作计划')
    await btn('收起所有机器人文件夹').click()
    assert.equal(await btn('工作助手').count(), 0)
    const sections = page.locator('#pane-main .section-toggle')
    const labels = () => sections.evaluateAll((items) => items.map((el) => el.getAttribute('aria-expanded')))
    await page.locator('.directory').getByRole('button', { name: '机器人', exact: true }).click()
    await btn('收起所有项目文件夹').click()
    await selectConversationTab(page, '浮动对话')
    const foldMain = btn('收起主面板全部分区')
    const expandMain = btn('展开主面板全部分区')
    await foldMain.click()
    assert.deepEqual(await labels(), ['false', 'false', 'false'])
    assert.equal(await feed.count(), 2)
    assert.equal(await page.locator('#pane-main .row:visible, #pane-main .shortcut:visible').count(), 0)
    assert.ok(
      await page.evaluate(() =>
        ['section:bots', 'section:rooms', 'section:projects'].every((k) => store.collapsed.includes(k))
      )
    )
    await favTab.click()
    assert.equal(await expandMain.count(), 0)
    assert.ok(await page.locator('.fav-tree .row').first().isVisible())
    await homeTab.click()
    assert.deepEqual(await labels(), ['false', 'false', 'false'])
    await page.locator('.search').fill('sample-app')
    assert.ok(await expandMain.isDisabled())
    assert.ok(await page.locator('#pane-main .row').filter({ hasText: 'sample-app' }).isVisible())
    await page.locator('.search').fill('')
    assert.deepEqual(await labels(), ['false', 'false', 'false'])
    await expandMain.press('Enter')
    assert.deepEqual(await labels(), ['true', 'true', 'true'])
    assert.equal(await page.locator('[role=tree][aria-label=项目] .row').count(), 1)
    await btn('展开所有项目文件夹').click()
    await selectConversationTab(page, '全部')
    assert.equal(await btn('工作助手').count(), 0)
    await btn('展开所有机器人文件夹').click()
    await btn('机器人排序').click()
    await page.getByRole('menuitemradio', { name: '名称' }).click()
    assert.equal(await page.evaluate(() => store['bot-sort:v1']), '名称')
    await btn('项目').first().click()
    assert.equal(await page.locator('[role=tree][aria-label=项目]').isVisible(), false)
    await btn('项目').first().click()
    await btn('收起所有项目文件夹').click()
    assert.equal(await page.locator('[role=tree][aria-label=项目] .row').count(), 1)
    await btn('展开所有项目文件夹').click()
    await btn('查看 工作助手 的对话').click()
    assert.equal(await feed.count(), 3)
    assert.equal(await page.locator('.directory').getByText('历史对话').count(), 0)
    await btn('取消对话筛选').click()
    await selectConversationTab(page, '浮动对话')
    assert.equal(await feed.count(), 2)
    await btn('查看 工作搭档 的对话').click()
    assert.equal(await feed.count(), 7)
    await feed.filter({ hasText: '今日工作计划' }).locator('.session-item').click()
    assert.equal(desktop, 'folder:home')
    assert.equal(botFrame.activeTabId, 'chat-plan')
    await feed.filter({ hasText: '排查深色' }).locator('.session-item').click()
    assert.deepEqual(projectActions.splice(0), [
      ['workspace.open', 'core'],
      ['session.tabs.activate', 'a']
    ])
    assert.equal(desktop, 'core')
    assert.equal(coreFrame.activeTabId, 'a')
    assert.equal(await page.locator('.footer:visible').count(), 0)
    await btn('取消对话筛选').click()
    assert.equal(await feed.count(), 2)
    const expectedFloating = (sessionId) => [
      ['session.tabs.listAll', {}],
      ['session.tabs.listAll', {}],
      ['native', sessionId],
      ['session.tabs.listAll', {}]
    ]
    assert.equal(floatingFrame.activeTabId, 'second')
    await feed.filter({ hasText: '侧栏布局想法' }).locator('.session-item').click()
    assert.equal(await page.evaluate(() => document.activeElement.textContent), '取消')
    if (process.env.SHOTS)
      await page.locator('[role=alertdialog]').screenshot({ path: process.env.SHOTS + '/native-consent.png' })
    await btn('取消').click()
    assert.equal(floatingFrame.activeTabId, 'second')
    assert.deepEqual(floatingCalls, [])
    await feed.filter({ hasText: '侧栏布局想法' }).locator('.session-item').click()
    await btn('启用并定位').click()
    await page.waitForFunction(() => store['nativeThreads:v1'] === true)
    assert.deepEqual(floatingCalls.splice(0), expectedFloating('float'))
    assert.equal(floatingFrame.activeTabId, 'floating')
    await btn('收藏 侧栏布局想法').click()
    await feed.filter({ hasText: '临时讨论' }).locator('.session-item').click()
    assert.deepEqual(floatingCalls.splice(0), expectedFloating('second-session'))
    assert.equal(floatingFrame.activeTabId, 'second')
    await btn('全部').click()
    await btn('收藏 工作助手').click()
    await page.locator('.directory').getByRole('button', { name: '产品与设计', exact: true }).click({ button: 'right' })
    await page.getByRole('menuitem', { name: '添加到收藏' }).click()
    await favTab.click()
    const favorites = page.locator('.fav-tree .entry-favorite')
    // Compare the visible marks and text against the flat project's columns.
    // A folder adds its own indentation to the whole block, including both marks.
    const checkFavoriteColumns = async () => {
      const columns = await page.locator('.fav-tree .bookmark-block').evaluateAll((blocks) =>
        blocks.flatMap((block) => {
          const row = block.querySelector('.entry-favorite, .row[aria-level="1"]')
          if (!row) return []
          const origin = block.getBoundingClientRect().left + parseFloat(getComputedStyle(block).paddingLeft)
          const rect = (selector) => row.querySelector(selector).getBoundingClientRect()
          const mark = rect('.glyph > :first-child, .session-icon > :first-child')
          const title = rect('.label, .session-title')
          const status = row.querySelector('.status')
          return [{
            center: (mark.left + mark.right) / 2 - origin,
            title: title.left - origin,
            clear: !status || status.getBoundingClientRect().right <= mark.left
          }]
        })
      )
      assert.ok(columns.length >= 3)
      assert.ok(columns.every((c) => c.clear))
      assert.deepEqual(columns.map((c) => c.center), columns.map(() => columns[0].center), 'favorite icon centers')
      assert.deepEqual(columns.map((c) => c.title), columns.map(() => columns[0].title), 'favorite title column')
    }
    await checkFavoriteColumns()
    await favorites.filter({ hasText: '侧栏布局想法' }).locator('.session-item').click()
    assert.deepEqual(floatingCalls.splice(0), expectedFloating('float'))
    assert.equal(floatingFrame.activeTabId, 'floating')
    assert.equal(await page.locator('.footer:visible').count(), 0)
    assert.equal(await page.locator('.footer.error').count(), 0)
    // Hiding a tab does not hide its conversations, favorites or navigation permission.
    await selectConversationTab(page, '浮动对话')
    const combined = page.getByRole('switch', { name: '在主面板显示收藏' })
    await btn('显示设置').click()
    assert.equal(await combined.getAttribute('aria-checked'), 'false')
    assert.equal(await page.getByRole('switch', { name: /浮动对话定位/ }).count(), 0)
    await combined.click()
    await page.keyboard.press('Escape')
    await btn('对话设置').click()
    await btn('隐藏页签 浮动对话').click()
    assert.equal(await tab('全部').getAttribute('aria-pressed'), 'true')
    assert.ok(await btn('显示页签 浮动对话').isVisible())
    assert.equal(await feed.count(), 9)
    assert.equal(await favorites.filter({ hasText: '侧栏布局想法' }).count(), 1)
    assert.equal(await page.locator('.favorites-header .section-count').textContent(), '4')
    assert.equal(await page.evaluate(() => store['nativeThreads:v1']), true)
    assert.equal(await page.evaluate(() => store['favorites:v1'].length), 4)
    assert.equal(await page.getByRole('tablist').count(), 0)
    assert.equal(await page.locator('.directory').isVisible(), true)
    assert.equal(await page.locator('.fav-tree').isVisible(), true)
    assert.deepEqual(floatingCalls, [])
    await page.keyboard.press('Escape')
    for (const width of [240, 260, 340, 520]) {
      await page.setViewportSize({ width, height: width <= 260 ? 490 : 750 })
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), width === 340)
      await page.mouse.move(0, 0)
      await checkFavoriteColumns()
      const upper = page.locator('.upper-pane')
      assert.equal(await upper.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true)
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'combined-' + width + '.png') })
      await btn('显示设置').click()
      const menu = page.getByRole('dialog', { name: '显示设置' })
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'options-' + width + '.png') })
      assert.ok(
        await menu.evaluate((el) => {
          const frame = el.closest('.popover')
          const box = frame.getBoundingClientRect()
          return (
            box.left >= 0 &&
            box.right <= innerWidth &&
            box.bottom <= innerHeight &&
            frame.scrollWidth <= frame.clientWidth + 1 &&
            [...el.querySelectorAll('.options-toggle')].every((row) => row.scrollWidth <= row.clientWidth + 1)
          )
        })
      )
      await page.keyboard.press('Escape')
    }
    await page.setViewportSize({ width: 340, height: 650 })
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
    await btn('对话设置').click()
    await btn('显示页签 浮动对话').click()
    await page.keyboard.press('Escape')
    await btn('显示设置').click()
    if (process.env.SHOTS) {
      await page.mouse.move(0, 0)
      await page.screenshot({ path: path.join(process.env.SHOTS, 'both-on.png'), animations: 'disabled' })
    }
    assert.equal(await favorites.filter({ hasText: '侧栏布局想法' }).count(), 1)
    assert.equal(await feed.count(), 9)
    await combined.click()
    assert.equal(await favTab.getAttribute('aria-selected'), 'true')
    assert.deepEqual(floatingCalls, [])
    await page.keyboard.press('Escape')
    await btn('对话设置').click()
    const toggleThreads = page.getByRole('switch', { name: '浮动对话定位' })
    assert.equal(await toggleThreads.getAttribute('aria-checked'), 'true')
    await toggleThreads.click()
    await page.waitForFunction(() => store['nativeThreads:v1'] === false)
    await favorites.filter({ hasText: '侧栏布局想法' }).locator('.session-item').click()
    await btn('取消').click()
    assert.deepEqual(floatingCalls, [])
    await favTab.press('ArrowLeft')
    assert.equal(await homeTab.getAttribute('aria-selected'), 'true')
    await homeTab.press('ArrowRight')
    assert.equal(await favTab.getAttribute('aria-selected'), 'true')
    assert.deepEqual(await favorites.locator('.session-title').allTextContents(), [
      '侧栏布局想法',
      '工作助手',
      '产品与设计'
    ])
    await favorites.nth(2).dragTo(favorites.first(), { targetPosition: { x: 30, y: 3 } })
    assert.deepEqual(await favorites.locator('.session-title').allTextContents(), [
      '产品与设计',
      '侧栏布局想法',
      '工作助手'
    ])
    const folders = page.locator('.bookmark-folder')
    const directory = (name) => page.locator('.bookmark-toggle').filter({ hasText: name })
    const finishName = async (name) => {
      await page.getByRole('textbox', { name: '目录名称' }).fill(name)
      await page.keyboard.press('Enter')
    }
    const addFolder = async (name) => {
      await btn('新建收藏目录').click()
      await finishName(name)
    }
    const folderParent = async (text) =>
      page.evaluate((text) => {
        const row = [...document.querySelectorAll('.fav-tree [data-bookmark]')].find((r) =>
          r.textContent.includes(text)
        )
        const all = store['favoriteFolders:v1']
        const parent = all.find((x) => x.id === row.dataset.bookmark).parent
        return all.find((x) => x.id === parent)?.name ?? ''
      }, text)
    await addFolder('日常')
    await btn('在 日常 下新建子目录').click()
    await finishName('讨论')
    await addFolder('项目资料')
    assert.equal(await folders.count(), 3)
    await page.locator('.fav-tree .row').first().dragTo(directory('项目资料'))
    assert.equal(await folderParent('sample-app'), '项目资料')
    const shortcut = (text) => favorites.filter({ hasText: text }).first()
    await shortcut('工作助手').dragTo(directory('日常'))
    await shortcut('产品与设计').dragTo(directory('讨论'))
    await shortcut('侧栏布局想法').dragTo(directory('讨论'))
    assert.equal(await folderParent('工作助手'), '日常')
    assert.equal(await folderParent('产品与设计'), '讨论')
    assert.equal(await folderParent('侧栏布局想法'), '讨论')
    await directory('日常').dragTo(directory('讨论'))
    assert.equal(await folderParent('日常'), '')
    await directory('讨论').dragTo(directory('项目资料'))
    assert.equal(await folderParent('讨论'), '项目资料')
    await btn('讨论 的目录操作').click()
    await page.getByRole('menuitem', { name: '重命名' }).click()
    await finishName('设计讨论')
    assert.equal(await folderParent('产品与设计'), '设计讨论')
    await directory('项目资料').click()
    assert.equal(await shortcut('产品与设计').count(), 0)
    await page.locator('.search').fill('产品与设计')
    assert.ok(await shortcut('产品与设计').isVisible())
    await page.locator('.search').fill('')
    assert.equal(await shortcut('产品与设计').count(), 0)
    await directory('项目资料').click()
    await btn('移动 工作助手 到目录').click()
    await page.getByRole('menuitem', { name: '收藏根目录' }).click()
    assert.equal(await folderParent('工作助手'), '')
    await shortcut('工作助手').dragTo(directory('日常'))
    await btn('收起所有收藏目录').click()
    assert.equal(await favorites.count(), 0)
    await btn('展开所有收藏目录').click()
    assert.equal(await favorites.count(), 3)
    // Drag a new chat directly from the bottom pane, then back to root.
    const plan = page.locator('.session-list .session-line').filter({ hasText: '今日工作计划' }).first()
    await plan.dragTo(directory('日常'))
    assert.equal(await folderParent('今日工作计划'), '日常')
    await shortcut('今日工作计划').dragTo(page.locator('.fav-tree'), { targetPosition: { x: 30, y: 300 } })
    assert.equal(await folderParent('今日工作计划'), '')
    await shortcut('今日工作计划').getByRole('button', { name: '取消收藏 今日工作计划' }).click()
    await page.evaluate(() => document.activeElement.blur())
    await page.mouse.move(1, 1)
    await page.locator('.fav-tree').evaluate((el) => (el.scrollTop = 0))
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'favorites.png') })
    await captureScene(3)
    for (const width of [240, 260, 340, 520]) {
      await page.setViewportSize({ width, height: 490 })
      await page.evaluate((w) => document.documentElement.classList.toggle('dark', w === 340 || w === 260), width)
      assert.equal(
        await page.evaluate(
          () =>
            [
              ...document.querySelectorAll(
                '.upper-nav, .fav-tree,.bookmark-block,.bookmark-folder,.fav-tree .row,.fav-tree .session-line'
              )
            ].filter((el) => el.scrollWidth > el.clientWidth + 1).length
        ),
        0
      )
      await checkFavoriteColumns()
      if (process.env.SHOTS && width === 340)
        await page.screenshot({ path: path.join(process.env.SHOTS, 'favorites-dark.png') })
    }
    await page.setViewportSize({ width: 340, height: 650 })
    await btn('设计讨论 的目录操作').click()
    await page.getByRole('menuitem', { name: '删除目录，保留内容' }).click()
    assert.equal(await folderParent('侧栏布局想法'), '项目资料')
    assert.equal(await folderParent('产品与设计'), '项目资料')
    await shortcut('产品与设计').getByRole('button', { name: '取消收藏 产品与设计' }).click()
    await shortcut('侧栏布局想法').getByRole('button', { name: '取消收藏 侧栏布局想法' }).click()
    await homeTab.click()
    assert.equal(await page.evaluate(() => store['favorites:v1'].length), 2)
    const docs = page.locator('.scroll .row').filter({ hasText: 'Docs' }).first()
    await docs.dragTo(favTab)
    assert.ok(await page.evaluate(() => store['favorites:v1'].includes('ws:app')))
    await favTab.click()
    await page.locator('.fav-tree .row').filter({ hasText: 'Docs' }).first().hover()
    await page.locator('.fav-tree .row').filter({ hasText: 'Docs' }).first().locator('.fav').click()
    await homeTab.click()
    const handle = page.getByRole('separator')
    const box = await handle.boundingBox()
    await page.mouse.move(box.x + 30, box.y + 4)
    await page.mouse.down()
    await page.mouse.move(box.x + 30, box.y - 75, { steps: 7 })
    await page.mouse.up()
    await page.waitForFunction(() => store['split:v1'] < 0.55)
    await handle.press('ArrowUp')
    await handle.dblclick()
    assert.equal(await handle.getAttribute('aria-valuenow'), '60')
    await btn('最大化对话面板').click()
    assert.equal(await page.locator('.scroll').isVisible(), false)
    await btn('恢复双面板').click()
    await btn('对话').click()
    assert.equal(await page.locator('.session-nav').isVisible(), false)
    await btn('对话').click()
    await page.locator('.scroll').evaluate((el) => (el.scrollTop = 0))
    await page.locator('.session-list').evaluate((el) => (el.scrollTop = 0))
    await page.evaluate(() => document.activeElement.blur())
    await page.mouse.move(1, 1)
    for (const [width, height] of [
      [340, 650],
      [240, 380],
      [520, 780],
      [260, 260]
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate((w) => document.documentElement.classList.toggle('dark', w === 340 || w === 260), width)
      const sizes = await page.evaluate(() =>
        [...document.querySelectorAll('.row, .session-line, .scroll, .session-nav')]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => [e.className, e.scrollWidth, e.clientWidth])
      )
      console.log(width, sizes)
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'ui' + width + '.png') })
      assert.equal(sizes.length, 0)
    }
    async function captureScene(n) {
      if (!process.env.STORE_SHOTS) return
      await page.setViewportSize({ width: 354, height: 688 })
      await page.mouse.move(1, 1)
      await page.evaluate(async () => {
        document.activeElement.blur()
        await document.fonts.ready
        document.querySelector('.scroll').scrollTop = 0
        document.querySelector('.fav-tree').scrollTop = 0
        document.querySelector('.session-list').scrollTop = 0
      })
      for (const theme of ['dark', 'light']) {
        await page.evaluate((t) => document.documentElement.classList.toggle('dark', t === 'dark'), theme)
        await page.screenshot({
          path: path.join(process.env.STORE_SHOTS, theme + '-' + n + '.png'),
          animations: 'disabled'
        })
      }
    }
    if (process.env.STORE_SHOTS) {
      await page.setViewportSize({ width: 354, height: 688 })
      await btn('对话设置').click()
      await btn('插入换行').click()
      await btn('拖动排序 换行符').dragTo(btn('编辑页签 机器人'))
      await page.keyboard.press('Escape')
      assert.equal(await page.locator('.conversation-row:visible').count(), 2)
    }
    await captureScene(1)
    await favTab.click()
    await page.setViewportSize({ width: 340, height: 650 })
    await page.locator('.fav-tree .row .inline-toggle').click()
    await page.getByRole('button', { name: /^分栏 1 · 1 运行中/ }).click()
    await page.getByRole('button', { name: /^分栏 2 · 1 运行中/ }).click()
    await page.getByRole('button', { name: /^分屏终端 · 1 运行中/ }).click()
    await page.locator('.session-branch .session-toggle').first().click()
    await captureScene(2)
    assert.equal(await page.locator('.entry-favorite [data-agent-icon="pi"]').count(), 1)
    assert.equal(await page.locator('.session-branch [data-agent-icon="codex"]').count(), 1)
    await page.locator('.session-branch .session-item').filter({ hasText: 'API 校验' }).click()
    assert.equal(focusedHandle, 'a')
    assert.equal(
      await page.evaluate(() => JSON.parse(calls.filter((c) => c[0] === 'sessions.open').at(-1)[1].key).at(-1)),
      't:a'
    )
    await page.locator('.fav-row, .fav-tree .label').first().click()
    assert.equal(await page.evaluate(() => calls.find((c) => c[0] === 'workspace.open')[1].workspaceId), 'core')
    await page.locator('.search').fill('部署日志')
    assert.ok(await page.locator('.fav-tree').getByText('部署日志').isVisible())
    await page.locator('.search').fill('')
    await page.locator('.session-list .session-item').filter({ hasText: '历史对话' }).click()
    assert.equal(
      await page.evaluate(() => JSON.parse(calls.filter((c) => c[0] === 'sessions.open').at(-1)[1].key).at(-1)),
      'arch'
    )
    assert.equal(desktop, 'folder:home')
    assert.equal(botFrame.activeTabId, 'chat-arch')
    await selectConversationTab(page, '群聊')
    await page.locator('.session-list .session-item').first().click()
    assert.equal(
      await page.evaluate(() => JSON.parse(calls.filter((c) => c[0] === 'sessions.open').at(-1)[1].key)[1]),
      'room'
    )
    assert.equal(openedRoom, 'g')
    assert.equal(desktop, 'folder:room')
    await selectConversationTab(page, '项目')
    await page.locator('.session-list .session-item').filter({ hasText: '排查深色' }).click()
    assert.equal(desktop, 'core')
    assert.equal(coreFrame.activeTabId, 'a')
    assert.equal(
      await page.evaluate(() => JSON.parse(calls.filter((c) => c[0] === 'sessions.open').at(-1)[1].key).at(-1)),
      'a'
    )
    await btn('全部').click()
    await page.locator('.fav-tree .row .inline-toggle').focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('.fav-tree .session-branch').count(), 0)
    await btn('显示设置').click()
    assert.equal(await page.getByRole('button', { name: /导入/ }).count(), 1)
    assert.ok(await btn('从社区版导入设置').isVisible())
    assert.equal(await page.evaluate(() => calls.some(c => c[0] === 'preferences.previewImport')), false)
    const icons = page.getByRole('switch', { name: '加载外部项目图标' })
    assert.equal(await icons.getAttribute('aria-checked'), 'false')
    await icons.click()
    assert.equal(await page.evaluate(() => store['remoteIcons:v1']), true)
    await icons.click()
    assert.equal(await page.evaluate(() => store['remoteIcons:v1']), false)
    await page.getByRole('radio', { name: '最近的 Agent 回复' }).click()
    await page.getByRole('radio', { name: '最近的 Agent 标题' }).click()
    await page.getByRole('radio', { name: 'Git 分支' }).click()
    await page.keyboard.press('Escape')
    assert.deepEqual(await textReads(), [
      ['agents.text', { includeMessage: true }],
      ['agents.text', { includeMessage: false }]
    ])
    assert.equal(await page.evaluate(() => Object.hasOwn(store, 'texts:v1')), false)
    // Reopening the panel uses only stored preferences, with the same group and favorite keys.
    await handle.press('ArrowUp')
    const saved = await page.evaluate(() => store)
    const second = await browser.newPage()
    second.setDefaultTimeout(3000)
    second.on('pageerror', (e) => errors.push(e.message))
    await second.evaluate(
      ({ saved, index, tree }) => {
        window.orca = {
          on() {},
          storage: {
            get: async (k) => saved[k] ?? null,
            set: async (k, v) => (saved[k] = v),
            delete: async (k) => delete saved[k]
          },
          plugin: {
            on() {},
            request: async (k) =>
              ({
                'sessions.load': index,
                'tree.load': tree,
                'agents.installed': null,
                'agents.text': {},
                'platform.get': { workspaceDialog: true, floatingThreads: true, sidebarTheme: true, commandKey: true, workspaceCatalogs: false },
                'theme.get': { dark: null, light: null }
              }[k])
          }
        }
      },
      { saved, index, tree }
    )
    await second.addScriptTag({ content: outputFiles[0].text })
    await second.waitForSelector('.entry-favorite')
    assert.equal(await second.getByRole('separator').getAttribute('aria-valuenow'), '55')
    assert.equal(await second.locator('.entry-favorite .session-title').textContent(), '工作助手')
    assert.equal(await second.locator('.upper-tabs .section-count').textContent(), '2')
    assert.equal(await second.getByRole('tab', { name: '收藏' }).getAttribute('aria-selected'), 'true')
    assert.equal(await second.locator('.bookmark-folder').count(), 2)
    assert.equal(
      await second
        .locator('.entry-favorite')
        .evaluate((el) => el.closest('.bookmark-block').style.getPropertyValue('--nest')),
      '1'
    )
    // A long tree retains the tab strip and auto-scrolls at the lower edge while dragging.
    await second.setViewportSize({ width: 260, height: 340 })
    for (let i = 0; i < 9; i++) {
      await second.getByRole('button', { name: '新建收藏目录' }).click()
      await second.getByRole('textbox', { name: '目录名称' }).fill('归档 ' + i)
      await second.keyboard.press('Enter')
    }
    const longList = second.locator('.fav-tree')
    await longList.evaluate((el) => (el.scrollTop = 0))
    const bounds = await longList.boundingBox()
    const firstFolder = await longList.locator('.bookmark-toggle').first().boundingBox()
    await second.mouse.move(firstFolder.x + 22, firstFolder.y + 10)
    await second.mouse.down()
    await second.mouse.move(bounds.x + 30, bounds.y + bounds.height - 6, { steps: 8 })
    await second.mouse.move(bounds.x + 32, bounds.y + bounds.height - 5)
    await second.waitForFunction(() => document.querySelector('.fav-tree').scrollTop > 0)
    await second.keyboard.press('Escape')
    await second.mouse.up()
    assert.equal(await second.locator('.bookmark-folder').count(), 11)
    await second.close()
    // Host/bridge diagnostics may contain the CLI arguments. Never show them.
    await page.locator('.fav-tree .row').first().click({ button: 'right' })
    await page.locator('.menu-item').filter({ hasText: '新建标签页' }).first().click()
    const menuIcons = page.locator('.agent-list .agent-icon')
    assert.deepEqual(await menuIcons.evaluateAll((nodes) => nodes.map((n) => n.dataset.agentIcon)), [
      'claude',
      'codex',
      'opencode',
      'pi',
      'cursor'
    ])
    assert.equal(await page.locator('.agent-list img.agent-icon').count(), 0)
    assert.deepEqual(await menuIcons.locator('text').allTextContents(), ['CL', 'CO', 'OP', 'PI', 'CU'])
    assert.equal(networkRequests, 0)
    if (process.env.SHOTS) {
      await page.mouse.move(1, 1)
      await page
        .locator('.popover')
        .first()
        .screenshot({ path: path.join(process.env.SHOTS, 'launch-agents.png') })
    }
    await page.locator('.agent-list .launch-main').first().click()
    await page.waitForSelector('.footer.error')
    assert.equal(await page.locator('.footer-text').textContent(), '未能确认 Agent 启动，请先检查工作区。')
    assert.equal((await page.locator('body').innerText()).includes('SYNTHETIC-PRIVATE-PROMPT'), false)
    assert.deepEqual(errors, [])
    console.log('Playwright interactions passed')
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
