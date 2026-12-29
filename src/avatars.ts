import type { OrcaCall } from './orca-connection'
import type { Item } from './sessions'

// Orca accepts square PNGs up to 2 MiB. Leave room for the panel response envelope.
const MAX_BYTES = 2 * 1024 * 1024
const MAX_BASE64 = 4 * Math.ceil(MAX_BYTES / 3)
const CHUNK = 640 * 1024

function validPng(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length > MAX_BASE64 ||
    value.length % 4 ||
    !/^[a-zA-Z0-9+/]+={0,2}$/.test(value)
  )
    return false
  const bytes = Buffer.from(value, 'base64')
  if (bytes.length < 45 || bytes.length > MAX_BYTES) return false
  if (![137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82].every((b, i) => bytes[i] === b)) return false
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = header.getUint32(16)
  return width >= 512 && width <= 2000 && width === header.getUint32(20)
}

export function createAvatarReader(call: OrcaCall) {
  const roster = new Map<string, { id: string; version: string }>()
  // Only large images need another chunk. Drop their bytes on completion or expiry.
  const pending = new Map<string, { png: string; version: string; expires: number }>()
  return {
    update(bots: Item[]) {
      roster.clear()
      for (const { key, kind, server, sidebarId, avatar } of bots) {
        if (kind === 'bot' && !server && sidebarId?.startsWith('local/') && avatar?.startsWith('upload:'))
          roster.set(key, { id: sidebarId.slice(6), version: avatar })
      }
      for (const [key, entry] of pending)
        if (entry.expires <= Date.now() || roster.get(key)?.version !== entry.version) pending.delete(key)
    },
    async read(key: string, version: string, offset: number) {
      const bot = roster.get(key)
      if (
        !bot ||
        bot.version !== version ||
        !Number.isInteger(offset) ||
        offset < 0 ||
        offset >= MAX_BASE64 ||
        offset % CHUNK
      )
        return null
      const entry = pending.get(key)
      let png = entry?.version === version && entry.expires > Date.now() ? entry.png : null
      if (!png) {
        try {
          const reply = (await call('bots.avatar.read', { botId: bot.id })) as { png?: unknown; avatar?: unknown }
          if (reply.avatar !== version || roster.get(key)?.version !== version || !validPng(reply.png)) return null
          png = reply.png
        } catch {
          return null
        }
      }
      if (offset >= png.length) return null
      const more = offset + CHUNK < png.length
      if (more) {
        if (pending.size >= 4 && !pending.has(key)) pending.delete(pending.keys().next().value!)
        pending.set(key, { png, version, expires: Date.now() + 15000 })
      } else pending.delete(key)
      return { data: png.slice(offset, offset + CHUNK), more }
    }
  }
}
