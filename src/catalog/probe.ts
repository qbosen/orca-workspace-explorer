// Asks Orca's CLI for an agent's available models.
import { execFile } from 'node:child_process'
import type { AgentModel } from '../types'
import { parseOrcaModels } from './parse'
import { childEnv, findOrcaCli } from './run'
import { worktreeSelector } from '../worktree'

const PROBE_TIMEOUT_MS = 25_000

export async function probeModels(agent: string, workspaceId?: string): Promise<AgentModel[]> {
  const cli = findOrcaCli()
  if (!cli) return []
  const stdout = await new Promise<string | null>((resolve) => {
    execFile(
      cli,
      ['agent', 'models', '--agent', agent, ...(workspaceId ? ['--worktree', worktreeSelector(workspaceId)] : []), '--json'],
      { timeout: PROBE_TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024, env: childEnv(), windowsHide: true },
      (error, out) => {
        if (error) resolve(null)
        else resolve(out)
      }
    )
  })
  if (!stdout) return []
  return parseOrcaModels(stdout)
}
