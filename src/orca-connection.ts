// This worker uses only Orca's local line-delimited protocol. No panel-provided
// method names, arbitrary host endpoints, remote credentials or mutation retries.
import { readFile, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { createConnection } from 'node:net'
import { windowsDrivePath } from './paths'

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

type RuntimeMetadata = {
  authToken?: string
  pid?: number
  runtimeId?: string
  transports?: { kind: string; endpoint: string }[]
}

// Match Orca's createRuntimeTransportMetadata (1.4.326) exactly. The profile
// identifies the runtime. Never hand an arbitrary pipe or network path to net.
export function localEndpoint(metadata: RuntimeMetadata, platform: string): string | null {
  const windows = platform === 'win32'
  if (!Array.isArray(metadata?.transports)) return null
  const matches = metadata.transports.filter(t => t?.kind === (windows ? 'named-pipe' : 'unix'))
  const endpoint = matches[0]?.endpoint
  if (matches.length !== 1 || typeof endpoint !== 'string' || !endpoint) return null
  if (!windows) return endpoint
  const { pid, runtimeId } = metadata
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid <= 0 || pid > 0xffffffff ||
      typeof runtimeId !== 'string') return null
  const suffix = runtimeId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 4)
  return suffix && endpoint === `\\\\.\\pipe\\orca-${pid}-${suffix}` ? endpoint : null
}

async function localRoute() {
  const root = process.env.ORCA_USER_DATA_PATH
  const windows = process.platform === 'win32'
  if (!root || (windows && !windowsDrivePath(root))) throw new Error('Orca profile is unavailable')
  const path = join(root, 'orca-runtime.json')
  if (windows && !(await lstat(path)).isFile()) throw new Error('Unexpected Orca metadata file')
  const metadata = JSON.parse(await readFile(path, 'utf8')) as RuntimeMetadata
  const address = localEndpoint(metadata, process.platform)
  if (!address || typeof metadata.authToken !== 'string' || !metadata.authToken.trim())
    throw new Error('Missing local Orca endpoint')
  if (!windows) {
    const info = await lstat(address)
    if (!info.isSocket() || !process.getuid || info.uid !== process.getuid()) throw new Error('Unexpected Orca socket')
  }
  return { address, token: metadata.authToken }
}

export const callOrca: OrcaCall = async (method, params) => {
  if (!supportsRequest(method, params)) throw new Error('Unsupported Workspace Explorer request')
  const { address, token } = await localRoute().catch(() => {
    // A malformed metadata document may put part of the credential in a parse error.
    throw new Error('Missing local Orca endpoint')
  })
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
