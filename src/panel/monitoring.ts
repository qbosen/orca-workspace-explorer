// Native worktree.ps sidebar marks take priority. Older profiles without sidebarStatus
// keep the SDK project tree and the event-based monitoring fallback.
import { isOpenable, type Attention, type TreeNode } from '../types'
import type { SessionIndex } from '../sessions'

// Use Orca's own sidebar summary, keeping unread separate. No session IDs,
// runner names or transient status changes enter the persisted project tree.
export function nativeAttention(nodes: TreeNode[], index: SessionIndex | null): TreeNode[] {
  if (!index) return nodes
  const visit = (node: TreeNode): TreeNode => {
    if (!isOpenable(node)) return { ...node, children: node.children.map(visit) }
    const status = index.workspaces[node.workspaceId]?.sidebarStatus
    if (!status) return node
    const attention: Attention = status === 'permission' ? 'permission' :
      node.unread || node.attention === 'unread' ? 'unread' :
      status === 'active' || status === 'inactive' || status === 'done' ? 'none' : status
    return node.attention === attention ? node : { ...node, attention }
  }
  return nodes.map(visit)
}

/** The parts of an `agent.status.changed` payload this module reads. */
export type AgentStatusEvent = {
  workspaceListId?: string
  paneKey: string
  state: string
  mainAgent?: { state: string }
}

/** Per pane: the workspace it belongs to, and whether it only waits for background work. */
export type PaneStates = Map<string, { workspaceId: string; monitoring: boolean }>

export function recordPane(panes: PaneStates, event: AgentStatusEvent): void {
  if (event.state !== 'working' || !event.workspaceListId) {
    panes.delete(event.paneKey)
    return
  }
  const monitoring = event.mainAgent !== undefined && event.mainAgent.state !== 'working'
  panes.set(event.paneKey, { workspaceId: event.workspaceListId, monitoring })
}

/** The ids of every workspace in the tree. */
export function workspaceIds(nodes: readonly TreeNode[]): Set<string> {
  const ids = new Set<string>()
  const walk = (list: readonly TreeNode[]): void => {
    for (const node of list) {
      if (node.kind === 'workspace') ids.add(node.workspaceId)
      walk(node.children)
    }
  }
  walk(nodes)
  return ids
}

/**
 * Forgets panes of workspaces that were in the previous tree and are not in this one (closed or removed while
 * their agent was working). A workspace the panel never saw is kept: its event may come before `tree.load` lists it.
 */
export function prunePanes(panes: PaneStates, before: ReadonlySet<string>, after: ReadonlySet<string>): void {
  for (const [paneKey, pane] of panes) if (before.has(pane.workspaceId) && !after.has(pane.workspaceId)) panes.delete(paneKey)
}

/**
 * Marks a workspace `monitoring` when it is `working` and every pane the panel has heard from only waits.
 * A workspace the panel has heard nothing about stays `working`: the panel may have opened after the event.
 */
export function applyMonitoring(nodes: readonly TreeNode[], panes: PaneStates): TreeNode[] {
  const byWorkspace = new Map<string, boolean[]>()
  for (const pane of panes.values()) byWorkspace.set(pane.workspaceId, [...(byWorkspace.get(pane.workspaceId) ?? []), pane.monitoring])
  return nodes.map((node) => {
    const children = applyMonitoring(node.children, panes)
    if (node.kind === 'group') return { ...node, children }
    const seen = byWorkspace.get(node.workspaceId)
    const attention: Attention = node.attention === 'working' && seen !== undefined && seen.every(Boolean) ? 'monitoring' : node.attention
    return { ...node, attention, children }
  })
}
