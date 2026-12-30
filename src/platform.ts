import type { PlatformFeatures } from './protocol'

// Worker only. A restored preference or a panel request cannot grant a native capability.
const mac = process.platform === 'darwin'
export const platformFeatures: PlatformFeatures = Object.freeze({
  workspaceDialog: mac,
  floatingThreads: mac,
  sidebarTheme: mac,
  commandKey: mac,
  // Windows-drive projects may run agents inside WSL even without a UNC path.
  workspaceCatalogs: process.platform === 'win32'
})
