// Files of a font a plugin contributes. Orca loads such fonts into its own window only, so a panel
// frame cannot see them: the worker reads the files from the plugin's folder and the panel declares them.
import { pluginBytes, pluginJson } from './plugin-files'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve, sep, win32 } from 'node:path'
import { windowsDrivePath } from './paths'
import { findPluginRoot, PLUGINS_DIR, record, type ReadJson } from './apptheme'
import { parseFontAlias } from './fontalias'
import type { FontFace } from './types'

const MIME: Record<string, string> = { woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf' }
/** One face per reply: the host caps what crosses the bridge, and a regular face is about 50 KB. */
const MAX_FACE_BYTES = 150_000

/** Installed fonts belong to the running profile, including non-default installs. */
export function fontPluginsDir(profile = process.env.ORCA_USER_DATA_PATH, platform = process.platform): string {
  if (platform === 'win32') return profile && windowsDrivePath(profile) ? win32.join(profile, 'plugins') : ''
  if (profile && isAbsolute(profile)) return join(profile, 'plugins')
  return platform === 'darwin' ? join(homedir(), PLUGINS_DIR) : ''
}

/** Match the file extension to a bounded font container, not just a MIME hint. */
export function fontContainer(bytes: Uint8Array, mime: string): boolean {
  if (bytes.length < 12 || bytes.length > MAX_FACE_BYTES) return false
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = data.getUint32(0)
  if (mime === 'font/woff2' || mime === 'font/woff') {
    const woff2 = mime === 'font/woff2'
    if (tag !== (woff2 ? 0x774f4632 : 0x774f4646) || bytes.length < (woff2 ? 48 : 44)) return false
    const tables = data.getUint16(12)
    return (
      data.getUint32(8) === bytes.length &&
      tables > 0 &&
      data.getUint16(14) === 0 &&
      data.getUint32(16) <= 8 * 1024 * 1024 &&
      (woff2 ? 48 + tables : 44 + 20 * tables) <= bytes.length
    )
  }
  if (mime === 'font/ttf' ? tag !== 0x00010000 : mime !== 'font/otf' || tag !== 0x4f54544f) return false
  const tables = data.getUint16(4)
  if (!tables || 12 + 16 * tables > bytes.length) return false
  for (let i = 0; i < tables; i++) {
    const base = 12 + 16 * i
    if (data.getUint32(base + 8) + data.getUint32(base + 12) > bytes.length) return false
  }
  return true
}

/**
 * The `index`-th upright face of the font named `alias` (`Family (plugin.key)`), with the number of such faces;
 * null when the font, the plugin or the index is not there. A file that is missing, too big or of an unknown type
 * gives `face: null`, so the caller keeps the other faces. Italic faces are skipped: the panel draws none.
 */
export async function readFontFace(
  alias: string,
  index: number,
  pluginsDir: string = fontPluginsDir(),
  readJson: ReadJson = pluginJson(pluginsDir),
  readBytes = (file: string) => pluginBytes(pluginsDir, file, MAX_FACE_BYTES)
): Promise<{ total: number; face: FontFace | null } | null> {
  const parsed = parseFontAlias(alias)
  if (!parsed || !pluginsDir) return null
  const root = await findPluginRoot(pluginsDir, parsed.pluginKey, readJson)
  if (!root) return null
  const fonts = record(record(await readJson(join(root, 'orca-plugin.json')))?.contributes)?.fonts
  const font = Array.isArray(fonts) ? fonts.map(record).find((entry) => entry?.family === parsed.family) : undefined
  const faces = (Array.isArray(font?.faces) ? font.faces.map(record) : []).filter(
    (face) => face?.style === 'normal' || face?.style === undefined
  )
  const face = faces[index]
  if (!face) return null
  const total = faces.length
  if (typeof face.path !== 'string') return { total, face: null }
  // The manifest is data from a plugin: the path must stay inside the plugin's own folder.
  const file = resolve(root, face.path)
  if (!file.startsWith(root + sep)) return { total, face: null }
  const mime = MIME[file.slice(file.lastIndexOf('.') + 1).toLowerCase()]
  if (!mime) return { total, face: null }
  const bytes = await readBytes(file).catch(() => null)
  if (!bytes || !fontContainer(bytes, mime)) return { total, face: null }
  const weight = typeof face.weight === 'string' || typeof face.weight === 'number' ? String(face.weight) : '400'
  return { total, face: { weight, mime, data: Buffer.from(bytes).toString('base64') } }
}
