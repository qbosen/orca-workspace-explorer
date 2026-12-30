// The panel <-> worker contract, declared once: both sides read it.
import type { AgentLaunch, AgentText, FontFace, InstalledAgent, ModelCatalog, ProjectTree, SidebarLooks } from './types'

import type { JsonValue } from 'orca'
import type { SessionIndex } from './sessions'

export type PlatformFeatures = {
  workspaceDialog: boolean
  floatingThreads: boolean
  sidebarTheme: boolean
  commandKey: boolean
  workspaceCatalogs: boolean
}

declare module 'orca' {
  interface PluginRequests {
    /** Native integrations supported by the worker OS. No consent or profile information. */
    'platform.get': { output: PlatformFeatures }
    /** Snapshot this plugin's preferences. No filenames or backup contents cross the frame boundary. */
    'preferences.prepare': { output: { restored: number } }
    'preferences.write': { input: { key: string; value: JsonValue }; output: { ok: true } }
    'preferences.backup': { output: { saved: boolean } }
    'preferences.previewImport': {
      output: { token: string; changed: number; replaced: number; favorites: number | null; tabs: boolean }
    }
    'preferences.applyImport': { input: { token: string }; output: { backedUp: boolean } }
    'sessions.load': { output: SessionIndex }
    /** One bounded chunk of a versioned local upload from the current roster. */
    'sessions.avatar': { input: { key: string; version: string; offset: number }; output: { data: string; more: boolean } | null }
    'sessions.open': { input: { key: string }; output: { opened: true } | { opened: false; notice: string; askThreads?: boolean } }
    /** Projects and workspaces as a folder tree. */
    'tree.load': { output: ProjectTree }
    /** Shows a workspace, as clicking it in Orca's own sidebar does. */
    'workspace.open': { input: { workspaceId: string }; output: { opened: true } }
    /** Renames a workspace in Orca's sidebar; the answer is the name Orca kept. */
    'workspace.rename': { input: { workspaceId: string; name: string }; output: { name: string } }
    /** Marks a workspace read or unread via `orca worktree set --read|--unread`. */
    'workspace.setUnread': { input: { workspaceId: string; unread: boolean }; output: { ok: true } }
    /** Deletes a linked worktree or non-root folder workspace via `orca worktree rm`; `force` adds `--force`. */
    'workspace.delete': { input: { workspaceId: string; force?: boolean }; output: { ok: true } }
    /** Opens a terminal in a workspace and brings it to the front. */
    'terminal.launch': { input: { workspaceId: string }; output: { terminalId: string } }
    /** Starts an agent in a workspace, with a model, effort and prompt, as a chat or a terminal. */
    'agent.launch': { input: AgentLaunch; output: { launched: true } }
    /**
     * Opens Orca's own "Create worktree" window (by sending its shortcut). With a workspace, that one is shown
     * first so the window starts on its project.
     */
    'worktree.new': { input: { workspaceId?: string }; output: { opened: true } }
    /** An agent's models: the cached list at once, or a fresh one with `refresh`. */
    'models.get': { input: { agent: string; refresh?: boolean; workspaceId?: string }; output: ModelCatalog }
    /** One face of a plugin's font named `Family (plugin.key)`, and how many there are; null when it cannot be found, `face: null` for a file that cannot be sent. */
    'font.face': { input: { alias: string; index: number }; output: { total: number; face: FontFace | null } | null }
    /** The title and last reply of each workspace's latest agent, by workspace id; a workspace with neither is left out. */
    'agents.text': { input: { includeMessage: boolean }; output: Record<string, AgentText> }
    /** Agents Orca detects on this host (enabled in Settings → Agents), or null when the CLI is missing or fails. */
    'agents.installed': { input: { workspaceId?: string }; output: InstalledAgent[] | null }
    /** The left sidebar's colours under the chosen app theme, for both bases. */
    'theme.get': { output: SidebarLooks }
  }
  interface PluginPanelEvents {
    /** A background refresh finished for one agent. */
    'models.updated': ModelCatalog
    /** Project icons or colours changed; the next `tree.load` has them. */
    'tree.changed': Record<string, never>
  }
}
