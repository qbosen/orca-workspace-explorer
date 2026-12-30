// Project icons and badge colours. The plugin host API leaves them out of `project.list`, so they
// come from `orca project list --json`, whose rows carry `repoIcon` and `badgeColor`.
import { execFile } from 'node:child_process'
import { childEnv, findCommand } from './catalog/run'
import { assignMarks } from './repo-mark'
import type { ProjectLook } from './tree'
import { embeddedIcon, type ProjectIcon } from './types'
import { downloadIcon, iconUrl } from './remote-icons'

type LooksLoader = () => Promise<Map<string, ProjectLook>>
export type LooksCache = ReturnType<typeof createLooksCache>

const APP_CLI = '/Applications/Orca.app/Contents/Resources/bin/orca'
const TIMEOUT_MS = 15_000
const MAX_BUFFER = 64 * 1024 * 1024

function iconOf(value: unknown, remote: boolean): ProjectIcon | undefined {
  if (!value || typeof value !== 'object') return undefined
  const icon = value as Record<string, unknown>
  if (icon.type === 'lucide' && typeof icon.name === 'string') return { type: 'lucide', name: icon.name }
  if (icon.type === 'emoji' && typeof icon.emoji === 'string') return { type: 'emoji', emoji: icon.emoji }
  if (
    icon.type === 'image' &&
    typeof icon.src === 'string' &&
    (embeddedIcon(icon.src) || (remote && iconUrl(icon.src)))
  )
    return { type: 'image', src: icon.src }
  if (icon.type === 'letters' && typeof icon.text === 'string') return { type: 'letters', text: icon.text }
  return undefined
}

/**
 * Looks keyed by repository uuid, the id the host API gives a project. One CLI row can cover several
 * repositories (`sourceRepoIds`), and they share its icon.
 */
export function parseLooks(stdout: string, remote = false): Map<string, ProjectLook> {
  const looks = new Map<string, ProjectLook>()
  let rows: unknown
  try {
    rows = (JSON.parse(stdout) as { result?: { projects?: unknown } }).result?.projects
  } catch {
    return looks
  }
  if (!Array.isArray(rows)) return looks
  const list = (rows as Record<string, unknown>[]).filter((row) => row && typeof row === 'object')
  const keyOf = (row: Record<string, unknown>, index: number): string =>
    typeof row.id === 'string' ? row.id : `\0${index}`
  const marks = assignMarks(
    list.map((row, index) => ({
      id: keyOf(row, index),
      displayName: typeof row.displayName === 'string' ? row.displayName : '',
      createdAt: typeof row.createdAt === 'number' ? row.createdAt : 0,
      icon: iconOf(row.repoIcon, remote),
      badgeColor: row.badgeColor
    }))
  )
  for (const [index, row] of list.entries()) {
    const look: ProjectLook = { ...marks.get(keyOf(row, index)) }
    const ids = Array.isArray(row.sourceRepoIds) ? row.sourceRepoIds : []
    for (const id of [row.id, ...ids]) if (typeof id === 'string') looks.set(id.replace(/^repo:/, ''), look)
  }
  return looks
}

const remoteImages = new Map<string, Promise<string | null>>()
async function inlineRemoteIcons(looks: Map<string, ProjectLook>, allowed: () => Promise<boolean>): Promise<void> {
  const pending = [...new Set(looks.values())].filter(
    (look) => look.icon?.type === 'image' && !embeddedIcon(look.icon.src)
  )
  await Promise.all(
    Array.from({ length: Math.min(4, pending.length) }, async () => {
      for (let look = pending.pop(); look; look = pending.pop()) {
        if (look.icon?.type !== 'image') continue
        const src = look.icon.src
        let request = remoteImages.get(src)
        if (!request) {
          if (remoteImages.size >= 64) remoteImages.delete(remoteImages.keys().next().value!)
          // A revoked permission must not leave a permanent negative cache entry.
          let revoked = false
          request = downloadIcon(src, fetch, async () => {
            revoked = !(await allowed())
            return !revoked
          }).finally(() => {
            if (revoked && remoteImages.get(src) === request) remoteImages.delete(src)
          })
          remoteImages.set(src, request)
        }
        const data = await request
        if (data) look.icon = { type: 'image', src: data }
        else delete look.icon
      }
    })
  )
}

const lookSignature = (looks: Map<string, ProjectLook>): string => JSON.stringify([...looks])

/**
 * Looks change almost never, but loading them costs a CLI call (about a second, more with favicons).
 * Every call answers from memory at once, `null` until the first load is done, and refreshes in the
 * background; `onChange` fires when a refresh brings different looks. A failed refresh (empty result)
 * keeps the earlier looks.
 */
export function createLooksCache(
  load: LooksLoader = fetchLooks,
  onChange: () => void = () => {}
): () => Map<string, ProjectLook> | null {
  let looks: Map<string, ProjectLook> | null = null
  let signature = ''
  let running: Promise<void> | null = null
  const settle = (fresh: Map<string, ProjectLook>): void => {
    if (fresh.size === 0 && looks) return
    const next = lookSignature(fresh)
    const changed = !looks || next !== signature
    looks = fresh
    signature = next
    if (changed) onChange()
  }
  return () => {
    running ??= load()
      .catch(() => new Map<string, ProjectLook>())
      .then(settle)
      .finally(() => {
        running = null
      })
    return looks
  }
}

/** Never rejects: without the CLI every project simply keeps Orca's default icon. */
export async function fetchLooks(allowed: () => Promise<boolean> = async () => false): Promise<Map<string, ProjectLook>> {
  const remote = await allowed()
  const cli = findCommand(['orca'], [APP_CLI])
  if (!cli) return Promise.resolve(new Map())
  return new Promise((resolve) => {
    execFile(
      cli,
      ['project', 'list', '--json'],
      { timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER, env: childEnv() },
      (error, stdout) => {
        if (error) return resolve(new Map())
        const looks = parseLooks(stdout, remote)
        if (!remote) return resolve(looks)
        inlineRemoteIcons(looks, allowed).then(
          () => resolve(looks),
          () => resolve(new Map())
        )
      }
    )
  })
}
