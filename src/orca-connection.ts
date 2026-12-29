// This worker uses only Orca's local line-delimited protocol. No panel-provided
// method names, arbitrary host endpoints, remote credentials or mutation retries.
import { readFile, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { createConnection } from 'node:net'

const methods = [
  'worktree.ps',
  'agent.list',
  'session.tabs.listAll',
  'terminal.list',
  'bots.list',
  'bots.avatar.read',
  'bots.groups.list',
  'bots.chatTree',
  'bots.chats',
  'session.tabs.activate',
  'agentSession.reveal',
  'bots.chats.open',
  'layout.apply',
  'repo.list',
  'worktree.list' // optional read-only audit
] as const
type Method = (typeof methods)[number]
export type OrcaCall = (method: Method, params: Record<string, unknown>) => Promise<unknown>

export function supportsRequest(method: string, params: Record<string, unknown>) {
  if (!methods.includes(method as Method)) return false
  if (method === 'bots.avatar.read')
    return Object.keys(params).length === 1 && typeof params.botId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(params.botId)
  if (method !== 'layout.apply') return true
  const command = params.command as { type?: string } | null
  return command?.type === 'openRoomTab'
}

type Route = { kind: string; endpoint: string }

async function localRoute() {
  const root = process.env.ORCA_USER_DATA_PATH
  if (!root) throw new Error('Orca profile is unavailable')
  const metadata = JSON.parse(await readFile(join(root, 'orca-runtime.json'), 'utf8')) as {
    authToken?: string
    transports?: Route[]
  }
  const wanted = process.getuid ? 'unix' : 'named-pipe'
  const address = metadata.transports?.find((t) => t.kind === wanted)?.endpoint
  if (!address || !metadata.authToken) throw new Error('Missing local Orca endpoint')
  if (wanted === 'unix') {
    const info = await lstat(address)
    if (!info.isSocket() || info.uid !== process.getuid?.()) throw new Error('Unexpected Orca socket')
  }
  return { address, token: metadata.authToken }
}

export const callOrca: OrcaCall = async (method, params) => {
  if (!supportsRequest(method, params)) throw new Error('Unsupported Workspace Explorer request')
  const { address, token } = await localRoute()
  const id = crypto.randomUUID()
  const stream = createConnection(address)
  const timeout = setTimeout(() => stream.destroy(new Error('Orca timed out')), 15_000)
  try {
    stream.setEncoding('utf8')
    stream.write(JSON.stringify({ id, method, params, authToken: token }) + '\n')
    let buffer = ''
    for await (const part of stream) {
      buffer += part
      if (buffer.length > 32 * 1024 * 1024) throw new Error('Response too large')
      let end = buffer.indexOf('\n')
      while (end !== -1) {
        const line = buffer.slice(0, end).trim()
        buffer = buffer.slice(end + 1)
        end = buffer.indexOf('\n')
        if (!line) continue
        const response = JSON.parse(line)
        if (response.id !== id) continue
        if (response.ok !== true) throw new Error('Orca refused the request')
        return response.result
      }
    }
    throw new Error('Incomplete response')
  } catch {
    // Responses and socket errors can contain local paths or chat text.
    throw new Error(`Orca 未确认操作 (${method})`)
  } finally {
    clearTimeout(timeout)
    stream.destroy()
  }
}
