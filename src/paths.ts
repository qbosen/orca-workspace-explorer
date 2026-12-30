// Launchers and profiles must be drive-qualified on Windows. win32.isAbsolute
// also accepts drive-relative roots and UNC addresses, which can contact a server.
export function windowsDrivePath(path: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(path)
}

/** Some folder workspaces share the same path but have different raw Orca IDs. */
export function workspaceSuffix(id: string): string {
  return /::workspace:[^:]+$/.exec(id)?.[0] ?? ''
}

// A project can be on another OS. Normalize only for grouping and comparison,
// never for a host selector. Backslashes are valid characters in Unix names.
export function normalizePath(path: string): string {
  if (/^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/])/.test(path)) {
    path = path.replaceAll('\\', '/')
      .replace(/^\/\/\?\/UNC\//i, '//')
      .replace(/^\/\/\?\/(?=[A-Za-z]:\/)/, '')
      .replace(/^[a-z]:/, drive => drive.toUpperCase())
  }
  if (/^[A-Z]:\/+$/.test(path)) return path.slice(0, 3)
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}
