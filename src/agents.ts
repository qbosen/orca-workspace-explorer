// Lists the agent CLIs Orca detects on this host via `orca agent installed --json`.
import { execFile } from 'node:child_process'
import { childEnv, findOrcaCli } from './catalog/run'
import { worktreeSelector } from './worktree'
import type { InstalledAgent } from './types'

const TIMEOUT_MS = 10_000

/** Parses `orca agent installed --json`. Returns null when the output is not a valid `ok: true` reply. */
export function parseInstalledAgents(stdout: string): InstalledAgent[] | null {
  let reply: { ok?: unknown; result?: { agents?: unknown } }
  try {
    reply = JSON.parse(stdout) as { ok?: unknown; result?: { agents?: unknown } }
  } catch {
    return null
  }
  if (reply?.ok !== true || !Array.isArray(reply.result?.agents)) return null
  const seen = new Set<string>()
  const agents: InstalledAgent[] = []
  for (const row of reply.result.agents) {
    if (!row || typeof row !== 'object') continue
    const raw = row as { id?: unknown; name?: unknown }
    if (typeof raw.id !== 'string') continue
    const id = raw.id.trim().toLowerCase()
    if (!/^[a-z0-9-]+$/.test(id) || seen.has(id)) continue
    seen.add(id)
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : id
    agents.push({ id, name })
  }
  return agents
}

/** Agents Orca can launch on this host; null when the CLI is missing or fails. */
export function fetchInstalledAgents(workspaceId?: string): Promise<InstalledAgent[] | null> {
  const cli = findOrcaCli()
  if (!cli) return Promise.resolve(null)
  return new Promise((resolve) => {
    const scope = workspaceId ? ['--worktree', worktreeSelector(workspaceId)] : []
    execFile(cli, ['agent', 'installed', ...scope, '--json'], { timeout: TIMEOUT_MS, env: childEnv(), windowsHide: true }, (error, stdout) => {
      resolve(error ? null : parseInstalledAgents(stdout))
    })
  })
}
