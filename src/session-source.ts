import { execFile } from 'node:child_process'
import type { OrcaWorkerApi } from 'orca/worker'
import type { SessionOpenResult } from './protocol'
import { childEnv, findOrcaCli } from './catalog/run'
import {
  buildIndex,
  isRoomSeat,
  FLOATING_WORKSPACE_ID,
  type Agent,
  type Bot,
  type Chat,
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
}
type Cli = (args: string[]) => Promise<unknown>
export const runSessionCli: Cli = (args) =>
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

async function loadBot(bot: Roster, cli: Cli, warn: (issue: string) => void): Promise<Bot> {
  const server = bot.server?.on
  let unavailable = false
  const rows = await list<Summary>(
    cli(['bot', 'chats', '--bot', bot.id, '--all', '--environment', server ?? 'local']), 'chats',
    () => {
      unavailable = true
      warn(bot.name + ' 的会话列表不完整')
    }
  )
  // Keep the /clear root supplied by the CLI. Room seats have no room or
  // topic identifier in this list and must never open as private chats.
  const chats: Chat[] = []
  for (const row of rows) {
    if (!directChat(row.id)) continue
    chats.push({ chatId: row.id, title: row.title, closed: row.closed,
      origin: row.home ? 'home' : '', lastActiveAt: row.lastActivityAt })
  }
  return { ...bot, server, chats, unavailable }
}

function directChat(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,511}$/.test(id) &&
    !isRoomSeat(id)
}

type CliRoster = { bots: Roster[]; unreachable?: unknown[] }

// Both local and paired inventories use this same public roster. Keep only
// identifiers and display fields, never specialties or connector information.
async function readRoster(cli: Cli): Promise<CliRoster> {
  const reply = await cli(['bot', 'list', '--environment', 'local']) as CliRoster
  return {
    bots: reply.bots.flatMap(({ id, name, agent, paused, server }) => {
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,127}$/.test(id) || typeof name !== 'string') return []
      if (server && (typeof server.on !== 'string' || !server.on || /^[-\s]|[\x00-\x1f\x7f]/.test(server.on) || server.on === 'local')) return []
      return [{ id, name, agent, paused, ...(server ? { server: { on: server.on } } : {}) }]
    }),
    unreachable: reply.unreachable?.length ? [true] : []
  }
}

async function worktreeRows(cli: Cli, server: string, fail: () => void) {
  const request = cli(['worktree', 'ps', '--limit', '2000', '--environment', server])
  const rows = await list<Work>(request, 'worktrees', fail)
  const result = await request.catch(() => null) as { installationId?: string } | null
  // The same bot id can be stamped by another installation. Ignore a
  // foreign stamp even if its display name also matches a local bot.
  return rows.map(w => w.botOwner?.installationId && w.botOwner.installationId !== result?.installationId
    ? { ...w, botOwner: undefined, bot: undefined }
    : w)
}

// Agent lists can include hidden workspaces. Never infer extra projects from
// them, or combine same-id panes reported by different execution hosts.
function scopedRows(worktrees: Work[], agents: Agent[], terminals: Terminal[]) {
  const visible = new Map<string, Work>()
  const ambiguous = new Set<string>()
  for (const w of worktrees) {
    if (visible.has(w.worktreeId)) ambiguous.add(w.worktreeId)
    visible.set(w.worktreeId, w)
  }
  for (const id of ambiguous) visible.delete(id)
  const matches = (id: string, host?: string) => {
    if (id === FLOATING_WORKSPACE_ID) return !host || host === 'local'
    const w = visible.get(id)
    return w && (!host || host === (w.hostId ?? 'local'))
  }
  return {
    worktrees: [...visible.values()],
    agents: agents.filter(a => matches(a.worktreeId, a.hostId)),
    terminals: terminals.filter(t => matches(t.worktreeId, t.executionHostId))
  }
}

export async function localInventory(cli: Cli, roster = readRoster(cli)): Promise<Inventory> {
  const warnings = new Set<string>()
  let partial = false
  const missing =
    (name: string, counts = true) =>
    () => {
      warnings.add(name + '未完整返回')
      if (counts) partial = true
    }
  // worktree ps excludes Floating even on a complete page. agent list includes
  // it but can also include hidden workspaces, so only fill documented gaps.
  let incomplete = false
  const work = worktreeRows(cli, 'local', () => {
    incomplete = true
    missing('工作树状态')()
  })
  const agentList = list<Agent>(cli(['agent', 'list', '--environment', 'local']), 'agents', missing('Agent'))
  const terminalQuery = cli(['terminal', 'list', '--limit', '2000', '--include-visual-layouts', '--environment', 'local'])
  const [worktrees, allAgents, terminals, listed] = await Promise.all([
    work,
    agentList,
    list<Terminal>(terminalQuery, 'terminals', missing('终端')),
    list<Roster>(roster, 'bots', missing('本机 Bot', false))
  ])
  const complete = !incomplete && worktrees.length && worktrees.every(row => Array.isArray(row.agents))
  const agents = complete ? allAgents.filter(a => a.worktreeId === FLOATING_WORKSPACE_ID) : allAgents
  const result = await terminalQuery.catch(() => null) as { visualLayouts?: VisualLayout[] } | null
  const bots = await mapLimited(listed.filter(bot => !bot.server), b => loadBot(b, cli, issue => warnings.add(issue)))
  return { ...scopedRows(worktrees, agents, terminals), snapshots: [], bots, groups: [], partial, warnings: [...warnings],
    terminalGroups: terminalGroups(result?.visualLayouts) }
}

type VisualNode =
  | { type: 'split'; first: VisualNode; second: VisualNode }
  | { type: 'group'; groupId: string | null; tabs: { tabId: string }[] }
type VisualLayout = { worktreeId: string; root: VisualNode }

// Use only topology here. Navigation still requires a listed terminal handle.
function terminalGroups(layouts?: VisualLayout[]): Inventory['terminalGroups'] {
  if (!Array.isArray(layouts)) return []
  return layouts.flatMap(({ worktreeId, root }) => {
    const groups: NonNullable<Tabs['tabGroups']> = []
    const visit = (node: VisualNode, depth = 0) => {
      if (!node || depth > 64) return
      if (node.type === 'split') {
        visit(node.first, depth + 1)
        visit(node.second, depth + 1)
      } else if (node.type === 'group' && node.groupId && Array.isArray(node.tabs)) {
        groups.push({ id: node.groupId, tabOrder: node.tabs.map(tab => tab.tabId) })
      }
    }
    visit(root)
    return [{ worktree: worktreeId, tabGroups: groups }]
  })
}

// Public CLI roster also covers paired computers. Address servers exactly as that roster names them.
export async function otherHosts(cli: Cli = runSessionCli, listing = readRoster(cli)): Promise<Inventory[]> {
  const roster = await listing
  const servers = new Set(roster.bots.flatMap((b) => (b.server?.on ? [b.server.on] : [])))
  // A paired server can be renamed. Prefer its stable id when the selector resolves uniquely.
  const envs = servers.size
    ? await list<{ id: string; name: string }>(cli(['environment', 'list']), 'environments', () => {})
    : []
  const result: Inventory[] = await mapLimited([...servers], async (server) => {
    const matches = envs.filter(e => e.id === server || e.name === server)
    const selector = matches.length === 1 ? matches[0].id : undefined
    if (typeof selector !== 'string' || !selector || selector === 'local' || /^[-\s]|[\x00-\x1f\x7f]/.test(selector)) {
      return { server, worktrees: [], agents: [], terminals: [], bots: [], snapshots: [], groups: [],
        warnings: ['有配对主机不可达'], partial: true }
    }
    const hostId = 'runtime:' + encodeURIComponent(selector)
    const warnings = new Set<string>()
    const missing = () => warnings.add(server + ' 的会话状态不可用')
    const [bots, worktrees, agents, terminals] = await Promise.all([
      mapLimited(
        roster.bots.filter((b) => b.server?.on === server),
        (b) => loadBot({ ...b, hostId, server: { on: selector } }, cli, (issue) => warnings.add(issue))
      ),
      worktreeRows(cli, selector, missing),
      list<Agent>(cli(['agent', 'list', '--environment', selector]), 'agents', missing),
      list<Terminal>(cli(['terminal', 'list', '--environment', selector]), 'terminals', missing)
    ])
    return {
      server,
      selector,
      hostId,
      ...scopedRows(worktrees, agents, terminals),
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

type Host = OrcaWorkerApi['host']
type Current = () => boolean
// Poll observations only. A later click cancels pending work, never replays it.
async function waitForPick(current: Current, check: () => Promise<boolean>) {
  for (const ms of [0, 80, 160, 320, 500, 800]) {
    if (ms) await new Promise((resolve) => setTimeout(resolve, ms))
    if (!current()) return false
    if (await check()) return current()
  }
  return false
}

const cancelled = { opened: false as const, notice: '' }
const manual = { opened: false as const, notice: '请在 Orca 中手动选择此项。' }
async function workspaceShown(host: Host, id: string, worktree?: string) {
  const shown = (await host.call('workspace.readContext', {}))?.workspaceId
  return shown === id || (!!worktree && shown === worktree)
}

// A public workspace switch cannot select an arbitrary tab, room or split.
// Never report exact navigation just because the workspace opened.
async function showWorkspace(
  host: Host, id: string, current: Current, notice?: string, worktree?: string
): Promise<SessionOpenResult> {
  if (!id || id === FLOATING_WORKSPACE_ID) return manual
  if (!(await workspaceShown(host, id, worktree))) {
    if (!current()) return cancelled
    const result = await host.call('workspace.open', { workspaceId: id })
    if (!result?.opened || !(await waitForPick(current, () => workspaceShown(host, id, worktree))))
      return current() ? { opened: false, notice: 'Orca 尚未切到目标工作区，已停止定位对话。' } : cancelled
  }
  if (!current()) return cancelled
  return notice ? { opened: false, workspaceOpened: true, notice } : { opened: true }
}

const workspaceNotice = '已打开所属工作区，请在 Orca 中选择原对话、标签或窗格。'

export async function openTarget(
  target: Target,
  host: Host,
  cli: Cli = runSessionCli,
  current: Current = () => true
): Promise<SessionOpenResult> {
  if (!current()) return cancelled
  switch (target.kind) {
    case 'workspace':
      return showWorkspace(host, target.workspaceId, current)
    case 'room':
      return manual
    case 'tab':
      return target.workspaceId && target.worktree !== FLOATING_WORKSPACE_ID && !target.path
        ? showWorkspace(host, target.workspaceId, current, workspaceNotice, target.worktree)
        : manual
    case 'terminal': {
      if (!target.handle || target.handle.startsWith('-') || target.server?.startsWith('-')) return manual
      if (target.server) {
        const { focus } = await cli(['terminal', 'switch', '--terminal', target.handle, '--environment', target.server]) as {
          focus?: { handle?: string; navigated?: boolean }
        }
        if (!current()) return cancelled
        if (focus?.navigated !== true || focus.handle !== target.handle) throw new Error('Orca 未确认终端定位')
        return { opened: false, requested: true, notice: '已请求定位配对主机终端，请在 Orca 中核对窗格。' }
      }
      const result = await host.call('terminal.focus', { terminalId: target.handle })
      if (!current()) return cancelled
      if (result?.focused !== true) throw new Error('Orca 未确认终端定位')
      return { opened: true }
    }
    case 'chat':
      return target.workspaceId && target.worktree !== FLOATING_WORKSPACE_ID
        ? showWorkspace(host, target.workspaceId, current, workspaceNotice, target.worktree)
        : manual
    case 'bot': {
      const { bot, chatId, server } = target
      if (!bot || bot.startsWith('-') || !directChat(chatId) || server?.startsWith('-')) return manual
      const result = await cli([
        'bot', 'chats', 'open', chatId, '--bot', bot, '--focus', '--environment', server ?? 'local'
      ]) as { focused?: boolean; chatId?: string; sessionId?: string; opensRoom?: boolean }
      if (!current()) return cancelled
      if (result?.focused !== true) throw new Error('Orca 未确认 Bot 标签获得焦点')
      if (result.opensRoom || result.chatId !== chatId.replace(/^chat:/, '') ||
          typeof result.sessionId !== 'string' || !result.sessionId || isRoomSeat(result.sessionId))
        throw new Error('Orca 未返回对应的 Bot 对话')
      return { opened: false, requested: true, notice: '已请求打开机器人对话，请在 Orca 中确认选中的标签。' }
    }
  }
}

// Session refreshes and the optional row preview can overlap. Share only
// in-flight reads of the full agent response. Cache the inventory projection
// for 30 seconds without prompts, replies or terminal previews.
export function inventoryReader(run: Cli, now = Date.now) {
  let listing: Promise<unknown> | undefined
  const agents = () => listing ??= run(['agent', 'list', '--environment', 'local']).finally(() => { listing = undefined })
  const cache = new Map<string, { expires: number; result: Promise<unknown> }>()
  const read: Cli = args => {
    const local = args.at(-1) === 'local'
    const agent = args[0] === 'agent' && args[1] === 'list'
    const chats = args[0] === 'bot' && args[1] === 'chats' && args[2] === '--bot'
    if (!local || (!agent && !chats)) return run(args)
    const key = JSON.stringify(args)
    const at = now()
    for (const [id, entry] of cache) if (at >= entry.expires) cache.delete(id)
    const cached = cache.get(key)
    if (cached) return cached.result
    const result = (agent ? agents() : run(args)).then(value => {
      const data = value as { agents?: Agent[]; chats?: Summary[]; truncated?: boolean; totalCount?: number }
      const counts = { truncated: data.truncated, totalCount: data.totalCount }
      if (agent && Array.isArray(data.agents)) return { ...counts, agents: data.agents.map(
        ({ worktreeId, hostId, paneKey, kind, agent, orcaSessionId, title, state, workingMode, updatedAt }) =>
          ({ worktreeId, hostId, paneKey, kind, agent, orcaSessionId, title, state, workingMode, updatedAt })
      ) }
      if (chats && Array.isArray(data.chats)) return { ...counts, chats: data.chats.map(
        ({ id, title, lastActivityAt, home, closed }) => ({ id, title, lastActivityAt, home, closed })
      ) }
      throw Error('Orca CLI 未确认操作')
    })
    if (cache.size < 256) cache.set(key, { expires: at + 30_000, result })
    const invalidate = () => { if (cache.get(key)?.result === result) cache.delete(key) }
    void result.then(page => {
      if (page.truncated || Number(page.totalCount) > ('agents' in page ? page.agents : page.chats).length) invalidate()
    }, invalidate)
    return result
  }
  return { read, agents, clear: () => cache.clear() }
}

export function sessionService(host: OrcaWorkerApi['host'], cli: Cli = runSessionCli) {
  const inventory = inventoryReader(cli)
  let latestPick = 0
  let targets = new Map<string, Target>()
  let pending: Promise<SessionIndex> | null = null
  let remote: SessionIndex[] = []
  let remoteTargets = new Map<string, Target>()
  let roster: Promise<CliRoster> | undefined
  let remoteAt = 0
  let remoteUnavailable = false

  async function load() {
    const next = new Map<string, Target>()
    // The public roster includes paired hosts. Reuse it for both projections.
    const refreshHosts = !roster || Date.now() - remoteAt >= 30_000
    if (refreshHosts) roster = readRoster(cli)
    const reading = localInventory(inventory.read, roster)
    if (refreshHosts) {
      try {
        const paired = new Map<string, Target>()
        remote = (await otherHosts(cli, roster)).map(data => buildIndex(data, paired))
        remoteTargets = paired
        remoteUnavailable = false
      } catch {
        remote = []
        remoteTargets.clear()
        roster = undefined
        remoteUnavailable = true
      }
      remoteAt = Date.now()
    }
    const data = await reading
    const local = buildIndex(data, next)
    local.limited = true
    if (remoteUnavailable) local.warnings.push('配对主机 Bot 清单不可用')
    for (const [key, target] of remoteTargets) next.set(key, target)
    for (const extra of remote) {
      local.warnings.push(...extra.warnings)
      local.bots.push(...extra.bots)
      if (extra.folders) (local.folders ??= []).push(...extra.folders)
      local.threads.push(...extra.threads)
    }
    targets = next
    return local
  }

  return {
    agents: inventory.agents,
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
      const pick = ++latestPick
      if (!target) throw new Error('会话已变更，请刷新后重试')
      try {
        return await openTarget(target, host, cli, () => pick === latestPick)
      } finally {
        if (target.kind === 'bot') {
          inventory.clear()
          if (target.server) roster = undefined
        }
      }
    }
  }
}
