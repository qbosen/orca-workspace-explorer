// Synthetic data only. Bundle the actual panel, worker registrations and session service.
// The worker has no real process, filesystem, network, Orca client or CLI in this VM.
const assert = require('node:assert/strict')
const { webcrypto } = require('node:crypto')
const path = require('node:path')
const vm = require('node:vm')
const esbuild = require('esbuild')
const { chromium } = require('playwright')
const root = path.resolve(__dirname, '..')

// Supply the JSON responses from which the worker builds its own index and target map.
function withCatalog(fixture) {
  const { inventory: data } = fixture
  return {
    ...fixture,
    async host(method, params) {
      if (method === 'project.list') return fixture.projectList ? fixture.projectList() : { projects: data.projects || [] }
      if (method === 'workspace.list') return { workspaces: data.workspaces || [] }
      return fixture.host(method, params)
    },
    async rpc(method, params) {
      switch (method) {
        case 'worktree.ps':
          return { worktrees: data.worktrees }
        case 'agent.list':
          return { agents: data.agents }
        case 'terminal.list':
          return { terminals: data.terminals }
        case 'session.tabs.listAll':
          return { snapshots: data.snapshots }
        case 'bots.list':
          return { bots: data.bots, botSidebarFolders: { folders: data.folders || [] } }
        case 'bots.groups.list':
          return { groups: data.groups }
        case 'bots.chatTree':
          return data.bots.find((b) => b.id === params.botId)
        case 'bots.chats':
          return { chats: [] }
        default:
          return fixture.rpc(method, params)
      }
    },
    cli:
      fixture.cli ??
      (async (args) => {
        assert.deepEqual(args, ['bot', 'list', '--environment', 'local'])
        return { bots: [] }
      })
  }
}
async function mountPanel(browser, input, width = 360) {
  const fixture = withCatalog(input)
  const page = await browser.newPage({ viewport: { width, height: 810 }, offline: true })
  page.setDefaultTimeout(3500)
  const errors = []
  const unexpected = (name) => {
    errors.push('Unexpected boundary: ' + name)
    throw new Error(errors.at(-1))
  }
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(/^https?:/, (route) => {
    errors.push('External page request')
    return route.abort()
  })
  const store = structuredClone(fixture.settings || {})
  const source = input.source ?? root
  const handlers = new Map()
  const responses = new Map()
  const calls = []
  const imports = {
    'node:os': { homedir: () => '/test' },
    'node:child_process': {
      execFile(file, args, opts, done) {
        assert.equal(file, 'test-cli')
        if (fixture.platform === 'win32') assert.equal(opts.windowsHide, true)
        assert.equal(args.at(-1), '--json')
        Promise.resolve()
          .then(() => fixture.cli([...args.slice(0, -1)]))
          .then(
            (result) => done(null, JSON.stringify({ ok: true, result })),
            (error) => done(error, '')
          )
      }
    },
    './config-backup': {
      createBackup:
        fixture.backup ??
        ((storage) => ({
          write: (key, value) => storage.set(key, value),
          prepare: async () => ({ restored: 0 }),
          save: async () => ({ saved: true })
        }))
    },
    './catalog/run': { childEnv: () => ({}), findOrcaCli: () => 'test-cli' },
    './orca-connection': {
      callOrca: async (method, params) => structuredClone(await fixture.rpc(method, structuredClone(params)))
    },
    './worktree': {
      setWorkspaceUnread: (id, unread) => fixture.effect('unread', id, unread),
      deleteWorkspace: (id, force) => fixture.effect('delete', id, force)
    },
    './agents': { fetchInstalledAgents: fixture.installed ?? (async () => [{ id: 'pi', name: 'Pi' }]) },
    './appearance': { createLooksCache: () => () => fixture.looks ?? new Map() },
    './apptheme': { readSidebarLooks: fixture.sidebar ?? (() => ({ dark: null, light: null })) },
    './demo': { demoConfig: () => null, isDemoMode: () => false },
    './newworktree': { openNewWorktreeDialog: async ready => {
      if (!await ready()) throw Error('未确认目标工作区，未发送快捷键。')
      return fixture.effect('dialog')
    } },
    './launch': { launchAgent: (args) => fixture.effect('launch', structuredClone(args)) },
    './pluginfont': { readFontFace: () => null },
    './titles': { fetchCliAgents: async () => null, titleOf: (agents) => agents[0]?.title },
    './catalog/catalogs': { createCatalogs: () => ({ get: (agent) => fixture.models(agent) }) }
  }
  if (fixture.catalogCli) {
    // Exercise the real selector, argument builder and catalog cache. execFile
    // still terminates in the synthetic CLI above.
    delete imports['./agents']
    delete imports['./catalog/catalogs']
    delete imports['./worktree']
    imports['./run'] = imports['./catalog/run']
  }
  const code = await esbuild.build({
    absWorkingDir: source,
    entryPoints: ['src/worker.ts'],
    bundle: true,
    platform: 'node',
    write: false,
    format: 'cjs',
    plugins: [
      {
        name: 'isolate',
        setup(build) {
          build.onResolve({ filter: /.*/ }, ({ path: request }) =>
            Object.hasOwn(imports, request) ? { path: request, external: true } : null
          )
        }
      }
    ]
  })
  const mod = { exports: {} }
  vm.runInNewContext(
    code.outputFiles[0].text,
    {
      module: mod,
      crypto: webcrypto,
      Buffer,
      setTimeout,
      clearTimeout,
      process: { env: {}, platform: fixture.platform ?? 'darwin' },
      require: (name) => imports[name] ?? unexpected(name)
    },
    { filename: 'worker.bundle.cjs' }
  )
  mod.exports.default({
    host: { call: async (name, args) => structuredClone(await fixture.host(name, structuredClone(args))) },
    storage: {
      keys: async () => Object.keys(store),
      get: async (key) => store[key] ?? null,
      set: async (key, value) => {
        store[key] = structuredClone(value)
        await page.evaluate(
          ([k, v]) => {
            settings[k] = v
          },
          [key, store[key]]
        )
      }
    },
    panels: {
      handle: (name, handle) => {
        assert.ok(!handlers.has(name))
        handlers.set(name, handle)
      }
    }
  })
  await page.exposeFunction('persist', (key, value) => {
    if (value == null) delete store[key]
    else store[key] = value
  })
  await page.exposeFunction('request', async (name, args) => {
    calls.push([name, args])
    if (!handlers.has(name)) return unexpected(name)
    if (name === 'sessions.load' && fixture.loadSessions) return fixture.loadSessions()
    const response = await handlers.get(name)(args ?? {})
    responses.set(name, response)
    return structuredClone(response)
  })
  await page.setContent('<!doctype html><html><body></body></html>')
  await page.evaluate(([initial,locale]) => {
    window.events = {}
    window.done = {}
    window.settings = initial
    window.orca = {
      locale,
      storage: {
        get: async (k) => settings[k] ?? null,
        set: async (k, v) => {
          settings[k] = v
          await persist(k, v)
        },
        delete: async (k) => {
          delete settings[k]
          await persist(k, null)
        }
      },
      on: (name, fn) => {
        events[name] = fn
      },
      plugin: {
        on: (name, fn) => {
          events[name] = fn
          return {
            dispose() {
              delete events[name]
            }
          }
        },
        request: async (name, args) => {
          try {
            return await request(name, args)
          } finally {
            done[name] = (done[name] ?? 0) + 1
          }
        }
      }
    }
  }, [store,fixture.locale ?? 'zh-CN'])
  const panel = esbuild.buildSync({
    absWorkingDir: source,
    entryPoints: ['src/panel/main.ts'],
    bundle: true,
    write: false,
    platform: 'browser'
  })
  await page.addScriptTag({ content: panel.outputFiles[0].text })
  await page.waitForFunction(waitForChats => done['tree.load'] && (!waitForChats || done['sessions.load']), !fixture.loadSessions)
  assert.deepEqual(errors, [])
  // Await the handler, including the worker's selection checks, rather than a fixed delay.
  async function invoke(name, act) {
    const count = await page.evaluate((n) => done[n] ?? 0, name)
    await act()
    await page.waitForFunction(([n, before]) => done[n] > before, [name, count])
    assert.equal(await page.evaluate((n) => done[n], name), count + 1, name + ' sent more than once')
    assert.deepEqual(errors, [])
  }
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
  const row = (text, scope = page.locator('.session-list')) =>
    scope
      .locator('.session-line')
      .filter({ has: page.locator('.session-title').and(page.getByText(text, { exact: true })) })
  return {
    page,
    store,
    calls,
    responses,
    invoke,
    button,
    row,
    emit: (name, event) => page.evaluate(([n, e]) => events[n](e), [name, event]),
    open: (control) => invoke('sessions.open', () => control.click()),
    async close() {
      await page.close()
      assert.deepEqual(errors, [])
    }
  }
}

async function withBrowser(run) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    await run(browser)
  } finally {
    await browser.close()
  }
}
// Exercise the same entry point as a user on narrow panels and on older single-row builds.
async function selectConversationTab(page, name) {
  const pick = scope => page.locator(scope).getByRole('button', { name, exact: true })
  if (await pick('.session-nav').isVisible()) return pick('.session-nav').click()
  for (const more of await page.locator('.conversation-more:visible').all()) {
    await more.click()
    if (await pick('.conversation-overflow').isVisible()) return pick('.conversation-overflow').click()
    await page.keyboard.press('Escape')
  }
  assert.fail('No conversation tab named ' + name)
}

module.exports = { mountPanel, withBrowser, selectConversationTab }
