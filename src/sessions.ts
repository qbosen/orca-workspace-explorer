// Only metadata needed to draw or locate a session crosses this boundary. Never return RPC records.
import { agentLabel } from './panel/agents'

export type Status =
  | 'working'
  | 'waiting'
  | 'blocked'
  | 'monitoring'
  | 'idle'
  | 'done'
  | 'closed'
  | 'failed'
  | 'stopped'
  | 'unknown'
  | 'unconfirmed'
  | 'connected'
  | 'disconnected'
export type Item = {
  key: string
  label: string
  /** Only generated placeholders may be translated. Never translate native titles. */
  placeholder?: true
  paused?: true
  unavailable?: true
  kind: 'chat' | 'terminal' | 'agent' | 'pane' | 'tab' | 'bot' | 'group' | 'workspace'
  detail?: string
  state?: Status
  /** Only an explicit unread signal for this session, never the workspace flag. */
  unread?: boolean
  count?: { running: number; total: number; uncertain?: true }
  children?: Item[]
  open?: string
  navigation?: 'workspace' | 'group' | 'manual' | 'file'
  at?: number
  threadKey?: string
  floating?: boolean
  /** Orca's sidebar verdict is separate from the count of running sessions. */
  sidebarStatus?: SidebarStatus
  sidebarId?: string
  avatar?: string
  botKey?: string
  botConflict?: true
  agentId?: string
  server?: string
}
export type BotFolder = { id: string; name: string; keys: string[]; folded: boolean }
export type SessionIndex = {
  limited?: true
  workspaces: Record<string, Item>
  bots: Item[]
  groups: Item[]
  threads: Item[]
  folders?: BotFolder[]
  warnings: string[]
  partial: boolean
}

export const FLOATING_WORKSPACE_ID = 'global-floating-terminal'

export type Target =
  | { kind: 'tab'; worktree: string; tabId: string; leafId?: string; sessionId?: string; workspaceId?: string; path?: string }
  | { kind: 'chat'; sessionId: string; worktree?: string; workspaceId?: string }
  | { kind: 'terminal'; handle: string; server?: string }
  | { kind: 'bot'; bot: string; chatId: string; server?: string; home?: string }
  | { kind: 'room'; workspace: string; room: string }
  | { kind: 'workspace'; workspaceId: string }

type Child = {
  id: string
  name?: string
  description?: string
  agentType?: string
  kind?: string
  state?: string
  membership?: string
  outcome?: string
  parentChildWorkId?: string
}
type Activity = {
  activity?: { listed: boolean; title?: string; status?: string; childOf?: string; unread?: boolean }
  updatedAt?: number
  state?: string
  workingMode?: string
  mainAgent?: { state?: string; outcome?: string }
  interrupted?: boolean
  children?: Child[]
  subagents?: Child[]
  subagentObservation?: string
  restoredUnconfirmed?: boolean
}
export type Agent = Activity & {
  worktreeId: string
  hostId?: string
  paneKey?: string
  orcaSessionId?: string | null
  kind?: string
  agent?: string
  agentType?: string
  title?: string
  conversationName?: string
  displayName?: string
  taskTitle?: string
  structuredHostOwned?: boolean
  parentPaneKey?: string
}
const sidebarStates = [
  'active',
  'inactive',
  'working',
  'monitoring',
  'permission',
  'done',
  'failed',
  'interrupted',
  'unconfirmed'
] as const
type SidebarStatus = (typeof sidebarStates)[number]
export type Work = {
  sidebarStatus?: string
  worktreeId: string
  identity?: { key: string }
  displayName?: string
  repo?: string
  branch?: string
  bot?: string
  botHome?: boolean
  botOwner?: { botId: string; installationId?: string; released?: boolean; originChatSessionId?: string }
  agents?: Agent[]
  hostId?: string
  isArchived?: boolean
  orchestrationProvenance?: unknown
}
export type Tab = {
  id: string
  type: string
  relativePath?: string
  mode?: string
  isUntitled?: boolean
  title?: string
  sessionId?: string
  agent?: string
  chatStatus?: Activity
  isActive?: boolean
  parentTabId?: string
  leafId?: string
  terminal?: string
  customTitle?: string
}
export type Tabs = {
  worktree: string
  activeTabId?: string | null
  tabs: Tab[]
  tabGroups?: { id: string; tabOrder: string[] }[]
}
export type Terminal = {
  worktreeId: string
  handle: string
  executionHostId?: string
  tabId?: string
  leafId?: string
  title?: string
  paneTitle?: string
  connected?: boolean
  agentIdentity?: string
}
type Worker = {
  key: string
  title: string
  agent?: string
  worktreeId?: string
  paneKey?: string
  host?: string
  state?: string
  waitsOnBackground?: boolean
  idle?: boolean
}
export type Chat = {
  chatId: string
  unread?: boolean
  title?: string
  live?: string
  liveSessionId?: string
  lastActiveAt?: number
  closed?: boolean
  origin?: string
  running?: Worker[]
  runningTotal?: number
  run?: { worktreeId?: string; paneKey?: string }
}
export type Bot = {
  avatar?: string | null
  id: string
  name: string
  agent?: string
  folderWorkspaceId?: string
  hostId?: string
  paused?: boolean
  server?: string
  chats: Chat[]
  workspaceChats?: Record<string, string>
  unavailable?: boolean
}
type Member = { botId: string; sessionId: string }
type Room = { id: string; title?: string; members: Member[] }
export type Group = Room & {
  name: string
  folderWorkspaceId: string
  threads?: Room[]
  remoteMembers?: { botId: string; name: string; chatSessionId: string; computer: string }[]
}
export type Inventory = {
  worktrees: Work[]
  agents: Agent[]
  snapshots: Tabs[]
  terminals: Terminal[]
  bots: Bot[]
  groups: Group[]
  folders?: BotFolder[]
  warnings: string[]
  partial: boolean
  server?: string
  hostId?: string
  selector?: string
  terminalGroups?: Pick<Tabs, 'worktree' | 'tabGroups'>[]
}

function status(value?: Activity): Status {
  if (!value || value.restoredUnconfirmed) return 'unknown'
  // The native Agents list resolves attention, stale evidence and the lead's
  // verdict. An unrecognized verdict must not turn a raw heartbeat into work.
  if (value.activity?.listed) {
    switch (value.activity.status) {
      case 'working':
      case 'monitoring':
      case 'waiting':
      case 'blocked':
      case 'done':
      case 'failed':
      case 'idle':
      case 'unconfirmed':
        return value.activity.status
      case 'permission':
        return 'blocked'
      case 'interrupted':
        return 'stopped'
      default:
        return 'unknown'
    }
  }
  const lead = value.mainAgent
  const outcome = lead?.state === 'done' ? lead.outcome : undefined
  if (outcome === 'failure' || outcome === 'failed' || outcome === 'interruption') return 'failed'
  if (value.state === 'done') {
    if (outcome === 'unconfirmed') return 'unconfirmed'
    if (outcome === 'cancellation' || outcome === 'superseded' || (!outcome && value.interrupted)) return 'stopped'
  }
  if (value.state === 'working' && value.workingMode === 'monitoring') return 'monitoring'
  if (value.state === 'working' && lead?.state === 'done') {
    return value.subagentObservation !== 'unverifiable' &&
      (value.children ?? value.subagents)?.some((c) => c.state === 'working' && c.membership !== 'settled')
      ? 'working'
      : 'monitoring'
  }
  switch (value.state) {
    case 'replying':
    case 'running':
      return 'working'
    case 'permission':
      return 'blocked'
    case 'interrupted':
      return 'stopped'
    case 'unconfirmed':
      return 'unconfirmed'
    case 'needs-you':
    case 'asking-bot':
      return 'waiting'
    case 'working':
    case 'done':
    case 'waiting':
    case 'blocked':
    case 'idle':
    case 'failed':
    case 'monitoring':
      return value.state
    default:
      return 'unknown'
  }
}

function childItems(parent: string, a?: Activity): Item[] {
  const rows = new Map<string, Item>()
  const children = a?.children ?? a?.subagents ?? []
  for (const child of children) {
    if (!child.id) continue
    const state: Status =
      child.outcome === 'failed'
        ? 'failed'
        : child.outcome === 'cancelled'
        ? 'stopped'
        : child.outcome === 'unknown'
        ? 'unconfirmed'
        : child.membership === 'settled'
        ? 'done'
        : a?.subagentObservation === 'unverifiable'
        ? 'unknown'
        : status(child)
    rows.set(child.id, {
      key: parent + '/child/' + child.id,
      kind: 'agent',
      state,
      label: child.name || child.description?.slice(0, 120) || agentLabel(child.agentType || child.kind || ''),
      ...(child.agentType ? { agentId: child.agentType } : {}),
      detail: child.agentType ? agentLabel(child.agentType) : child.kind || ''
    })
  }
  const roots: Item[] = []
  // Session state includes child work. Keep the lead's own verdict when those differ.
  if (a?.mainAgent?.state && a.mainAgent.state !== a.state && !a.restoredUnconfirmed) {
    roots.push({
      key: parent + '/main',
      kind: 'agent',
      label: '主 Agent',
      placeholder: true,
      state: status({ state: a.mainAgent.state, mainAgent: a.mainAgent })
    })
  }
  const parents = new Map(children.map((c) => [c.id, c.parentChildWorkId]))
  for (const [id, item] of rows) {
    let owner = parents.get(id)
    const seen = new Set([id])
    for (let p = owner; p; p = parents.get(p)) {
      if (seen.has(p)) {
        owner = undefined
        break
      }
      seen.add(p)
    }
    const parentRow = owner && rows.get(owner)
    if (parentRow) (parentRow.children ??= []).push(item)
    else roots.push(item)
  }
  return roots
}

function entryId(w: Work): string {
  return w.identity?.key && !w.worktreeId.startsWith('folder:') ? 'identity:' + w.identity.key : w.worktreeId
}

function nativeTitle(a?: Agent): string | undefined {
  const title = a?.activity?.listed && a.activity.title
  return typeof title === 'string' && title.trim() ? title.trim() : undefined
}

function titleOf(a: Agent): string {
  return (
    nativeTitle(a) ||
    a.conversationName ||
    a.title ||
    a.displayName ||
    a.taskTitle ||
    agentLabel(a.agentType || a.agent || '')
  )
}

function runner(id?: string) {
  return id ? agentLabel(id) : ''
}

// Only use a relative path from an editor record. A tab title is never a path.
export function editorPath(tab: Tab): string | undefined {
  const path = tab.relativePath
  if ((tab.type !== 'file' && tab.type !== 'markdown') || tab.mode !== 'edit' || tab.isUntitled ||
      typeof path !== 'string' || /[\\:\x00-\x1f\x7f]/.test(path) ||
      path.split('/').some(part => !part || part === '..' || part === '.')) return
  return path
}

function register(targets: Map<string, Target>, item: Item, target?: Target): Item {
  if (target) {
    targets.set(item.key, target)
    item.open = item.key
    if (target.kind === 'room') item.navigation = 'group'
    if (target.kind === 'chat' || target.kind === 'tab') {
      if (target.kind === 'tab' && target.path) item.navigation = 'file'
      else if (target.workspaceId) item.navigation = 'workspace'
      else if (!(target.kind === 'tab' && target.worktree === FLOATING_WORKSPACE_ID && target.sessionId))
        item.navigation = 'manual'
    }
  }
  return item
}

function count(states: Map<string, boolean>, uncertain = false) {
  return {
    running: [...states.values()].filter(Boolean).length,
    total: states.size,
    ...(uncertain ? { uncertain: true as const } : {})
  }
}

// Bot chats already have their own entries. Preserve other tabs and terminal splits at home.
function otherTabs(items: Item[]): Item[] {
  return items.flatMap((item) => {
    if (item.kind === 'chat') return []
    if (item.kind !== 'pane') return [item]
    const children = otherTabs(item.children ?? [])
    return children.length ? [{ ...item, children }] : []
  })
}

// A pane is a location, not necessarily a distinct session. Keep every location selectable,
// but charge a resumed session only once, even when it runs in two split leaves.
export function buildIndex(data: Inventory, targets: Map<string, Target>): SessionIndex {
  const index: SessionIndex = {
    workspaces: {},
    threads: [],
    bots: [],
    groups: [],
    warnings: [...data.warnings],
    partial: data.partial
  }
  if (data.folders) index.folders = data.folders
  const { threadMap, ...locations } = indexWorkspaces(data, targets, index)
  const chatStatus = (c: Chat): Status => {
    if (c.closed) return 'closed'
    const live = locations.bySession.get(c.liveSessionId || c.chatId)
    if (live?.state && (live.state !== 'unknown' || locations.nativeRows.has(live))) return live.state
    return status({ state: c.live })
  }
  const context = { ...locations, targets, index, chatStatus }
  const memberRooms = indexGroups(data, context)
  indexBots(data, context, memberRooms)
  if (data.server && index.bots.length) {
    index.folders = [{
      id: data.hostId ?? 'server:' + data.server, name: data.server, folded: false,
      keys: index.bots.map(bot => bot.sidebarId!)
    }]
  }
  // Bot claims belong to physical panes. Copy the chosen pane only after all
  // claims settle, keeping the conversation's unread mark off sibling panes.
  index.threads = [...threadMap.values()]
    .sort((a, b) => b.time - a.time)
    .map(({ pane, detail, unread }) => ({ ...pane, detail, ...(unread ? { unread: true } : {}) }))
  return index
}

// A chat reference can wrap a session address. Check the entire prefix
// chain at each boundary without rewriting the identity of a direct chat.
export function isRoomSeat(id: unknown): boolean {
  return typeof id === 'string' && /^(?:(?:chat|orca_session_id):)*bot-group-member-/i.test(id)
}

function paneSessionId(pane: string) {
  return /^structured-agent-session-(.+):[^:]+$/.exec(pane)?.[1]
}

function isChatAgent(a: Agent, pane: string) {
  return a.kind === 'chat' || a.structuredHostOwned || pane.startsWith('structured-agent-session-')
}

// These worktrees stay available to explicit navigation, but must not supply
// project conversations through either the main feed or a Bot workspace link.
function excludesProjectThreads(work?: Work): boolean {
  return !!(work?.isArchived || work?.orchestrationProvenance)
}

function indexWorkspaces(data: Inventory, targets: Map<string, Target>, index: SessionIndex) {
  const { partial, server } = data
  const work = new Map(data.worktrees.map((w) => [w.worktreeId, w]))
  const byPane = new Map<string, Item>()
  const bySession = new Map<string, Item>()
  const nativeRows = new Set<Item>()
  const childrenByParent = new Map<string, { worktree: string; item: Item }[]>()
  const byWorkspace = new Map<string, Item>()
  const owned = new Set(
    [...data.bots, ...data.groups].flatMap((b) => (b.folderWorkspaceId ? ['folder:' + b.folderWorkspaceId] : []))
  )
  const homeChats = new Map<string, Map<string, Item>>()
  const activity = new Map<string, Agent[]>()
  const terminalSets = new Map<string, Terminal[]>()
  const layouts = new Map(data.snapshots.map((s) => [s.worktree, s]))
  const publicGroups = new Map(data.terminalGroups?.map(s => [s.worktree, s.tabGroups]))
  const key = (...ids: string[]) => JSON.stringify([data.hostId ?? server ?? '', ...ids])
  const threadMap = new Map<string, { pane: Item; time: number; detail: string; unread?: boolean }>()
  for (const a of data.agents) {
    const rows = activity.get(a.worktreeId) ?? []
    rows.push(a)
    activity.set(a.worktreeId, rows)
  }
  for (const t of data.terminals) {
    const rows = terminalSets.get(t.worktreeId) ?? []
    rows.push(t)
    terminalSets.set(t.worktreeId, rows)
  }
  const ids = new Set([...work.keys(), ...layouts.keys(), ...activity.keys(), ...terminalSets.keys()])
  for (const id of ids) {
    const w = work.get(id)
    const layout = layouts.get(id)
    const floating = id === FLOATING_WORKSPACE_ID
    const title = floating ? 'Floating' : w?.displayName || w?.repo || id.split('/').pop() || id
    // The agent has its own icon and accessible label. A branch alone (often
    // "main") cannot distinguish conversations in different repositories.
    const repo = !floating && w?.repo?.trim()
    const branch = w?.branch?.replace(/^refs\/heads\//, '').trim() || w?.displayName?.trim()
    const project = repo && (branch && branch !== repo ? repo + ' · ' + branch : repo)
    const workspaceId = w ? entryId(w) : id
    const root: Item = { key: key(id), kind: 'workspace', label: project || title, children: [] }
    const sidebarStatus = sidebarStates.find((value) => w?.sidebarStatus === value)
    if (sidebarStatus) root.sidebarStatus = sidebarStatus
    if (w && !server && !floating) register(targets, root, { kind: 'workspace', workspaceId })
    byWorkspace.set(id, root)
    const agents = new Map<string, Agent>()
    const chats = new Map<string, Agent>()
    for (const a of [...(activity.get(id) ?? []), ...(w?.agents ?? [])]) {
      const pane = a.paneKey || a.orcaSessionId
      if (!pane || isRoomSeat(a.orcaSessionId) || isRoomSeat(paneSessionId(pane))) continue
      const prior = agents.get(pane)
      const newer = prior && (prior.updatedAt ?? 0) > (a.updatedAt ?? 0)
      const merged = newer ? { ...a, ...prior } : { ...prior, ...a }
      agents.set(pane, merged)
    }
    for (const [pane, merged] of agents) {
      const actual = paneSessionId(pane)
      if (actual) chats.set(actual, merged)
      if (merged.orcaSessionId && isChatAgent(merged, pane)) {
        chats.set(merged.orcaSessionId, merged)
      }
    }
    const used = new Set<Agent>()
    const states = new Map<string, boolean>()
    let uncertain = false
    const locations = new Map<string, Item>()
    const containers = new Map<string, Item>()
    const paneGroups = new Map<string, string>()
    const tabGroups = layout?.tabGroups ?? publicGroups.get(id) ?? []
    if (tabGroups.length > 1) {
      tabGroups.forEach((g, i) => {
        containers.set(g.id, { key: key(id, 'group', g.id), kind: 'pane', label: '分栏 ' + (i + 1), children: [] })
        for (const tab of g.tabOrder) paneGroups.set(tab, g.id)
      })
    }
    const terminals = new Map(
      (terminalSets.get(id) ?? []).map((t) => [t.tabId && t.leafId ? t.tabId + ':' + t.leafId : t.handle, t])
    )
    const tabs = layout?.tabs ?? []
    const split = new Map<string, number>()
    for (const t of tabs) if (t.parentTabId) split.set(t.parentTabId, 1 + (split.get(t.parentTabId) ?? 0))
    const listed = new Map<string, number>()
    for (const term of terminals.values()) {
      if (term.tabId && term.leafId) listed.set(term.tabId, (listed.get(term.tabId) ?? 0) + 1)
    }
    for (const [id, count] of listed) split.set(id, Math.max(count, split.get(id) ?? 0))
    // A session restored into two panes contributes once in each pane group and once in the workspace.
    const paneTotals = new Map<Item, Map<string, boolean>>()
    const incomplete = new Set<Item>()
    const add = (item: Item, tab?: Tab, token?: string) => {
      const parent = tab && (tab.parentTabId || tab.id)
      const group = parent && paneGroups.get(parent)
      let box = (group && containers.get(group)) || root
      const record = (container: Item) => {
        if (!token || container === root) return
        const values = paneTotals.get(container) ?? new Map<string, boolean>()
        values.set(token, values.get(token) === true || item.state === 'working')
        paneTotals.set(container, values)
        if (item.state === 'unknown') incomplete.add(container)
      }
      record(box)
      if (parent && (split.get(parent) ?? 0) > 1) {
        const splitKey = key('split', parent)
        if (!containers.has(splitKey)) {
          const block: Item = { key: key(id, 'split', parent), kind: 'pane', label: '分屏终端', children: [] }
          containers.set(splitKey, block)
          box.children!.push(block)
        }
        box = containers.get(splitKey)!
        record(box)
      }
      box.children!.push(item)
    }
    const addSession = (item: Item, a?: Agent, tab?: Tab) => {
      const agentId = a?.agentType || a?.agent || tab?.agent
      if (agentId) item.agentId = agentId
      if (item.state === 'unknown') uncertain = true
      const sid = a?.orcaSessionId || tab?.sessionId
      const token = sid ? key('session', sid) : item.key
      const time = Math.max(a?.updatedAt ?? 0, tab?.chatStatus?.updatedAt ?? 0)
      if (time > 0) item.at = time
      if (item.kind === 'chat' || a) item.threadKey = token
      if (a?.activity?.unread === true) item.unread = true
      if (floating) item.floating = true
      states.set(token, states.get(token) === true || item.state === 'working')
      const children = childItems(item.key, a ?? tab?.chatStatus)
      if (children.length) item.children = children
      if (a) used.add(a)
      if (a?.paneKey) byPane.set(key(id, a.paneKey), item)
      const parent = a?.parentPaneKey && paneSessionId(a.parentPaneKey)
      if (parent) {
        const rows = childrenByParent.get(parent) ?? []
        rows.push({ worktree: id, item })
        childrenByParent.set(parent, rows)
      }
      if (a?.activity?.listed || a?.restoredUnconfirmed) nativeRows.add(item)
      if (sid) bySession.set(sid, item)
      if (tab?.sessionId) bySession.set(tab.sessionId, item)
      if (sid && item.kind === 'chat' && (owned.has(id) || w?.botHome)) {
        const home = homeChats.get(id) ?? new Map()
        home.set(sid, item)
        homeChats.set(id, home)
      }
      if (
        !owned.has(id) &&
        (!w?.bot || w.botOwner?.released) &&
        !w?.botHome &&
        (!w?.botOwner || w.botOwner.released) &&
        !excludesProjectThreads(w) &&
        !a?.parentPaneKey &&
        !a?.activity?.childOf &&
        (item.kind === 'chat' || a)
      ) {
        const old = threadMap.get(token)
        if (!old || (old.pane.state !== 'working' && (item.state === 'working' || time > old.time))) {
          threadMap.set(token, {
            pane: item,
            time,
            detail: [project || title, !project && item.detail, server].filter(Boolean).join(' · '),
            unread: item.unread || old?.unread
          })
        } else if (item.unread) old.unread = true
      }
      add(item, tab, token)
    }

    const seenTabs = new Set<string>()
    for (const t of tabs) {
      if (seenTabs.has(t.id) || isRoomSeat(t.sessionId)) continue
      seenTabs.add(t.id)
      const tabKey = key(id, 'tab', t.id)
      const target: Target = { kind: 'tab', worktree: id, tabId: t.id }
      if (!floating && !server && w) target.workspaceId = workspaceId
      if (t.type === 'agent-session' && t.sessionId) {
        target.sessionId = t.sessionId
        if (!floating && !server && owned.has(id)) target.workspaceId = workspaceId
        const a = chats.get(t.sessionId)
        const state = status(a?.activity?.listed || a?.state || a?.restoredUnconfirmed ? a : t.chatStatus)
        addSession(
          register(
            targets,
            {
              key: tabKey,
              kind: 'chat',
              label: t.customTitle?.trim() || nativeTitle(a) || t.title || (a && titleOf(a)) || '新对话',
              ...(!t.customTitle?.trim() && !t.title && !a ? { placeholder: true as const } : {}),
              state,
              detail: runner(a?.agentType || a?.agent || t.agent)
            },
            target
          ),
          a,
          t
        )
      } else if (t.type === 'terminal') {
        const pane = t.parentTabId && t.leafId ? t.parentTabId + ':' + t.leafId : t.id
        if (!locations.has(pane)) terminal(pane, t, terminals.get(pane))
      } else {
        const path = target.workspaceId && editorPath(t)
        if (path) target.path = path
        add(register(targets, { key: tabKey, kind: 'tab', label: t.title || t.type, detail: t.type }, target), t)
      }
    }
    function terminal(pane: string, t?: Tab, term?: Terminal) {
      const a = agents.get(pane)
      const handle = term?.connected === false ? null : term?.handle || t?.terminal
      const state = a
        ? status(a)
        : term?.connected === false
        ? 'disconnected'
        : term?.connected
        ? 'connected'
        : 'unknown'
      const item: Item = {
        key: key(id, 'terminal', pane),
        kind: 'terminal',
        ...(term?.agentIdentity ? { agentId: term.agentIdentity } : {}),
        state,
        label:
          term?.paneTitle ||
          t?.customTitle?.trim() ||
          nativeTitle(a) ||
          t?.title ||
          term?.title ||
          (a && titleOf(a)) ||
          '终端',
        ...(!term?.paneTitle && !t?.customTitle?.trim() && !t?.title && !term?.title && !a
          ? { placeholder: true as const }
          : {}),
        detail: runner(a?.agentType || a?.agent || term?.agentIdentity) || 'Terminal'
      }
      if (handle) register(targets, item, { kind: 'terminal', handle, ...(server ? { server: data.selector ?? server } : {}) })
      else if (t)
        register(targets, item, {
          kind: 'tab',
          worktree: id,
          tabId: t.id,
          ...(!floating && !server && w ? { workspaceId } : {}),
          ...(t.leafId ? { leafId: t.leafId } : {})
        })
      locations.set(pane, item)
      byPane.set(key(id, pane), item)
      const placement = term?.tabId && term.leafId ? { id: pane, type: 'terminal', parentTabId: term.tabId } : undefined
      addSession(item, a, t ?? placement)
    }
    for (const [pane, term] of terminals) if (!locations.has(pane)) terminal(pane, undefined, term)
    for (const [box, values] of paneTotals) box.count = count(values, partial || incomplete.has(box))
    for (const [pane, a] of agents) {
      if (used.has(a)) continue
      const chat = isChatAgent(a, pane)
      const item: Item = {
        key: key(id, 'agent', pane),
        kind: chat ? 'chat' : 'agent',
        label: titleOf(a),
        detail: runner(a.agentType || a.agent),
        state: status(a)
      }
      if (chat && a.orcaSessionId && !server) {
        const actual = paneSessionId(pane)
        register(targets, item, {
          kind: 'chat',
          sessionId: actual || a.orcaSessionId,
          worktree: id,
          ...(!floating && (w || owned.has(id)) ? { workspaceId } : {})
        })
      }
      addSession(item, a)
    }
    for (const g of tabGroups) {
      const box = containers.get(g.id)
      if (box?.children?.length) root.children!.push(box)
    }
    root.count = count(states, uncertain || partial)
    if (!owned.has(id) && !w?.botHome) index.workspaces[workspaceId] = root
  }
  return { key, work, byPane, bySession, byWorkspace, homeChats, owned, nativeRows, childrenByParent, threadMap }
}

type Context = Omit<ReturnType<typeof indexWorkspaces>, 'threadMap'> & {
  targets: Map<string, Target>
  index: SessionIndex
  chatStatus: (chat: Chat) => Status
}

function indexGroups(data: Inventory, { index, targets, key, bySession, chatStatus }: Context) {
  const memberRooms = new Map<string, Item>()
  const botById = new Map(data.bots.map((b) => [b.id, b]))
  const allChats = new Map(data.bots.flatMap((b) => b.chats.map((c) => [c.chatId, c] as const)))
  for (const g of data.groups) {
    const allMembers = new Map<string, boolean>()
    const workspace = 'folder:' + g.folderWorkspaceId
    const room = (r: Room): Item => {
      const item = register(
        targets,
        {
          key: key('room', g.id, r.id),
          kind: 'group',
          label: r.title || g.name,
          children: []
        },
        { kind: 'room', workspace, room: r.id }
      )
      const members = new Map<string, boolean>()
      let uncertain = false
      for (const m of r.members) {
        const c = allChats.get(m.sessionId)
        const state = c ? chatStatus(c) : bySession.get(m.sessionId)?.state ?? 'unknown'
        const at = Math.max(c?.lastActiveAt ?? 0, bySession.get(m.sessionId)?.at ?? 0)
        if (at > (item.at ?? 0)) item.at = at
        memberRooms.set(m.sessionId, item)
        if (state === 'unknown') uncertain = true
        members.set(m.sessionId, state === 'working')
        allMembers.set(m.sessionId, state === 'working')
        const member = botById.get(m.botId)
        item.children!.push({
          key: key('member', r.id, m.sessionId),
          ...(member ? { botKey: key('bot', member.id) } : {}),
          ...(member?.agent ? { agentId: member.agent } : {}),
          kind: 'agent',
          state,
          label: member?.name || 'Bot',
          detail: runner(member?.agent),
          navigation: 'group',
          open: item.key
        })
      }
      item.count = count(members, uncertain)
      return item
    }
    const parent = room(g)
    for (const remote of g.remoteMembers ?? []) {
      parent.children!.push({
        key: key(g.id, remote.computer, remote.botId),
        label: remote.name,
        state: 'unknown',
        kind: 'agent',
        detail: remote.computer,
        navigation: 'group',
        open: parent.key
      })
    }
    const threads = (g.threads ?? []).map(room)
    parent.count = count(
      allMembers,
      [parent, ...threads].some((r) => !!r.count?.uncertain)
    )
    parent.children!.push(...threads)
    index.groups.push(parent)
  }

  return memberRooms
}

// Only bundled artwork and emoji from isolated fixtures. Never request an upload.
function safeAvatar(value: unknown) {
  if (typeof value !== 'string' || value.length > 104) return
  if (/^mascot:[A-Z][0-9]$/.test(value)) return value
  if (
    value.length <= 32 &&
    /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator})[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200d\ufe0f]*$/u.test(
      value
    )
  )
    return value
}

function indexBots(data: Inventory, context: Context, memberRooms: Map<string, Item>) {
  const { server } = data
  const { index, targets, key, work, byPane, bySession, byWorkspace, homeChats, owned, chatStatus } = context
  // Resolve each physical pane once, after every Bot has supplied its claims.
  // Live assignments supersede parent history. Equal-strength conflicts stay
  // ambiguous even if more records arrive for one of the claimants.
  const claims = new Map<Item, { owner: string | null; live: boolean; worktree: string }>()
  function claim(item: Item, owner: string, worktree: string, live: boolean) {
    const prior = claims.get(item)
    if (!prior || (live && !prior.live)) claims.set(item, { owner, live, worktree })
    else if (prior.live === live && prior.owner !== owner) prior.owner = null
  }

  // Resolve owners once per host. A legacy name cannot identify two same-named bots.
  const uniqueNames = new Map<string, string | null>()
  const homes = new Map<string, string | undefined>()
  const projects = new Map<string, Set<string>>()
  for (const bot of data.bots) {
    uniqueNames.set(bot.name, uniqueNames.has(bot.name) ? null : bot.id)
    const linked = Object.keys(bot.workspaceChats ?? {}).filter(id => !excludesProjectThreads(work.get(id)))
    projects.set(bot.id, new Set(linked))
  }
  for (const w of work.values()) {
    if (w.botOwner?.released) continue
    const id = w.botOwner?.botId ?? (w.bot && uniqueNames.get(w.bot))
    if (!id) continue
    if (w.botHome) homes.set(id, homes.has(id) ? undefined : w.worktreeId)
    else if (!excludesProjectThreads(w)) {
      projects.get(id)?.add(w.worktreeId)
      const workspace = byWorkspace.get(w.worktreeId)
      if (workspace) workspace.botKey = key('bot', id)
    }
  }
  for (const b of data.bots) {
    const home = b.folderWorkspaceId ? 'folder:' + b.folderWorkspaceId : homes.get(b.id)
    const avatar = safeAvatar(b.avatar)
    const bot: Item = {
      ...(avatar ? { avatar } : {}),
      key: key('bot', b.id),
      sidebarId: (b.hostId || server || 'local') + '/' + b.id,
      ...(b.agent ? { agentId: b.agent } : {}),
      ...(server ? { server } : {}),
      kind: 'bot',
      label: b.name,
      ...(b.paused ? { paused: true as const } : {}),
      ...(b.unavailable ? { unavailable: true as const } : {}),
      children: [],
      detail: [runner(b.agent), server, b.paused ? '已暂停' : '', b.unavailable ? '列表不可用' : '']
        .filter(Boolean)
        .join(' · ')
    }
    if (home && !server) register(targets, bot, { kind: 'workspace', workspaceId: home })
    const states = new Map<string, boolean>()
    const aliases = new Map<string, Item>()
    const related = projects.get(b.id)!
    for (const c of b.chats) {
      if (!c.chatId || aliases.has(c.chatId)) continue
      const group = memberRooms.get(c.chatId) ?? memberRooms.get(c.liveSessionId ?? '')
      // Without a group inventory a member session must not become a private chat.
      if (!group && (isRoomSeat(c.chatId) || isRoomSeat(c.liveSessionId))) continue
      const item: Item = {
        key: key('chat', b.id, c.chatId),
        label: group?.label || c.title || (c.origin === 'home' ? '主会话' : '未命名对话'),
        ...(!group?.label && !c.title ? { placeholder: true as const } : {}),
        kind: 'chat',
        state: chatStatus(c),
        detail: group ? '群聊' : c.origin || '',
        children: []
      }
      const place = c.run?.worktreeId && c.run.paneKey && byPane.get(key(c.run.worktreeId, c.run.paneKey))
      if (group?.open || c.run) {
        const origin = group ?? (place || undefined)
        if (origin?.open) item.open = origin.open
        if (origin?.navigation) item.navigation = origin.navigation
      } else
        register(targets, item, {
          kind: 'bot',
          bot: b.id,
          chatId: c.chatId,
          ...(server ? { server: data.selector ?? server } : home ? { home } : {})
        })
      states.set(c.chatId, item.state === 'working')
      aliases.set(c.chatId, item)
      if (c.liveSessionId) aliases.set(c.liveSessionId, item)
      const live = bySession.get(c.liveSessionId || c.chatId)
      if (!group && (c.unread ?? live?.unread) === true) item.unread = true
      const agentId = live?.agentId || b.agent
      if (agentId && !group) item.agentId = agentId
      const at = Math.max(c.lastActiveAt ?? 0, live?.at ?? 0)
      if (at > 0) item.at = at
      item.threadKey = group?.key || live?.threadKey || key('session', c.chatId)
      if (live?.children) item.children!.push(...live.children)
      for (const worker of c.running ?? []) {
        // The same location may also be linked through its owning workspace.
        const located =
          worker.host !== 'remote' &&
          worker.worktreeId &&
          worker.paneKey &&
          byPane.get(key(worker.worktreeId, worker.paneKey))
        // Preserve the exact pane assignment even when we omit its duplicate
        // under the chat. A shortcut to its workspace alone proves no assignment.
        if (located && worker.worktreeId) claim(located, bot.key, worker.worktreeId, true)
        if (
          located &&
          worker.worktreeId &&
          related.has(worker.worktreeId) &&
          b.workspaceChats?.[worker.worktreeId] === c.chatId
        )
          continue
        if (located) item.children!.push(located)
        else
          item.children!.push({
            key: key(b.id, c.chatId, worker.key),
            label: worker.title,
            kind: 'agent',
            state: worker.idle ? 'idle' : worker.waitsOnBackground ? 'monitoring' : status(worker),
            ...(worker.agent ? { agentId: worker.agent } : {}),
            detail: runner(worker.agent)
          })
      }
      bot.children!.push(item)
    }
    // Completed workers may have left the running list. Match the parent's
    // actual session (including a reset alias) to this workspace's linked chat.
    for (const [session, chat] of aliases) {
      for (const child of context.childrenByParent.get(session) ?? []) {
        const linked = b.workspaceChats?.[child.worktree]
        if (linked && aliases.get(linked) === chat) claim(child.item, bot.key, child.worktree, false)
      }
    }
    // A just-created tab can be visible before the bot catalogue knows about it.
    for (const [sid, row] of homeChats.get(home ?? '') ?? []) {
      if (aliases.has(sid) || isRoomSeat(sid)) continue
      bot.children!.push(row)
      states.set(sid, row.state === 'working')
    }
    if (home) bot.children!.push(...otherTabs(byWorkspace.get(home)?.children ?? []))
    // A project shortcut is a second view, never a second session in the bot's counters.
    for (const id of related) {
      if (id === home || owned.has(id)) continue
      const shortcut = byWorkspace.get(id)
      if (!shortcut) continue
      // A public ownership stamp identifies the originating chat, never a
      // specific live task. Only nest it under a matching chat of this Bot.
      const stamp = work.get(id)?.botOwner
      const origin = stamp?.botId === b.id && !stamp.released ? stamp.originChatSessionId : undefined
      const owner = aliases.get(b.workspaceChats?.[id] ?? origin ?? '') ?? bot
      owner.children!.push(shortcut)
    }
    if (!b.unavailable || states.size) {
      bot.count = count(states, b.unavailable || bot.children!.some((c) => c.kind === 'chat' && c.state === 'unknown'))
    }
    index.bots.push(bot)
  }
  for (const [item, { owner, worktree }] of claims) {
    if (owner) item.botKey = owner
    else {
      item.botConflict = true
      item.detail = byWorkspace.get(worktree)?.label ?? item.detail
    }
  }
}
