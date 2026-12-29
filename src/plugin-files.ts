// Only read regular files under the installed plugins directory. Reject links
// even inside a package: otherwise one plugin could point at another's files.
import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'

export type ReadJson = (path: string) => Promise<unknown>

export function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

/** The installed folder of a plugin: `plugins.lock.json` names the version, its `contentHash` is the folder name. */
export async function findPluginRoot(pluginsDir: string, pluginKey: string, readJson: ReadJson): Promise<string | null> {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(pluginKey)) return null
  const lock = record(record(await readJson(join(pluginsDir, 'plugins.lock.json')))?.plugins)
  const contentHash = record(lock?.[pluginKey])?.contentHash
  if (typeof contentHash !== 'string' || !/^[0-9a-f]+$/.test(contentHash)) return null
  return resolve(pluginsDir, pluginKey, contentHash)
}

export async function pluginBytes(pluginsDir: string, file: string, limit: number): Promise<Uint8Array | null> {
  const root = resolve(pluginsDir)
  if (!resolve(file).startsWith(root + sep)) return null
  const parent = await realpath(dirname(root))
  const expected = resolve(parent, basename(root), relative(root, file))
  if ((await realpath(expected)) !== expected) return null
  const before = await lstat(expected)
  if (!before.isFile() || before.size > limit) return null
  const handle = await open(expected, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > limit || stat.ino !== before.ino || stat.dev !== before.dev) return null
    if ((await realpath(expected)) !== expected) return null
    // Never buffer past the initial size, even if a writer grows the file.
    const bytes = new Uint8Array(stat.size)
    for (let offset = 0; offset < bytes.length; ) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) return null
      offset += bytesRead
    }
    return (await handle.stat()).size === bytes.length ? bytes : null
  } finally {
    await handle.close()
  }
}

export function pluginJson(pluginsDir: string) {
  return async (file: string): Promise<unknown> => {
    const bytes = await pluginBytes(pluginsDir, file, 2 * 1024 * 1024)
    return bytes ? JSON.parse(new TextDecoder().decode(bytes)) : null
  }
}
