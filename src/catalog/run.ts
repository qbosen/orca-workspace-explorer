// Orca sets the packaged launcher in the worker. Older hosts and development
// builds may expose it only on PATH. Never use a shell to interpret CLI arguments.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { posix, win32 } from 'node:path'
import { windowsDrivePath } from '../paths'

const EXTRA_DIRS = ['.local/bin', '.opencode/bin', '.bun/bin', '.npm-global/bin', '.cargo/bin']
const MAC_CLI = '/Applications/Orca.app/Contents/Resources/bin/orca'

function searchDirs(platform: string, env: typeof process.env): string[] {
  const paths = platform === 'win32' ? win32 : posix
  if (platform === 'win32') {
    return (env.PATH ?? env.Path ?? '').split(paths.delimiter)
      .map(dir => dir.trim().replace(/^"([^"]+)"$/, '$1'))
      .filter(windowsDrivePath)
  }
  const fromPath = (env.PATH ?? '').split(paths.delimiter).filter(dir => paths.isAbsolute(dir))
  const home = homedir()
  return [...new Set([
    ...fromPath,
    ...EXTRA_DIRS.map(dir => posix.join(home, dir)),
    ...(platform === 'darwin' ? ['/opt/homebrew/bin'] : []),
    '/usr/local/bin', '/usr/bin', '/bin'
  ])]
}

export function findOrcaCli(platform = process.platform, env = process.env, exists = existsSync): string | null {
  const paths = platform === 'win32' ? win32 : posix
  const configured = env.ORCA_CLI_COMMAND?.trim()
  if (configured && paths.isAbsolute(configured)) {
    if (platform === 'win32' && (!windowsDrivePath(configured) || !/\.exe$/i.test(configured))) return null
    return exists(configured) ? configured : null
  }
  // On Linux the bare 'orca' executable belongs to the GNOME screen reader.
  const standard = platform === 'linux' ? 'orca-ide' : platform === 'win32' ? 'orca.exe' : 'orca'
  const name = configured === 'orca-dev' && platform !== 'win32' ? configured : standard
  if (configured && configured !== name && !(platform === 'win32' && configured === 'orca')) return null
  if (!configured && platform === 'darwin' && exists(MAC_CLI)) return MAC_CLI
  for (const dir of searchDirs(platform, env)) {
    const candidate = paths.join(dir, name)
    if (exists(candidate)) return candidate
  }
  return platform === 'darwin' && configured === 'orca' && exists(MAC_CLI) ? MAC_CLI : null
}

/** Keep Windows Path intact. On Unix include the GUI's missing install folders for agent CLIs. */
export function childEnv(platform = process.platform, env = process.env): typeof process.env {
  if (platform === 'win32') return { ...env }
  return { ...env, PATH: searchDirs(platform, env).join(posix.delimiter) }
}
