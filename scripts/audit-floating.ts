// Local only. Does not switch chats, change read status, request screenshots or log user content.
import { execFileSync } from 'node:child_process'
import { callOrca } from '../src/orca-connection'
import { locateFloatingThread } from '../src/floating-thread'
import { FLOATING_WORKSPACE_ID, type Tabs } from '../src/sessions'

async function check() {
  if (process.argv.length !== 3 || process.argv[2] !== '--caller-only' || process.platform !== 'darwin')
    throw Error('macOS only')
  const cli = process.env.ORCA_CLI_COMMAND
  if (!cli) throw Error('missing CLI')
  const { snapshots } = (await callOrca('session.tabs.listAll', {})) as { snapshots: Tabs[] }
  const frame = snapshots.find((s) => s.worktree === FLOATING_WORKSPACE_ID)
  let checked = 0
  for (const tab of frame?.tabs ?? []) {
    if (tab.type !== 'agent-session' || !tab.sessionId) continue
    await locateFloatingThread(
      callOrca,
      async (args) => {
        if (args[0] !== 'computer' || !['list-windows', 'get-app-state'].includes(args[1])) throw Error('read-only')
        return JSON.parse(
          execFileSync(cli, [...args, '--json'], {
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 8000
          })
        ).result
      },
      tab.sessionId,
      tab.id
    )
    checked++
  }
  if (!checked) {
    console.log('SKIP: no open Floating chats.')
    process.exitCode = 2
    return
  }
  console.log('Matched', checked, 'live native Threads controls. No click sent. This does not verify a desktop switch.')
}
check().catch(() => {
  console.error('Could not match all live Floating chats. Use --caller-only on macOS with Threads visible.')
  process.exitCode = 1
})
