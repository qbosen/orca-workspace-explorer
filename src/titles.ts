// The title shown after a workspace's name in "title" mode: what its agents are called.
// The plugin API's `agents.list` leaves out native chats, which `orca agent list --json` includes, so the CLI is the main source.
import { execFile } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { normalizePath, windowsDrivePath, workspaceSuffix } from './paths'
import { childEnv, findOrcaCli } from './catalog/run'
import type { AgentText } from './types'

/** The parts of an `agents.list` row this module reads. */
type AgentRow = { title: string | null; task?: { title: string } | null }

/** The first agent's title (the host lists the newest state first), or its open task's title; none for an agent with neither. */
export function titleOf(agents: readonly AgentRow[]): string | undefined {
  for (const agent of agents) {
    const title = agent.title?.trim() || agent.task?.title.trim()
    if (title) return title
  }
  return undefined
}

/** The folder with symlinks resolved (`/tmp` is `/private/tmp` on macOS); a folder that is gone keeps its normalized spelling. */
async function realPath(path: string): Promise<string> {
  // UNC and WSL lookups may contact another machine or wake a distro. The
  // original drive/UNC spelling (including case) is enough to compare these.
  const normalized = normalizePath(path)
  if (windowsDrivePath(normalized) || normalized.startsWith('//') || process.platform === 'win32') return normalized
  try {
    return normalizePath(await realpath(path))
  } catch {
    return normalized
  }
}

const MESSAGE_MAX = 240

/** A reply as one line: line breaks become spaces and Markdown emphasis marks go; cut at `MESSAGE_MAX`. */
function oneLine(message: string): string {
  return message.replace(/[*`]/g, '').replace(/\s+/g, ' ').trim().slice(0, MESSAGE_MAX)
}

/** One agent as the CLI lists it: the workspace folder it works in, what it says, and when it last changed. */
export type CliAgent = AgentText & { projectId?: string; hostId?: string; path: string; updatedAt: number; kind?: string }

/**
 * The agents of `orca agent list --json` that have a title, a reply, or are native chats (counted in tooltips).
 * The CLI's `worktreeId` is `<repo id>::<path>`, and the path is what ties a row to a workspace.
 */
export function parseCliAgents(stdout: string): CliAgent[] {
  let rows: unknown
  try {
    rows = (JSON.parse(stdout) as { result?: { agents?: unknown } }).result?.agents
  } catch {
    return []
  }
  if (!Array.isArray(rows)) return []
  const agents: CliAgent[] = []
  for (const row of rows as Record<string, unknown>[]) {
    const id = typeof row.worktreeId === 'string' ? row.worktreeId : ''
    const cut = id.indexOf('::')
    const kind = typeof row.kind === 'string' ? row.kind : undefined
    const title = typeof row.title === 'string' ? row.title.trim() : ''
    const message = typeof row.lastAssistantMessage === 'string' ? oneLine(row.lastAssistantMessage) : ''
    if (cut < 0 || (!title && !message && kind !== 'chat')) continue
    agents.push({
      projectId: id.slice(0, cut),
      ...(typeof row.hostId === 'string' && row.hostId ? { hostId: row.hostId } : {}),
      path: normalizePath(id.slice(cut + 2)),
      ...(kind ? { kind } : {}),
      ...(title ? { title } : {}),
      ...(message ? { message } : {}),
      updatedAt: typeof row.updatedAt === 'number' ? row.updatedAt : 0
    })
  }
  return agents
}

/**
 * A folder workspace's key: its folder (symlinks resolved) plus the `::workspace:<uuid>` its ids carry. Several
 * workspaces can sit on one folder, and only that suffix tells them apart; a plain worktree has none.
 */
export function agentKeys() {
  const paths = new Map<string, Promise<string>>()
  return async (path: string, suffix: string, projectId?: string | null, hostId?: string | null) => {
    if (hostId && hostId !== 'local') return JSON.stringify([hostId, projectId || '', normalizePath(path), suffix])
    let resolved = paths.get(path)
    if (!resolved) {
      resolved = realPath(path)
      paths.set(path, resolved)
    }
    return JSON.stringify([hostId || 'local', projectId || '', await resolved, suffix])
  }
}

/** The agents with their keys resolved (see `agentKeys`); each distinct path is resolved once. */
export async function resolveAgentPaths(agents: readonly CliAgent[], key: ReturnType<typeof agentKeys>): Promise<CliAgent[]> {
  return Promise.all(agents.map(async agent => {
    const suffix = workspaceSuffix(agent.path)
    const path = await key(agent.path.slice(0, agent.path.length - suffix.length), suffix, agent.projectId, agent.hostId)
    return { ...agent, path }
  }))
}

/** Per folder path, the title of the newest agent that has one, the reply and timestamp of the newest that has one, and the native chat count. */
export function latestByPath(agents: readonly CliAgent[]): Map<string, AgentText> {
  const newest = new Map<string, { title?: CliAgent; message?: CliAgent; chats: number }>()
  for (const agent of agents) {
    const known = newest.get(agent.path) ?? { chats: 0 }
    if (agent.kind === 'chat') known.chats += 1
    for (const field of ['title', 'message'] as const) {
      const best = known[field]
      if (agent[field] && (!best || agent.updatedAt > best.updatedAt)) known[field] = agent
    }
    newest.set(agent.path, known)
  }
  return new Map(
    [...newest].map(([path, { title, message, chats }]) => [
      path,
      {
        ...(title?.title ? { title: title.title } : {}),
        ...(message?.message ? { message: message.message } : {}),
        ...(message?.message && message.updatedAt > 0 ? { messageAt: message.updatedAt } : {}),
        ...(chats > 0 ? { chats } : {})
      }
    ])
  )
}

const TIMEOUT_MS = 15_000
const MAX_BUFFER = 64 * 1024 * 1024

/** The agents with a title or reply the CLI knows; null when the CLI is missing or fails, so the caller can fall back. */
export function fetchCliAgents(): Promise<CliAgent[] | null> {
  const cli = findOrcaCli()
  if (!cli) return Promise.resolve(null)
  return new Promise((resolve) => {
    execFile(cli, ['agent', 'list', '--json'], { timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER, env: childEnv(), windowsHide: true }, (error, stdout) => {
      resolve(error ? null : parseCliAgents(stdout))
    })
  })
}
