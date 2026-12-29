// Optional read-only integration check. Run with Bun in the local Orca environment.
// Prints only counts; never writes the responses or opens a user's tab.
import { strict as assert } from 'node:assert'
import { callOrca } from '../src/orca-connection'
import { buildIndex, type Agent, type Item, type Target } from '../src/sessions'
import { localInventory, otherHosts } from '../src/session-source'
import { buildTree } from '../src/tree'
import { isOpenable, type TreeNode } from '../src/types'
import { arrangeBots, conversations, entryKey, forOwners, botCount } from '../src/panel/conversations'

const targets = new Map<string, Target>()
let fallbackReads = 0
const [source, agentList, remote, repos, raw] = await Promise.all([
  localInventory((method, params) => {
    if (method === 'agent.list') fallbackReads++
    return callOrca(method, params)
  }),
  // Audit only. Normal panel refresh skips this duplicate projection on complete hosts.
  callOrca('agent.list', {}) as Promise<{ agents: Agent[]; truncated?: boolean }>,
  process.argv.includes('--local-only') ? Promise.resolve([]) : otherHosts(),
  callOrca('repo.list', {}) as Promise<{
    repos: { id: string; displayName: string; path: string; hiddenAt?: number }[]
  }>,
  callOrca('worktree.list', { limit: 2000 }) as Promise<{
    worktrees: {
      id: string
      identity?: { key: string }
      displayName: string
      path: string
      repoId: string
      branch: string
    }[]
    truncated: boolean
  }>
])
const index = buildIndex(source, targets)
const fromHost = remote.map((s) => buildIndex(s, targets))
const tree = buildTree(
  repos.repos.map((p) => ({ ...p, name: p.displayName, hidden: !!p.hiddenAt })),
  raw.worktrees.map((w) => ({
    ...w,
    id: w.identity?.key ? 'identity:' + w.identity.key : w.id,
    name: w.displayName,
    projectId: w.repoId
  })),
  null
)
function leaves(nodes: TreeNode[]): string[] {
  return nodes.flatMap((n) => (isOpenable(n) ? [n.workspaceId] : leaves(n.children)))
}
const all = (items: Item[]): Item[] => items.flatMap((i) => [i, ...all(i.children ?? [])])
const workspaceIds = leaves(tree)
const items = all([
  ...Object.values(index.workspaces),
  ...index.bots,
  ...index.groups,
  ...index.threads,
  ...fromHost.flatMap((x) => [...x.bots, ...x.threads])
])
const ws = Object.values(index.workspaces)
const countable = new Set(['chat', 'terminal', 'agent'])
const listed = ws.flatMap((i) => all(i.children ?? []).filter((x) => countable.has(x.kind) && x.kind !== 'agent'))
const known = ws.filter((i) => !i.count || i.count.running > i.count.total)
const dead = items.filter((i) => i.open && !targets.has(i.open)).length
const missing = workspaceIds.filter((id) => !index.workspaces[id]).length
// A paired host can reuse a bot, chat or terminal ID. Match the full address.
const botKeys = new Set(
  [...targets.values()].flatMap((t) => (t.kind === 'bot' ? [JSON.stringify([t.server ?? '', t.bot, t.chatId])] : []))
)
const botMiss = source.bots
  .flatMap((b) => b.chats.map((c) => ({ b, c })))
  .filter(
    ({ b, c }) =>
      !botKeys.has(JSON.stringify(['', b.id, c.chatId])) &&
      !c.run &&
      !source.groups.some((g) => [g, ...(g.threads ?? [])].some((r) => r.members.some((m) => m.sessionId === c.chatId)))
  )
const mainIds = new Map(
  source.worktrees.map((w) => [
    w.worktreeId,
    w.identity?.key && !w.worktreeId.startsWith('folder:') ? 'identity:' + w.identity.key : w.worktreeId
  ])
)
const routes: Record<string, number> = {}
let invalidTargets = 0
for (const target of targets.values()) {
  routes[target.kind] = (routes[target.kind] ?? 0) + 1
  const data = 'server' in target && target.server ? remote.find((r) => r.server === target.server) : source
  let valid = false
  switch (target.kind) {
    case 'bot':
      valid = !!data?.bots.some(
        (b) =>
          b.id === target.bot &&
          b.chats.some((c) => c.chatId === target.chatId) &&
          (!target.home || !b.folderWorkspaceId || target.home === 'folder:' + b.folderWorkspaceId)
      )
      break
    case 'room':
      valid = source.groups.some(
        (g) =>
          'folder:' + g.folderWorkspaceId === target.workspace &&
          [g, ...(g.threads ?? [])].some((r) => r.id === target.room)
      )
      break
    case 'workspace':
      valid =
        [...mainIds.values()].includes(target.workspaceId) ||
        source.bots.some((b) => 'folder:' + b.folderWorkspaceId === target.workspaceId)
      break
    case 'tab':
      valid = source.snapshots.some(
        (s) =>
          s.worktree === target.worktree &&
          s.tabs.some(
            (t) =>
              t.id === target.tabId &&
              (!target.leafId || t.leafId === target.leafId) &&
              (!target.sessionId || t.sessionId === target.sessionId)
          )
      )
      break
    case 'terminal':
      valid =
        !!data &&
        (data.terminals.some((t) => t.handle === target.handle) ||
          data.snapshots.some((s) => s.tabs.some((t) => t.terminal === target.handle)))
      break
    case 'chat':
      valid = [...source.agents, ...source.worktrees.flatMap((w) => w.agents ?? [])].some(
        (a) =>
          a.worktreeId === target.worktree &&
          (a.orcaSessionId === target.sessionId ||
            a.paneKey?.startsWith('structured-agent-session-' + target.sessionId + ':'))
      )
      break
  }
  if (!valid) invalidTargets++
}
let missingTabs = 0,
  expectedTabs = 0,
  splits = 0,
  duplicateLocations = 0
let verified = 0,
  mismatch = 0
for (const snapshot of source.snapshots) {
  const w = index.workspaces[mainIds.get(snapshot.worktree) ?? snapshot.worktree]
  if (!w) continue // Bot homes have a separate catalogue.
  const nodes = all(w.children ?? [])
  const chats = new Set<string>()
  const seen = new Set<string>()
  for (const tab of snapshot.tabs) {
    expectedTabs++
    const hit = nodes.filter((n) => {
      const target = n.open && targets.get(n.open)
      if (!target) return false
      if (target.kind === 'tab')
        return (
          target.tabId === tab.id &&
          target.worktree === snapshot.worktree &&
          (!tab.sessionId || target.sessionId === tab.sessionId)
        )
      return (
        target.kind === 'terminal' &&
        tab.type === 'terminal' &&
        source.terminals.some(
          (t) =>
            t.worktreeId === snapshot.worktree &&
            t.handle === target.handle &&
            t.tabId === tab.parentTabId &&
            t.leafId === tab.leafId
        )
      )
    })
    if (!hit.length) missingTabs++
    if (hit.length > 1) duplicateLocations++
    if (tab.type === 'agent-session' && tab.sessionId) chats.add(tab.sessionId)
    if (tab.parentTabId && seen.has(tab.parentTabId)) splits++
    if (tab.parentTabId) seen.add(tab.parentTabId)
  }
  // Independent check on native-only workspaces where the two sources fully agree on identity.
  const records = agentList.agents.filter((a) => a.worktreeId === snapshot.worktree)
  if (
    !chats.size ||
    records.length !== chats.size ||
    !records.every((a) => a.orcaSessionId && chats.has(a.orcaSessionId)) ||
    nodes.some((n) => n.kind === 'terminal' || n.state === 'monitoring' || n.state === 'unknown')
  )
    continue
  verified++
  if (w.count?.total !== chats.size || w.count?.running !== records.filter((a) => a.state === 'working').length)
    mismatch++
}
// Check actual labels and verdicts by native pane/session identity, never by title.
const statusMap = new Map([
  ['interrupted', 'stopped'],
  ['unverifiable', 'unknown'],
  ['permission', 'blocked']
])
let checkedVerdicts = 0,
  verdictMismatch = 0,
  checkedTitles = 0,
  titleMismatch = 0,
  checkedSidebar = 0,
  sidebarMismatch = 0
for (const work of source.worktrees) {
  const root = index.workspaces[mainIds.get(work.worktreeId) ?? work.worktreeId]
  if (!root) continue
  if (work.sidebarStatus) {
    checkedSidebar++
    if (root.sidebarStatus !== work.sidebarStatus) sidebarMismatch++
  }
  const rows = all(root.children ?? [])
  for (const agent of work.agents ?? []) {
    const native = agent.activity
    if (!native?.listed || !agent.paneKey) continue
    const key = JSON.stringify(['', work.worktreeId, 'terminal', agent.paneKey])
    const tabId = /^structured-agent-session-(.+):[^:]+$/.exec(agent.paneKey)?.[1]
    const tab = source.snapshots
      .find((s) => s.worktree === work.worktreeId)
      ?.tabs.find((t) =>
        t.type === 'agent-session'
          ? t.sessionId === (tabId ?? agent.orcaSessionId)
          : t.type === 'terminal' && t.parentTabId + ':' + t.leafId === agent.paneKey
      )
    const row = rows.find(
      (r) =>
        r.key === key ||
        r.key === JSON.stringify(['', work.worktreeId, 'agent', agent.paneKey]) ||
        (tab?.type === 'agent-session' && r.key === JSON.stringify(['', work.worktreeId, 'tab', tab.id]))
    )
    checkedVerdicts++
    if (!row || row.state !== (statusMap.get(native.status ?? '') ?? native.status)) verdictMismatch++
    if (!native.title?.trim()) continue
    checkedTitles++
    if (row?.label !== (tab?.customTitle?.trim() || native.title.trim())) titleMismatch++
  }
}
const warnings = [index, ...fromHost].reduce((sum, s) => sum + s.warnings.length, 0)
const merged = {
  ...index,
  bots: [...index.bots, ...fromHost.flatMap((r) => r.bots)],
  threads: [...index.threads, ...fromHost.flatMap((r) => r.threads)]
}
const bytes = new TextEncoder().encode(JSON.stringify(merged)).length
const feed = conversations(merged)
const ids = new Set(feed.map((c) => entryKey(c.item)))
const folderLayout = arrangeBots(merged)
const grouped = folderLayout.folders.flatMap((f) => f.bots)
const locations = new Set([...grouped, ...folderLayout.loose].map((b) => b.key))
const missingFromFeed = [...all(merged.bots), ...merged.threads].filter((i) => i.threadKey && !ids.has(entryKey(i)))
const scopedMismatch = [...merged.bots.map((b) => [b]), ...folderLayout.folders.map((f) => f.bots)].filter(
  (owners) => botCount(owners)?.total !== forOwners(feed, owners).length
)
const floating = feed.filter((c) => c.source === 'Floating').length
const expectedFloating = merged.threads.filter((t) => t.floating).length
assert.equal(ids.size, feed.length)
assert.equal(locations.size, merged.bots.length)
assert.equal(floating, expectedFloating)
assert.equal(missingFromFeed.length + scopedMismatch.length, 0)
assert.ok(feed.every((c, i) => !i || (feed[i - 1].item.at ?? 0) >= (c.item.at ?? 0)))
console.log({
  routes,
  invalidTargets,
  workspaceRows: workspaceIds.length,
  missing,
  localBots: index.bots.length,
  pairedBots: fromHost.reduce((n, s) => n + s.bots.length, 0),
  groups: index.groups.length,
  localBotChats: source.bots.reduce((n, b) => n + b.chats.length, 0),
  botMiss: botMiss.length,
  pairedChats: remote.flatMap((r) => r.bots).flatMap((b) => b.chats).length,
  projectThreads: index.threads.filter((t) => !t.floating).length,
  conversations: feed.length,
  floating,
  botFolders: folderLayout.folders.length,
  groupedBots: grouped.length,
  missingFromFeed: missingFromFeed.length,
  scopedMismatch: scopedMismatch.length,
  listed: listed.length,
  expectedTabs,
  missingTabs,
  duplicateLocations,
  splits,
  fallbackReads,
  checkedVerdicts,
  verdictMismatch,
  checkedTitles,
  titleMismatch,
  checkedSidebar,
  sidebarMismatch,
  verified,
  mismatch,
  dead,
  warnings,
  bytes
})
assert.equal(!!agentList.truncated, false)
assert.equal(verdictMismatch + titleMismatch + sidebarMismatch, 0)
assert.equal(invalidTargets, 0)
assert.equal(!!raw.truncated, false)
assert.equal(missing + missingTabs + duplicateLocations + mismatch + dead + known.length + botMiss.length + warnings, 0)
assert.ok(bytes < 1024 * 1024)
