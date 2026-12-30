// HTTPS project icons are opt-in. Only the standard Orca service routes
// are supported. A redirect must independently pass the same checks.
const LIMIT = 256 * 1024
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
export function iconUrl(raw: string, base?: URL): URL | null {
  try {
    const url = new URL(raw, base)
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return null
    if (
      url.hostname === 'github.com' &&
      /^\/[a-z0-9-]{1,39}\.png$/i.test(url.pathname) &&
      /^\?size=64$/.test(url.search)
    )
      return url
    if (
      url.hostname === 'avatars.githubusercontent.com' &&
      /^\/u\/\d+$/.test(url.pathname) &&
      /^(?:\?(?:[sv]=\d+)(?:&[sv]=\d+)?)?$/.test(url.search)
    )
      return url
    if (
      url.hostname === 'www.google.com' &&
      url.pathname === '/s2/favicons' &&
      /^\?domain=[a-z0-9.-]{1,253}&sz=64$/i.test(url.search)
    )
      return url
  } catch {
    // Invalid URL or a scheme we do not support.
  }
  return null
}

export async function downloadIcon(
  raw: string,
  request: typeof fetch = fetch,
  allowed?: () => Promise<boolean>
): Promise<string | null> {
  const signal = AbortSignal.timeout(5000)
  let url = iconUrl(raw)
  try {
    for (let hop = 0; url && hop <= 2; hop++) {
      if (allowed && !(await allowed())) return null
      const response = await request(url.href, { signal, redirect: 'manual', credentials: 'omit' })
      const body = response.body
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await body?.cancel()
        const location = response.headers.get('location')
        url = location ? iconUrl(location, url) : null
        continue
      }
      const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? ''
      if (!response.ok || !body || !imageTypes.has(type) || Number(response.headers.get('content-length')) > LIMIT) {
        await body?.cancel()
        return null
      }
      const reader = body.getReader()
      const buffer = new Uint8Array(LIMIT)
      let received = 0
      try {
        for (;;) {
          const chunk = await reader.read()
          if (chunk.done) break
          if (chunk.value.length > LIMIT - received) {
            await reader.cancel()
            return null
          }
          buffer.set(chunk.value, received)
          received += chunk.value.length
        }
      } finally {
        reader.releaseLock()
      }
      return received
        ? 'data:' + type + ';base64,' + Buffer.from(buffer.subarray(0, received)).toString('base64')
        : null
    }
  } catch {
    // Never log a URL. Use the local mark if the host or stream fails.
  }
  return null
}
