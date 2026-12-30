// The plugin's worker. Orca transpiles this file when it loads: no build step. The panel
// cannot call the workspace APIs itself, so it asks the worker.
import { homedir } from 'node:os'
import type { OrcaWorkerApi } from 'orca/worker'
import './protocol'
import { platformFeatures } from './platform'
import { sessionService } from './session-source'
import { createBackup } from './config-backup'
import { DISPLAY_KEY } from './panel/local-config'
import { parseDisplay } from './panel/display'
import type { probeModels } from './catalog/probe'
import { readSidebarLooks } from './apptheme'
import { createLooksCache, fetchLooks, type LooksCache } from './appearance'
import { fetchInstalledAgents } from './agents'
import { buildTree } from './tree'
import { createCatalogs } from './catalog/catalogs'
import { launchAgent } from './launch'
import { agentKeys, fetchCliAgents, latestByPath, resolveAgentPaths, titleOf, type CliAgent } from './titles'
import { workspaceSuffix } from './paths'
import { openNewWorktreeDialog } from './newworktree'
import { deleteWorkspace, setWorkspaceUnread } from './worktree'
import { readFontFace } from './pluginfont'
import { demoConfig, demoTexts, demoTree, isDemoMode } from './demo'
import { THREADS_KEY, REMOTE_ICONS_KEY, type AgentText, type ProjectTree } from './types'

async function loadTree(orca: OrcaWorkerApi, looks: LooksCache, catalogIds: Set<string>): Promise<ProjectTree> {
  const [projects, workspaces] = await Promise.all([
    orca.host.call('project.list', {}),
    orca.host.call('workspace.list', { includeStatus: true })
  ])
  if (platformFeatures.workspaceCatalogs) {
    catalogIds.clear()
    for (const row of workspaces.workspaces) catalogIds.add(row.id)
  }
  const known = looks()
  const nodes = buildTree(projects.projects, workspaces.workspaces, homedir() || null, known ?? new Map())
  return known ? { nodes } : { nodes, looksPending: true as const }
}

function invalidParams(message: string): Error {
  return Object.assign(new Error(message), { code: 'invalid_params' })
}

function requireId(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) throw invalidParams(`${name} is required`)
  return value
}

/** Agent ids are what `orca agent launch --agent` takes: short lower-case words. */
function requireAgent(value: unknown): string {
  const agent = requireId(value, 'agent')
  if (!/^[a-z0-9-]+$/.test(agent)) throw invalidParams('agent is not a valid id')
  return agent
}

/**
 * The title and last reply of each workspace's latest agent, by workspace id. The CLI lists chats and terminal agents alike and is asked first;
 * without it, one `agents.list` per workspace gives the terminal agents (a workspace whose list fails is left out).
 */
export async function loadTitles(orca: OrcaWorkerApi, fetchAgents: () => Promise<CliAgent[] | null> = fetchCliAgents): Promise<Record<string, AgentText>> {
  const [{ workspaces }, cli] = await Promise.all([orca.host.call('workspace.list', {}), fetchAgents()])
  if (cli?.length === 0) return {}
  const key = cli ? agentKeys() : null
  const byPath = cli && key ? latestByPath(await resolveAgentPaths(cli, key)) : null
  const found = await Promise.all(
    workspaces.map(async ({ id, path, projectId, hostId }) => {
      if (byPath && key) return [id, byPath.get(await key(path, workspaceSuffix(id), projectId, hostId))] as const
      const { agents } = await orca.host.call('agents.list', { workspaceId: id }).catch(() => ({ agents: [] }))
      const title = titleOf(agents)
      return [id, title ? { title } : undefined] as const
    })
  )
  return Object.fromEntries(found.filter((entry): entry is readonly [string, AgentText] => entry[1] !== undefined))
}

type WorkerServices = {
  looks?: typeof fetchLooks
  texts?: typeof loadTitles
  models?: typeof probeModels
  launch?: typeof launchAgent
}

export default function activate(orca: OrcaWorkerApi, services: WorkerServices = {}): void {
  let displayWrite: Promise<void> | undefined
  const catalogIds = new Set<string>()
  function catalogTarget(id: string | undefined) {
    if (id === undefined) return undefined
    if (!catalogIds.has(id)) throw invalidParams('Unknown catalog workspace')
    return id
  }
  const backup = createBackup(orca.storage)
  orca.panels.handle('platform.get', () => platformFeatures)
  orca.panels.handle('preferences.prepare', async () => {
    try {
      if (isDemoMode()) return { restored: 0 }
      return { restored: (await backup.prepare()).restored }
    } catch {
      throw new Error('无法核对本地备份，已保留 Orca 中的设置。请检查本地配置目录。')
    }
  })
  orca.panels.handle('preferences.write', async ({ key, value }) => {
    const write = backup.write(key, value)
    if (key === DISPLAY_KEY) displayWrite = write
    await write
    return { ok: true as const }
  })
  orca.panels.handle('preferences.previewImport', async () => {
    if (isDemoMode()) throw Error('Unavailable in demo mode')
    try {
      return await backup.previewImport()
    } catch {
      throw Error('Source backup unavailable')
    }
  })
  orca.panels.handle('preferences.applyImport', async ({ token }) => {
    if (isDemoMode() || typeof token !== 'string') throw Error('Import unavailable')
    try {
      return await backup.applyImport(token)
    } catch {
      throw Error('Import failed')
    }
  })
  orca.panels.handle('preferences.backup', async () => {
    try {
      if (isDemoMode()) return { saved: false }
      return { saved: (await backup.save()).saved }
    } catch {
      throw new Error('设置已写入 Orca，但未能更新本地备份。请检查本地配置目录。')
    }
  })
  const sessions = sessionService(orca.host, async () => (await orca.storage.get(THREADS_KEY)) === true)
  orca.panels.handle('sessions.load', () => isDemoMode()
    ? { workspaces: {}, bots: [], groups: [], threads: [], partial: false, warnings: [] }
    : sessions.load())
  orca.panels.handle('sessions.avatar', ({ key, version, offset }) => isDemoMode() ? null : sessions.avatar(key, version, offset))
  orca.panels.handle('sessions.open', ({ key }) => sessions.open(requireId(key, 'key')))
  const looks = createLooksCache(
    () => (services.looks ?? fetchLooks)(async () => (await orca.storage.get(REMOTE_ICONS_KEY).catch(() => false)) === true),
    () => orca.panels.post('tree.changed', {})
  )
  orca.panels.handle('tree.load', () => {
    const cfg = demoConfig()
    return cfg ? demoTree(Date.now(), cfg) : loadTree(orca, looks, catalogIds)
  })

  orca.panels.handle('font.face', ({ alias, index }) =>
    readFontFace(requireId(alias, 'alias'), Number.isInteger(index) && index >= 0 ? index : 0)
  )
  orca.panels.handle('agents.text', async ({ includeMessage }) => {
    const display = displayWrite
    const demo = isDemoMode()
    const texts = demo ? demoTexts() : await (services.texts ?? loadTitles)(orca)
    // The CLI may have been blocked while the panel changed detail mode.
    let preview = demo && includeMessage === true
    if (!demo && includeMessage === true && display === displayWrite) {
      try {
        await display
        const stored = await orca.storage.get(DISPLAY_KEY)
        preview = display === displayWrite && parseDisplay(stored).detail === 'message'
      } catch {
        // With no confirmation of the current mode, return only the title.
      }
    }
    if (!preview) {
      for (const text of Object.values(texts)) {
        delete text.message
        delete text.messageAt
      }
    }
    return texts
  })
  orca.panels.handle('agents.installed', params => fetchInstalledAgents(catalogTarget(params?.workspaceId)))
  orca.panels.handle('theme.get', async () => platformFeatures.sidebarTheme ? readSidebarLooks() : { light: null, dark: null })

  orca.panels.handle('workspace.open', async ({ workspaceId }) => {
    const id = requireId(workspaceId, 'workspaceId')
    sessions.cancelPendingPick()
    const reply = await orca.host.call('workspace.open', { workspaceId: id })
    if (reply?.opened !== true) throw new Error('Orca 未确认打开工作区。')
    return { opened: true as const }
  })

  orca.panels.handle('workspace.rename', async ({ workspaceId, name }) => {
    const trimmed = typeof name === 'string' ? name.trim() : ''
    if (trimmed.length === 0) throw invalidParams('name is required')
    return orca.host.call('workspace.rename', { workspaceId: requireId(workspaceId, 'workspaceId'), name: trimmed })
  })

  orca.panels.handle('workspace.setUnread', async ({ workspaceId, unread }) => {
    if (typeof unread !== 'boolean') throw invalidParams('unread must be a boolean')
    await setWorkspaceUnread(requireId(workspaceId, 'workspaceId'), unread)
    return { ok: true as const }
  })

  orca.panels.handle('workspace.delete', async ({ workspaceId, force }) => {
    await deleteWorkspace(requireId(workspaceId, 'workspaceId'), force === true)
    return { ok: true as const }
  })

  orca.panels.handle('terminal.launch', async ({ workspaceId }) => {
    const id = requireId(workspaceId, 'workspaceId')
    sessions.cancelPendingPick()
    const { terminalId } = await orca.host.call('terminal.create', { workspaceId: id })
    // The create call opens the terminal in the background; this brings its pane to the front.
    const focus = await orca.host.call('terminal.focus', { terminalId }).catch(() => null)
    if (!focus?.focused) throw new Error('终端已创建，Orca 尚未确认聚焦。请先检查原工作区。')
    return { terminalId }
  })

  orca.panels.handle('agent.launch', async (launch) => {
    sessions.cancelPendingPick()
    const { surface, ...options } = launch
    await (services.launch ?? launchAgent)({
      ...options,
      ...(surface === 'terminal' || surface === 'chat' ? { surface } : {}),
      workspaceId: requireId(launch.workspaceId, 'workspaceId'),
      agent: requireAgent(launch.agent)
    })
    return { launched: true as const }
  })

  orca.panels.handle('worktree.new', async ({ workspaceId }) => {
    if (!platformFeatures.workspaceDialog) throw new Error('当前平台请从 Orca 新建工作区。')
    const current = sessions.cancelPendingPick()
    const id = workspaceId === undefined ? null : requireId(workspaceId, 'workspaceId')
    // Resolve the launcher and shortcut before changing the selected workspace.
    await openNewWorktreeDialog(async () => {
      if (!current()) return false
      if (!id) return true
      if (!(await orca.host.call('workspace.open', { workspaceId: id }))?.opened) return false
      // A successful open can precede the desktop switch. Only poll reads.
      for (const ms of [0, 80, 160, 320, 500, 800]) {
        if (ms) await new Promise(resolve => setTimeout(resolve, ms))
        if (!current()) return false
        if ((await orca.host.call('workspace.readContext', {}))?.workspaceId === id) return current()
      }
      return false
    })
    return { opened: true as const }
  })

  const catalogs = createCatalogs(orca, Date.now, services.models)
  orca.panels.handle('models.get', ({ agent, refresh, workspaceId }) =>
    catalogs.get(requireAgent(agent), refresh === true, catalogTarget(workspaceId)))
}
