// A project can be on another OS. Normalize only for grouping and comparison,
// never for a host selector. Backslashes are valid characters in Unix names.
export function normalizePath(path: string): string {
  if (/^(?:[A-Za-z]:[\\/]|[\\/]{2}[^\\/])/.test(path)) {
    path = path.replaceAll('\\', '/').replace(/^[a-z]:/, drive => drive.toUpperCase())
  }
  if (/^[A-Z]:\/+$/.test(path)) return path.slice(0, 3)
  return path.length > 1 ? path.replace(/\/+$/, '') : path
}
