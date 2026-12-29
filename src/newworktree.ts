// Opens Orca's own "Create worktree" window. The plugin host has no method for it (only `workspace.create`,
// which has no UI), so the worker sends the window's shortcut (action `workspace.create`, default Mod+N)
// through `orca computer hotkey`. The shortcut is read from Orca's `~/.orca/keybindings.json`, so a rebind works.
import { shortcutAccepted } from './local-access'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { childEnv, findOrcaCli } from './catalog/run'

const TIMEOUT_MS = 20_000
const ORCA_BUNDLE_ID = 'com.stablyai.orca'
const KEYBINDINGS = join(homedir(), '.orca', 'keybindings.json')
// The native dialog shortcut is only available on macOS.
const PLATFORM = 'darwin'
const ACTION = 'workspace.create'
const DEFAULT_CHORD = 'CmdOrCtrl+N'

const MODIFIERS: Record<string, string> = { mod: 'CmdOrCtrl', cmd: 'Cmd', ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift' }
// Orca's key tokens (`parser.js`) that `orca computer hotkey` names differently or as a character. Punctuation
// as a character: the CLI takes `,` and refuses `Comma` (`unsupported key 'CmdOrCtrl+Comma'`, checked 2026-11-17).
const KEYS: Record<string, string> = {
  Enter: 'Return', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down',
  BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Plus: '+', Comma: ',', Period: '.',
  Slash: '/', Backslash: '\\', Semicolon: ';', Quote: "'", Backquote: '`'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Orca's shortcut text (`Mod+Shift+N`) as a chord for `orca computer hotkey`; null when it is not a plain chord. */
export function toChord(binding: string): string | null {
  const parts = binding.split('+').map((part) => part.trim())
  const key = parts.pop()
  if (!key || parts.length === 0 || !/^[A-Za-z0-9]+$/.test(key) || Object.hasOwn(Object.prototype, key)) return null
  const modifiers = parts.map((part) => Object.hasOwn(MODIFIERS, part.toLowerCase()) ? MODIFIERS[part.toLowerCase()] : undefined)
  if (modifiers.some((modifier) => modifier === undefined)) return null
  return [...modifiers, KEYS[key] ?? key].join('+')
}

/**
 * The chord for the create-worktree window from a parsed `keybindings.json` (a platform's override beats the
 * common one, which beats Orca's default). Null when the person unbound it.
 */
export function createChord(document: unknown, platform: string): string | null {
  const platforms = isRecord(document) && isRecord(document.platforms) ? document.platforms : {}
  const forPlatform = isRecord(platforms[platform]) ? platforms[platform] : {}
  const common = isRecord(document) && isRecord(document.keybindings) ? document.keybindings : {}
  const set = [forPlatform, common].find((section) => Object.hasOwn(section, ACTION))
  if (!set) return DEFAULT_CHORD
  const value = set[ACTION]
  const bindings = typeof value === 'string' ? [value] : Array.isArray(value) ? value : []
  for (const binding of bindings) {
    const chord = typeof binding === 'string' ? toChord(binding) : null
    if (chord) return chord
  }
  return null
}

export function newWorktreeArgs(chord: string): string[] {
  return ['computer', 'hotkey', '--app', ORCA_BUNDLE_ID, '--environment', 'local', '--key', chord, '--no-screenshot', '--json']
}

async function readChord(): Promise<string | null> {
  let text: string
  try {
    text = await readFile(KEYBINDINGS, 'utf8')
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return DEFAULT_CHORD
    return null
  }
  try {
    const bindings: unknown = JSON.parse(text)
    return isRecord(bindings) ? createChord(bindings, PLATFORM) : null
  } catch {
    return null
  }
}

export async function openNewWorktreeDialog(ready: () => Promise<boolean>): Promise<void> {
  const cli = findOrcaCli()
  if (!cli) throw new Error('Orca CLI 不可用')
  const chord = await readChord()
  if (!chord) throw new Error('无法确认新建工作区的快捷键，请在 Orca 中手动打开。')
  if (!(await ready())) throw new Error('未确认目标工作区，未发送快捷键。')
  return new Promise((resolve, reject) => {
    execFile(cli, newWorktreeArgs(chord), { timeout: TIMEOUT_MS, env: childEnv(), windowsHide: true }, (error, stdout) => {
      // The CLI can return window text. Never forward it or retry the shortcut.
      if (!error && shortcutAccepted(stdout)) return resolve()
      reject(new Error('Orca 未确认快捷键，请检查新建工作区窗口和辅助功能权限。'))
    })
  })
}
