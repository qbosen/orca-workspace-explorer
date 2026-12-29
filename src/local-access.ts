// One user action authorizes a single attempt. No stored preference can
// authorize a later shortcut or enable it on an unsupported worker.
export function requireShortcutConsent(platform: string, confirmed: unknown) {
  if (confirmed !== true) throw new Error('请在 macOS 上确认使用辅助功能，或从 Orca 新建工作区。')
  if (platform !== 'darwin') throw new Error('当前平台请从 Orca 新建工作区。')
}

export function shortcutAccepted(stdout: string) {
  try {
    const reply = JSON.parse(stdout)
    const action = reply?.result?.action
    return reply?.ok === true && (action?.path === 'synthetic' || action?.path === 'accessibility') &&
      action.verification?.reason !== 'suspected_noop' && action.verification?.reason !== 'window_changed'
  } catch {
    return false
  }
}
