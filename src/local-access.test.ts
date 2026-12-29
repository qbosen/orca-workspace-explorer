import { assert, test } from 'orca/testing'
import { requireShortcutConsent, shortcutAccepted } from './local-access'

test('a workspace shortcut requires an explicit confirmation on macOS', async () => {
  requireShortcutConsent('darwin', true)
  for (const platform of ['darwin', 'linux', 'win32']) {
    for (const confirmed of [false, undefined, null, 1, 'true', {}, ...(platform === 'darwin' ? [] : [true])]) {
      await assert.rejects(async () => requireShortcutConsent(platform, confirmed))
    }
  }
})

test('a shortcut delivery receipt never proves that a dialog opened', () => {
  for (const text of ['', '{', '{}', '{"ok":true}', '{"ok":false,"result":{"action":{"path":"synthetic"}}}'])
    assert.equal(shortcutAccepted(text), false)
  const receipt = (reason: string) => JSON.stringify({
    ok: true, result: { action: { path: 'synthetic', verification: { state: 'unverified', reason } } }
  })
  assert.equal(shortcutAccepted(receipt('suspected_noop')), false)
  assert.equal(shortcutAccepted(receipt('window_changed')), false)
  assert.equal(shortcutAccepted(receipt('synthetic_input')), true)
})
