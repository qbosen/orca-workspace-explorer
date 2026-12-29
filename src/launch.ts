// Starts an agent through Orca's own CLI, the one call that takes a model, effort, prompt and
// chat-or-terminal choice (the plugin host API's `agent.launch` takes only an agent and a prompt).
import { execFile } from 'node:child_process'
import { childEnv, findOrcaCli } from './catalog/run'
import { LAUNCH_FAILURE, type AgentLaunch } from './types'
import { worktreeSelector } from './worktree'

const LAUNCH_TIMEOUT_MS = 60_000

export function launchArgs(launch: AgentLaunch): string[] {
  const args = [
    'agent',
    'launch',
    '--agent',
    launch.agent,
    '--worktree',
    worktreeSelector(launch.workspaceId),
    '--focus',
    '--environment', 'local',
    '--json'
  ]
  if (launch.surface) args.push('--surface', launch.surface)
  // The CLI refuses an effort without a model.
  if (launch.model) {
    args.push('--model=' + launch.model)
    if (launch.effort) args.push('--effort=' + launch.effort)
  }
  if (launch.prompt?.trim()) args.push('--prompt=' + launch.prompt)
  return args
}

// execFile errors can contain the entire command, including the prompt. Keep this
// path separate from worktree actions, which show CLI diagnostics to the user.
export async function launchAgent(
  launch: AgentLaunch,
  execute: (...args: Parameters<typeof execFile>) => void = execFile,
  locate: () => string | null = findOrcaCli
): Promise<void> {
  try {
    const cli = locate()
    if (cli) {
      const ok = await new Promise<boolean>((resolve) => {
        execute(cli, launchArgs(launch), { timeout: LAUNCH_TIMEOUT_MS, env: childEnv(), windowsHide: true }, (error, stdout) => {
          if (error) return resolve(false)
          try {
            resolve(JSON.parse(stdout)?.ok === true)
          } catch {
            resolve(false)
          }
        })
      })
      if (ok) return
    }
  } catch {
    // Synchronous spawn errors and invalid arguments are private too.
  }
  throw new Error(LAUNCH_FAILURE)
}
