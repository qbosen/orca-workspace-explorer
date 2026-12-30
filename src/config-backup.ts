// Worker only. All paths are derived from the local Orca profile, never from the panel.
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { windowsDrivePath } from './paths'
import { lstat, mkdir, open, readdir, realpath, rename, rm } from 'node:fs/promises'
import type { JsonValue, StorageApi } from 'orca'
import { pluginBytes } from './plugin-files'
import {
  preferenceKeys,
  inlineKinds,
  FAVORITES_KEY,
  COLLAPSED_KEY,
  DISPLAY_KEY,
  HIDDEN_KEY,
  MANUAL_ORDER_KEY,
  FAVORITES_IN_MAIN_KEY,
  INLINE_CHILDREN_KEY,
  LANGUAGE_KEY,
  TABS_KEY,
  LEGACY_FLOATING_KEY,
  BOT_SORT_KEY,
  SPLIT_KEY
} from './panel/local-config'
import { PANE_KEY, LAYOUT_KEY } from './panel/favorite-tree'
import { GROUPS_STORAGE_KEY } from './panel/groups'
import { validTabs } from './panel/conversation-tabs'
import { parseDisplay } from './panel/display'

type Store = Pick<StorageApi, 'get' | 'set' | 'keys' | 'delete'>
type Values = Record<string, JsonValue>
const MAX_BYTES = 5 * 1024 * 1024
const HISTORY = 20
const namedVersion = /^snapshot-\d{13}-[0-9a-f-]{36}\.json$/
const digest = (text: string) => createHash('sha256').update(text).digest('hex')
const isObject = (v: unknown): v is Values => !!v && typeof v === 'object' && !Array.isArray(v)
const strings = (v: unknown) => Array.isArray(v) && v.every((s) => typeof s === 'string')
const preference = (key: string) => preferenceKeys.some((k) => k === key) || /^last:[a-z0-9-]{1,96}$/.test(key)
const only = (v: Values, allowed: string[]) => Object.keys(v).every((k) => allowed.includes(k))

// Keep caches, text previews, prompts, permissions and unknown future storage keys out of backups.
function valid(key: string, v: JsonValue) {
  if (!preference(key) || Buffer.from(JSON.stringify(v), 'utf8').length > 256 * 1024) return false
  switch (key) {
    case FAVORITES_KEY:
    case HIDDEN_KEY:
    case COLLAPSED_KEY:
      return strings(v)
    case LAYOUT_KEY:
      return (
        Array.isArray(v) &&
        v.every(
          (n) =>
            isObject(n) &&
            only(n, ['id', 'parent', 'name', 'folded']) &&
            typeof n.id === 'string' &&
            typeof n.parent === 'string' &&
            (n.name === undefined || typeof n.name === 'string') &&
            (n.folded === undefined || typeof n.folded === 'boolean')
        )
      )
    case GROUPS_STORAGE_KEY:
      return (
        Array.isArray(v) &&
        v.every(
          (g) =>
            isObject(g) &&
            only(g, ['id', 'name', 'projects', 'color']) &&
            typeof g.id === 'string' &&
            typeof g.name === 'string' &&
            strings(g.projects) &&
            (g.color === undefined || typeof g.color === 'string')
        )
      )
    case MANUAL_ORDER_KEY:
      return isObject(v) && only(v, ['flat', 'folder']) && strings(v.flat) && strings(v.folder)
    case DISPLAY_KEY: {
      if (!isObject(v)) return false
      const parsed = parseDisplay(v)
      return Object.entries(v).every(
        ([k, value]) => Object.hasOwn(parsed, k) && parsed[k as keyof typeof parsed] === value
      )
    }
    case LANGUAGE_KEY:
      return v === 'zh' || v === 'en'
    case INLINE_CHILDREN_KEY:
      return typeof v === 'boolean' || (isObject(v) && only(v, [...inlineKinds]) && inlineKinds.every(k => typeof v[k] === 'boolean'))
    case TABS_KEY:
      return validTabs(v)
    case LEGACY_FLOATING_KEY:
    case FAVORITES_IN_MAIN_KEY:
      return typeof v === 'boolean'
    case PANE_KEY:
      return v === 'favorites' || v === 'main'
    case SPLIT_KEY:
      return typeof v === 'number' && v >= 0.1 && v <= 0.9
    case BOT_SORT_KEY:
      return v === '原生分组' || v === '名称' || v === '最近活动'
    default:
      return (
        key.startsWith('last:') &&
        isObject(v) &&
        only(v, ['model', 'effort']) &&
        Object.values(v).every((x) => typeof x === 'string')
      )
  }
}

export async function profileDirectory(homePath = homedir(), profile = process.env.ORCA_USER_DATA_PATH) {
  if (!profile || !isAbsolute(profile) || (process.platform === 'win32' && !windowsDrivePath(profile)))
    throw Error('Profile unavailable')
  const home = await realpath(homePath)
  if (process.platform === 'win32' && !windowsDrivePath(home)) throw Error('Home unavailable')
  const config = join(home, '.config')
  await mkdir(config, { recursive: true, mode: 0o700 })
  const configRoot = await realpath(config)
  const profileRoot = await realpath(profile)
  if (process.platform === 'win32' && (!windowsDrivePath(configRoot) || !windowsDrivePath(profileRoot)))
    throw Error('Local profile required')
  const root = join(configRoot, 'workspace-explorer-dev')
  await ensurePrivate(root)
  return join(root, digest(profileRoot).slice(0, 16))
}

async function ensurePrivate(dir: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 })
  await checkPrivate(dir)
}

async function checkPrivate(dir: string) {
  const st = await lstat(dir)
  if (
    !st.isDirectory() ||
    st.isSymbolicLink() ||
    (process.getuid && (st.uid !== process.getuid() || (st.mode & 0o077) !== 0))
  )
    throw Error('Unsafe backup directory')
}

async function atomicWrite(dir: string, name: string, content: string) {
  const temp = join(dir, '.config-' + crypto.randomUUID() + '.tmp')
  const file = await open(temp, 'wx', 0o600)
  try {
    try {
      await file.writeFile(content, 'utf8')
      await file.sync()
    } finally {
      await file.close()
    }
    await rename(temp, join(dir, name))
  } finally {
    await rm(temp, { force: true })
  }
}

async function readVersion(dir: string, name: string): Promise<Values | null> {
  const path = join(dir, name)
  const st = await lstat(path)
  if (!st.isFile() || st.isSymbolicLink() || (process.getuid && st.uid !== process.getuid()))
    throw Error('Unsafe snapshot')
  const bytes = await pluginBytes(dir, path, MAX_BYTES)
  if (!bytes) return null
  let data: unknown
  try {
    data = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return null
  }
  if (!isObject(data) || data.version !== 1 || typeof data.savedAt !== 'string' || !isObject(data.values)) return null
  const { version, savedAt, values } = data
  if (
    digest(JSON.stringify({ version, savedAt, values })) !== data.sha256 ||
    !Object.entries(values).every(([k, v]) => valid(k, v))
  )
    return null
  return values
}

async function latest(dir: string) {
  const files = await readdir(dir)
  const history = files
    .filter((name) => namedVersion.test(name))
    .sort()
    .reverse()
  const primary = files.includes('config.json') ? await readVersion(dir, 'config.json') : null
  let prior = primary
  if (!prior)
    for (const name of history) {
      prior = await readVersion(dir, name)
      if (prior) break
    }
  if (!prior && (history.length || files.includes('config.json'))) throw Error('No intact backup')
  return { dir, history, primary, prior, files }
}

type Snapshot = Awaited<ReturnType<typeof latest>>

async function writeSnapshot({ dir, history, primary, prior }: Snapshot, values: Values) {
  if (!Object.keys(values).length && !prior?.[TABS_KEY]) return false
  const ordered = Object.fromEntries(
    Object.keys(values)
      .sort()
      .map((k) => [k, values[k]])
  )
  if (primary && history.length && JSON.stringify(primary) === JSON.stringify(ordered))
    return false

  const next = Math.max(Date.now(), Number(history[0]?.split('-')[1] ?? 0) + 1)
  const body = { version: 1, savedAt: new Date(next).toISOString(), values: ordered }
  const text = JSON.stringify({ ...body, sha256: digest(JSON.stringify(body)) }, null, 2) + '\n'
  if (Buffer.from(text, 'utf8').length > MAX_BYTES) throw Error('Preferences too large')
  // Pin the last populated snapshot across a complete clear. This never triggers
  // automatic recovery: an explicitly empty list is an intentional preference.
  if (
    prior &&
    Array.isArray(prior[FAVORITES_KEY]) &&
    prior[FAVORITES_KEY].length &&
    Array.isArray(ordered[FAVORITES_KEY]) &&
    !ordered[FAVORITES_KEY].length
  ) {
    const previous = { ...prior }
    delete previous[TABS_KEY]
    const keep = { version: 1, savedAt: body.savedAt, values: previous }
    await atomicWrite(
      dir,
      'before-clear.json',
      JSON.stringify({ ...keep, sha256: digest(JSON.stringify(keep)) }, null, 2) + '\n'
    )
  }
  await atomicWrite(dir, 'snapshot-' + next + '-' + crypto.randomUUID() + '.json', text)
  await atomicWrite(dir, 'config.json', text)
  for (const name of history.slice(HISTORY - 1)) await rm(join(dir, name), { force: true })
  return true
}

// Only an explicit preview or confirmation reads the peer's current snapshots.
// Never create a peer directory or silently fall back to a historical snapshot.
async function readPeer(local: string): Promise<Values> {
  const root = join(dirname(dirname(local)), 'workspace-explorer')
  const dir = join(root, basename(local))
  await checkPrivate(root)
  await checkPrivate(dir)
  const files = await readdir(dir)
  const values: Values = {}
  if (files.includes('config.json')) {
    const main = await readVersion(dir, 'config.json')
    if (!main) throw Error('Invalid source snapshot')
    Object.assign(values, main)
  }
  if (files.includes('tabs')) {
    const tabs = join(dir, 'tabs')
    await checkPrivate(tabs)
    const saved = await readVersion(tabs, 'config.json')
    if (!saved?.[TABS_KEY] || Object.keys(saved).length !== 1) throw Error('Invalid source tabs')
    values[TABS_KEY] = saved[TABS_KEY]
  }
  if (!Object.keys(values).length) throw Error('No source snapshot')
  return values
}

// A single writer handles all panels. Recover absent keys on startup, never overlay
// a saved empty list or turn an unreadable store into a new empty snapshot.
export function createBackup(store: Store, directory: () => Promise<string> = profileDirectory) {
  let tail: Promise<unknown> = Promise.resolve()
  function queue<T>(action: () => Promise<T>) {
    const result = tail.then(action)
    tail = result.catch(() => {})
    return result
  }

  async function sync(recover: boolean) {
    const dir = await directory()
    await ensurePrivate(dir)
    const main = await latest(dir)
    const values: Values = {}
    let restored = 0
    const keys = (await store.keys()).filter(preference).sort()
    for (const key of keys) {
      const value = await store.get(key)
      if (!valid(key, value)) throw Error('Invalid stored preference')
      values[key] = value
    }
    // The 0.5.15 reader rejects a whole snapshot if any key is unfamiliar.
    // Keep tab history separate and import inline layouts from pre-release builds.
    const prior = { ...main.prior }
    const tabDir = join(dir, 'tabs')
    const hasTabs = main.files.includes('tabs')
    let tabs: Snapshot | undefined
    if (hasTabs || prior[TABS_KEY] || values[TABS_KEY]) {
      await ensurePrivate(tabDir)
      tabs = await latest(tabDir)
      if (tabs.prior) {
        if (!tabs.prior[TABS_KEY] || Object.keys(tabs.prior).length !== 1) throw Error('Invalid tab snapshot')
        prior[TABS_KEY] = tabs.prior[TABS_KEY]
      }
    }
    for (const [key, value] of Object.entries(prior)) {
      if (Object.hasOwn(values, key)) continue
      if (!recover) throw Error('Missing preference')
      // Older frames write directly, then enqueue a backup. A signal received
      // during the read invalidates its missing-key result.
      const beforeRead = tail
      let current = await store.get(key)
      if (current === null && beforeRead !== tail) current = await store.get(key)
      if (current === null) {
        await store.set(key, value)
        restored++
      } else if (!valid(key, current)) throw Error('Invalid stored preference')
      values[key] = current ?? value
    }
    // Save the new copy before replacing a primary that still holds the inline layout.
    const tabSaved = tabs && values[TABS_KEY] && await writeSnapshot(tabs, { [TABS_KEY]: values[TABS_KEY] })
    delete values[TABS_KEY]
    const mainSaved = await writeSnapshot(main, values)
    return { restored, saved: mainSaved || !!tabSaved }
  }

  async function importPlan() {
    const source = await readPeer(await directory())
    const previous: Values = {}
    const changes: Values = {}
    for (const key of preferenceKeys) {
      if (!Object.hasOwn(source, key) || key === LEGACY_FLOATING_KEY) continue
      if (key === LAYOUT_KEY && !Object.hasOwn(source, FAVORITES_KEY)) continue
      const old = await store.get(key)
      if (old !== null && !valid(key, old)) throw Error('Invalid destination')
      let value = source[key]
      // Message previews are a privacy choice, even though they live inside display settings.
      if (key === DISPLAY_KEY && isObject(value)) value = { ...value, detail: parseDisplay(old).detail }
      if (JSON.stringify(value) === JSON.stringify(old)) continue
      changes[key] = value
      if (old !== null) previous[key] = old
    }
    const favorites = changes[FAVORITES_KEY]
    const summary = {
      token: digest(JSON.stringify({ changes, previous })),
      changed: Object.keys(changes).length,
      replaced: Object.keys(previous).length,
      favorites: Array.isArray(favorites) ? favorites.length : null,
      tabs: Object.hasOwn(changes, TABS_KEY)
    }
    return { summary, changes, previous }
  }

  return {
    previewImport: () => queue(async () => (await importPlan()).summary),
    applyImport: (token: string) => queue(async () => {
      const { summary, changes, previous } = await importPlan()
      if (!summary.changed || token !== summary.token) throw Error('Preview expired')
      await sync(false)
      const written: string[] = []
      try {
        for (const [key, value] of Object.entries(changes)) {
          await store.set(key, value)
          written.push(key)
        }
      } catch (error) {
        for (const key of written.reverse()) {
          if (Object.hasOwn(previous, key)) await store.set(key, previous[key])
          else await store.delete(key)
        }
        throw error
      }
      // The store is authoritative. A failed backup must not undo a completed import.
      return { backedUp: await sync(false).then(() => true, () => false) }
    }),
    // All panels share this worker. Orca storage has no atomic "set if missing".
    write: (key: string, value: JsonValue) => queue(async () => {
      if (typeof key !== 'string' || value === undefined || !valid(key, value)) throw Error('Invalid preference')
      await store.set(key, value)
    }),
    prepare: () => queue(() => sync(true)),
    save: () => queue(() => sync(false))
  }
}
