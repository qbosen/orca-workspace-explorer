import { execFile } from 'node:child_process'
import type { OrcaWorkerApi } from 'orca/worker'
import { callOrca, type OrcaCall } from './orca-connection'
import { createAvatarReader } from './avatars'
import { openFloatingThread } from './floating-thread'
import { platformFeatures } from './platform'
import { childEnv, findOrcaCli } from './catalog/run'
import {
  buildIndex,
  FLOATING_WORKSPACE_ID,
  paneSessionId,
  type Agent,
  type Bot,
  type BotFolder,
  type Chat,
  type Group,
  type Inventory,
  type SessionIndex,
  type Tabs,
  type Target,
  type Terminal,
  type Work
} from './sessions'

type Roster = {
  id: string
  hostId?: string
  name: string
  avatar?: string | null
  paused?: boolean
  agent?: string
  server?: { on: string }
}
type Summary = {
  id: string
  lastActivityAt?: number
  title?: string
  home?: boolean
  closed?: boolean
  unread?: boolean
}
type Cli = (args: string[]) => Promise<unknown>
const run: Cli = (args) =>
  new Promise((resolve, reject) => {
    const cli = findOrcaCli()
    if (!cli) return reject(new Error('Orca CLI 不可用'))
    execFile(
      cli,
      [...args, '--json'],
      { timeout: 8000, env: childEnv(), windowsHide: true, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout) => {
        if (!error) {
          try {
            const reply = JSON.parse(stdout)
            if (reply.ok && reply.result) return resolve(reply.result)
          } catch {
            /* Don't put CLI output, which can include messages, into an error. */
          }
        }
        reject(new Error('Orca CLI 未确认操作'))
      }
    )
  })

async function mapLimited<T, U>(rows: T[], project: (row: T) => Promise<U>): Promise<U[]> {
  const results: U[] = []
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(rows.length, 4) }, async () => {
      while (next < rows.length) {
        const index = next++
        results[index] = await project(rows[index])
      }
    })
  )
  return results
}

async function list<T>(read: Promise<unknown>, field: string, fail: () => void): Promise<T[]> {
  try {
    const answer = (await read) as Record<string, unknown>
    const rows = answer[field]
    if (Array.isArray(rows)) {
      if (answer.truncated || Number(answer.totalCount) > rows.length) fail()
      return rows
    }
  } catch {
    /* Each source degrades separately. */
  }
  fail()
  return []
}

async function loadBot(bot: Roster, rpc: OrcaCall, cli: Cli, warn: (issue: string) => void): Promise<Bot> {
  const server = bot.server?.on
  const params = { botId: bot.id }
  let unavailable = false
  const fail = () => {
    unavailable = true
    warn(bot.name + ' 的会话列表不完整')
  }
  const detail = async () => {
    if (server) return null
    try {
      const tree = (await rpc('bots.chatTree', params)) as Pick<Bot, 'chats' | 'workspaceChats' | 'workspaceChatsByHost'>
      if (Array.isArray(tree.chats)) return tree
    } catch {
      /* The CLI list below is also available on older versions. */
    }
    warn(bot.name + ' 的实时状态不可用')
    return null
  }
  const [tree, summaries] = await Promise.all([
    detail(),
    list<Summary>(
      server
        ? cli(['bot', 'chats', '--bot', bot.id, '--all', '--environment', server])
        : rpc('bots.chats', { ...params, all: true, excludeWorkers: true }),
      'chats',
      fail
    )
  ])
  const chats = new Map((tree?.chats ?? []).map((c) => [c.chatId, c]))
  for (const c of summaries) {
    const row = chats.get(c.id) ?? { chatId: c.id, title: c.title, closed: c.closed, origin: c.home ? 'home' : '' }
    if (row.unread === undefined && typeof c.unread === 'boolean') row.unread = c.unread
    if (c.lastActivityAt && c.lastActivityAt > (row.lastActiveAt ?? 0)) row.lastActiveAt = c.lastActivityAt
    chats.set(c.id, row)
  }
  const more = [...chats.values()].filter((c) => (c.runningTotal ?? 0) > (c.running?.length ?? 0))
  await mapLimited(more, async (c) => {
    try {
      const page = (await rpc('bots.chatTree', { ...params, chatId: c.chatId })) as { chats: Chat[] }
      const expanded = page.chats.find((row) => row.chatId === c.chatId)
      if (expanded && (expanded.running?.length ?? 0) >= (expanded.runningTotal ?? 0)) {
        chats.set(c.chatId, expanded)
        return
      }
    } catch {
      /* Keep the first page if this host cannot expand it. */
    }
    warn(bot.name + ' 的任务未全部返回')
  })
  return {
    ...bot, server, chats: [...chats.values()], workspaceChats: tree?.workspaceChats,
    workspaceChatsByHost: tree?.workspaceChatsByHost, unavailable
  }
}

// Agent inventory includes Floating and hidden workspaces omitted by ordinary
// worktree.ps. Keep only missing local chat metadata, never prompts or replies.
// Reuse the panel's existing refresh cycle. No extra timer or per-workspace queries.
export function createAgentSupplement(now = Date.now) {
  let next = 0
  let rows: Agent[] = []
  let incomplete = false
  return async (rpc: OrcaCall, work: Work[], snapshots: Tabs[], warn: () => void) => {
    const due = now() >= next
    if (!due && !rows.length) {
      if (incomplete) warn()
      return []
    }
    const listed = new Set(work.map(w => w.worktreeId))
    const known = new Map(snapshots.filter(f => !listed.has(f.worktree)).map(frame =>
      [frame.worktree, new Set(frame.tabs.map(t => t.sessionId).filter(Boolean))]))
    const missing = (a: Agent) => {
      const tabs = known.get(a.worktreeId)
      const current = a.paneKey && paneSessionId(a.paneKey)
      return !!a.orcaSessionId && !listed.has(a.worktreeId) && (a.worktreeId === FLOATING_WORKSPACE_ID || tabs) &&
        !tabs?.has(a.orcaSessionId) && !(current && tabs?.has(current))
    }
    if (due) {
      incomplete = false
      const agents = await list<Agent>(rpc('agent.list', {}), 'agents', () => { incomplete = true })
      rows = agents.filter(a =>
        a.kind === 'chat' && (!a.hostId || a.hostId === 'local') && missing(a)
      ).map(({ worktreeId, paneKey, orcaSessionId, kind, title, agent, state, updatedAt }) =>
        ({ worktreeId, paneKey, orcaSessionId, kind, title, agent, state, updatedAt }))
      next = now() + 60_000
    }
    if (incomplete) warn()
    if (!due) rows = rows.filter(missing)
    return rows
  }
}

export async function localInventory(
  rpc: OrcaCall = callOrca,
  supplement?: ReturnType<typeof createAgentSupplement>
): Promise<Inventory> {
  const warnings = new Set<string>()
  let partial = false
  const missing =
    (name: string, counts = true) =>
    () => {
      warnings.add(name + '未完整返回')
      if (counts) partial = true
    }
  const listing = rpc('bots.list', {})
  // Prefer worktree.ps for visible workspaces. Older or incomplete hosts
  // still get the independent inventory on the same refresh.
  let incomplete = false
  const work = list<Work>(rpc('worktree.ps', { limit: 2000 }), 'worktrees', () => {
    incomplete = true
    missing('工作树状态')()
  })
  const frames = list<Tabs>(rpc('session.tabs.listAll', {}), 'snapshots', missing('标签与分屏'))
  const fallback = work.then(async rows => {
    if (incomplete || !rows.length || rows.some(row => !Array.isArray(row.agents)))
      return list<Agent>(rpc('agent.list', {}), 'agents', missing('Agent'))
    return supplement ? supplement(rpc, rows, await frames, missing('Agent', false)) : []
  })
  const [worktrees, agents, snapshots, terminals, roster, groups] = await Promise.all([
    work,
    fallback,
    frames,
    list<Terminal>(rpc('terminal.list', { limit: 2000 }), 'terminals', missing('终端')),
    list<Roster>(listing, 'bots', missing('本机 Bot', false)),
    list<Group>(rpc('bots.groups.list', {}), 'groups', missing('群聊', false))
  ])
  const bots = await mapLimited(roster, (b) => loadBot(b, rpc, run, (issue) => warnings.add(issue)))
  const layout = (await listing.catch(() => null)) as { botSidebarFolders?: { folders?: BotFolder[] } } | null
  const mirror = layout?.botSidebarFolders?.folders
  const folders = Array.isArray(mirror)
    ? mirror.flatMap((f) => {
        if (typeof f?.id !== 'string' || typeof f.name !== 'string' || !Array.isArray(f.keys)) return []
        return [{ id: f.id, name: f.name, folded: !!f.folded, keys: f.keys.filter((k) => typeof k === 'string') }]
      })
    : []
  return { worktrees, agents, snapshots, terminals, bots, groups, folders, partial, warnings: [...warnings] }
}

// Public CLI roster also covers paired computers. Address servers exactly as that roster names them.
export async function otherHosts(cli: Cli = run): Promise<Inventory[]> {
  const roster = (await cli(['bot', 'list', '--environment', 'local'])) as { bots: Roster[]; unreachable?: unknown[] }
  const servers = new Set(roster.bots.flatMap((b) => (b.server?.on ? [b.server.on] : [])))
  // The CLI roster uses a selector, while the native sidebar keys paired entries by environment id.
  const envs = servers.size
    ? await list<{ id: string; name: string }>(cli(['environment', 'list']), 'environments', () => {})
    : []
  const result = await mapLimited([...servers], async (server) => {
    const named = envs.filter((e) => e.name === server)
    const env = envs.find((e) => e.id === server) ?? (named.length === 1 ? named[0] : null)
    const hostId = env ? 'runtime:' + encodeURIComponent(env.id) : undefined
    const warnings = new Set<string>()
    const missing = () => warnings.add(server + ' 的会话状态不可用')
    const [bots, worktrees, agents, terminals] = await Promise.all([
      mapLimited(
        roster.bots.filter((b) => b.server?.on === server),
        (b) => loadBot({ ...b, hostId }, callOrca, cli, (issue) => warnings.add(issue))
      ),
      list<Work>(cli(['worktree', 'ps', '--limit', '2000', '--environment', server]), 'worktrees', missing),
      list<Agent>(cli(['agent', 'list', '--environment', server]), 'agents', missing),
      list<Terminal>(cli(['terminal', 'list', '--environment', server]), 'terminals', missing)
    ])
    return {
      server,
      worktrees,
      agents,
      terminals,
      bots,
      snapshots: [],
      groups: [],
      warnings: [...warnings],
      partial: true
    }
  })
  if (roster.unreachable?.length)
    result.push({
      server: '',
      worktrees: [],
      agents: [],
      terminals: [],
      bots: [],
      snapshots: [],
      groups: [],
      warnings: ['有配对主机不可达'],
      partial: true
    })
  return result
}

async function readFrame(rpc: OrcaCall, worktree: string) {
  const { snapshots } = (await rpc('session.tabs.listAll', {})) as { snapshots: Tabs[] }
  return snapshots.find((frame) => frame.worktree === worktree)
}

async function revealChat(host: Host, rpc: OrcaCall, target: Extract<Target, { kind: 'chat' }>, current: Current) {
  const { sessionId, worktree, workspaceId } = target
  const result = (await rpc('agentSession.reveal', { sessionId })) as {
    ok: boolean
    workspaceId?: string
    sessionId?: string
  }
  if (!result?.ok) throw new Error('原会话已不可用')
  if (result.sessionId !== sessionId || (worktree && result.workspaceId !== worktree))
    throw new Error('Orca 返回的会话或工作区与目标不符，请刷新后重试。')
  if (result.workspaceId === FLOATING_WORKSPACE_ID)
    return { opened: false as const, notice: '已找到会话，请在原生 Threads 中选择对话。' }
  // Reveal republishes a missing tab. Wait for its real slot before asking the
  // owning workspace to select it. Never infer a tab ID from the session ID.
  if (worktree && workspaceId) {
    let tabId: string | undefined
    const listed = await waitForPick(current, async () => {
      const frame = await readFrame(rpc, worktree)
      tabId = frame?.tabs.find((t) => t.type === 'agent-session' && t.sessionId === sessionId)?.id
      return !!tabId
    })
    if (listed && tabId) return openProjectChat(host, rpc, { worktree, workspaceId, sessionId, tabId }, current)
  }
  return { opened: false as const, notice: current() ? '已请求恢复会话，尚未确认原工作区的标签。' : '' }
}

type Host = OrcaWorkerApi['host']
type Current = () => boolean
type ChatLocation = { worktree: string; workspaceId: string; sessionId: string; tabId?: string }

async function chatLocation(rpc: OrcaCall, at: ChatLocation) {
  const frame = await readFrame(rpc, at.worktree)
  const tab = frame?.tabs.find(
    (t) => t.type === 'agent-session' && t.sessionId === at.sessionId && (!at.tabId || t.id === at.tabId)
  )
  if (!tab || !frame) return 'gone'
  return frame.activeTabId === tab.id && tab.isActive !== false ? 'selected' : 'background'
}

async function workspaceShown(host: Host, at: Pick<ChatLocation, 'workspaceId' | 'worktree'>) {
  const id = (await host.call('workspace.readContext', {}))?.workspaceId
  return id === at.workspaceId || id === at.worktree
}

// Renderer navigation and the saved workspace selection are asynchronous. Only
// poll observations. A newer click cancels the old request before it can focus a tab.
async function waitForPick(current: Current, check: () => Promise<boolean>) {
  for (const ms of [0, 80, 160, 320, 500, 800]) {
    if (ms) await new Promise((resolve) => setTimeout(resolve, ms))
    if (!current()) return false
    if (await check()) return current()
  }
  return false
}

async function confirmChat(host: Host, rpc: OrcaCall, at: ChatLocation, current: Current) {
  const shown = await waitForPick(
    current,
    async () => (await workspaceShown(host, at)) && (await chatLocation(rpc, at)) === 'selected'
  )
  if (shown) return { opened: true as const }
  return { opened: false as const, notice: current() ? 'Orca 尚未确认目标工作区和对话已选中。' : '' }
}

// A chat linked to a bot's project belongs to that workspace, not to the bot's
// Home. Orca drops ordinary tab focus notifications sent to a background workspace.
async function openProjectChat(host: Host, rpc: OrcaCall, at: ChatLocation & { tabId: string }, current: Current) {
  const checkTab = async () => {
    if ((await chatLocation(rpc, at)) === 'gone') throw new Error('原对话标签已关闭或变更，请刷新后重试。')
  }
  await checkTab()
  if (!(await workspaceShown(host, at))) {
    if (!current()) return { opened: false as const, notice: '' }
    const result = await host.call('workspace.open', { workspaceId: at.workspaceId })
    if (!result?.opened || !(await waitForPick(current, () => workspaceShown(host, at)))) {
      return { opened: false as const, notice: current() ? 'Orca 尚未切到目标工作区，已停止定位对话。' : '' }
    }
    await checkTab()
  }
  if (!current()) return { opened: false as const, notice: '' }
  const reply = (await rpc('session.tabs.activate', {
    worktree: 'id:' + at.worktree,
    tabId: at.tabId,
    navigation: 'host'
  })) as Tabs
  if (
    reply?.worktree !== at.worktree ||
    !reply.tabs?.some((t) => t.id === at.tabId && t.type === 'agent-session' && t.sessionId === at.sessionId)
  ) {
    throw new Error('Orca 未确认原对话标签')
  }
  return confirmChat(host, rpc, at, current)
}

export async function openTarget(
  target: Target,
  host: OrcaWorkerApi['host'],
  rpc: OrcaCall = callOrca,
  cli: Cli = run,
  useThreads = false,
  current: Current = () => true,
  stillAllowed: () => Promise<boolean> = async () => true
) {
  switch (target.kind) {
    case 'workspace':
      if (!(await host.call('workspace.open', { workspaceId: target.workspaceId }))?.opened)
        throw new Error('Orca 未确认打开工作区。')
      break
    case 'tab': {
      const { worktree, tabId, leafId } = target
      // listAll gives a raw key, but the synthetic Floating workspace has no
      // project selector. Only encode the request. The reply and index use raw IDs.
      const floating = worktree === FLOATING_WORKSPACE_ID
      if (floating && target.sessionId) {
        if (!useThreads)
          return { opened: false as const, notice: 'Floating 原生定位未启用。', askThreads: true as const }
        return openFloatingThread(rpc, cli, target.sessionId, tabId, current, stillAllowed)
      }
      if (!floating && target.sessionId && target.workspaceId)
        return openProjectChat(
          host,
          rpc,
          { worktree, tabId, sessionId: target.sessionId, workspaceId: target.workspaceId },
          current
        )
      const result = (await rpc('session.tabs.activate', {
        worktree: floating ? 'id:' + worktree : worktree,
        tabId,
        ...(leafId ? { leafId } : {}),
        navigation: 'host'
      })) as Tabs
      const matched = result?.tabs?.find((tab) => tab.id === tabId && (!leafId || tab.leafId === leafId))
      if (
        result?.worktree !== worktree ||
        !matched ||
        (target.sessionId && (matched.type !== 'agent-session' || matched.sessionId !== target.sessionId))
      ) {
        throw new Error('Orca 未确认标签切换')
      }
      // A returned list can still have the previous tab or another split leaf active.
      const selected = (frame?: Tabs) => {
        const tab = frame?.tabs.find((t) => t.id === tabId && (!leafId || t.leafId === leafId))
        if (!frame || !tab || tab.isActive === false) return false
        if (target.sessionId && tab.sessionId !== target.sessionId) return false
        return (
          frame.activeTabId === tabId ||
          (!!leafId && tab.isActive === true && !!tab.parentTabId && frame.activeTabId === tab.parentTabId)
        )
      }
      let initial: Tabs | undefined = result
      const confirmed = await waitForPick(current, async () => {
        const frame = initial
        initial = undefined
        if (target.workspaceId && !(await workspaceShown(host, { workspaceId: target.workspaceId, worktree })))
          return false
        return selected(frame ?? (await readFrame(rpc, worktree)))
      })
      if (!confirmed) {
        return { opened: false as const, notice: current() ? 'Orca 尚未确认选中原标签或分屏。' : '' }
      }
      break
    }
    case 'terminal': {
      const focused = target.server
        ? (
            (await cli(['terminal', 'switch', '--terminal', target.handle, '--environment', target.server])) as {
              focus?: { navigated?: boolean }
            }
          ).focus?.navigated
        : (await host.call('terminal.focus', { terminalId: target.handle })).focused
      if (!focused) throw new Error('Orca 未确认终端定位')
      break
    }
    case 'chat':
      return revealChat(host, rpc, target, current)
    case 'bot': {
      const result = (
        target.server
          ? await cli([
              'bot',
              'chats',
              'open',
              target.chatId,
              '--bot',
              target.bot,
              '--focus',
              '--environment',
              target.server
            ])
          : await rpc('bots.chats.open', { bot: target.bot, chatId: target.chatId, focus: true })
      ) as { focused?: boolean; chatId?: string; sessionId?: string; opensRoom?: boolean }
      if (!result?.focused) throw new Error('Orca 未确认 Bot 标签获得焦点')
      if (!target.server && target.home && !result.opensRoom) {
        if (result.chatId !== target.chatId.replace(/^chat:/, '') || !result.sessionId)
          throw new Error('Orca 未返回对应的 Bot 对话')
        return confirmChat(
          host,
          rpc,
          { worktree: target.home, workspaceId: target.home, sessionId: result.sessionId },
          current
        )
      }
      break
    }
    case 'room': {
      // Same room id reuses an existing room tab. No transcript access or send action.
      const result = (await rpc('layout.apply', {
        command: {
          type: 'openRoomTab',
          workspace: target.workspace,
          botGroupId: target.room,
          tabId: crypto.randomUUID()
        }
      })) as { ok: boolean; result?: { tabId?: string } }
      if (!result.ok || !result.result?.tabId) throw new Error('Orca 未能打开群聊标签')
      if (!current()) return { opened: false as const, notice: '' }
      if (!(await host.call('workspace.open', { workspaceId: target.workspace }))?.opened)
        throw new Error('Orca 未确认打开工作区。')
      break
    }
  }
  return { opened: true as const }
}

export function sessionService(host: OrcaWorkerApi['host'], allowed: () => Promise<boolean>) {
  const avatars = createAvatarReader(callOrca)
  const supplement = createAgentSupplement()
  let latestPick = 0
  let switching: string | null = null
  let targets = new Map<string, Target>()
  let pending: Promise<SessionIndex> | null = null
  let remote: Inventory[] = []
  let remoteAt = 0
  let remoteUnavailable = false
  async function load() {
    const next = new Map<string, Target>()
    const reading = localInventory(callOrca, supplement)
    if (Date.now() - remoteAt >= 30_000) {
      try {
        remote = await otherHosts()
        remoteUnavailable = false
      } catch {
        remote = []
        remoteUnavailable = true
      }
      remoteAt = Date.now()
    }
    const local = buildIndex(await reading, next)
    avatars.update(local.bots)
    if (remoteUnavailable) local.warnings.push('配对主机 Bot 清单不可用')
    for (const source of remote) {
      const extra = buildIndex(source, next)
      local.warnings.push(...extra.warnings)
      local.bots.push(...extra.bots)
      local.threads.push(...extra.threads)
    }
    targets = next
    return local
  }
  return {
    avatar: avatars.read,
    cancelPendingPick: () => {
      const pick = ++latestPick
      return () => pick === latestPick
    },
    load: () =>
      (pending ??= load().finally(() => {
        pending = null
      })),
    open: async (key: string) => {
      const target = targets.get(key)
      // A duplicate Floating click must not invalidate the locate already in progress.
      if (target && switching === key) return { opened: false as const, notice: '' }
      const pick = ++latestPick
      if (!target) throw new Error('会话已变更，请刷新后重试')
      if (!platformFeatures.floatingThreads && (target.kind === 'tab' || target.kind === 'chat') &&
          target.worktree === FLOATING_WORKSPACE_ID && target.sessionId)
        return { opened: false as const, notice: '当前平台请从 Orca 原生 Threads 进入浮动对话。' }
      if (target.kind !== 'tab' || target.worktree !== FLOATING_WORKSPACE_ID || !target.sessionId)
        return openTarget(target, host, callOrca, run, false, () => pick === latestPick)
      if (switching) return { opened: false as const, notice: '正在定位浮动对话。' }
      switching = key
      try {
        return await openTarget(target, host, callOrca, run, await allowed(), () => pick === latestPick, allowed)
      } finally {
        switching = null
      }
    }
  }
}
