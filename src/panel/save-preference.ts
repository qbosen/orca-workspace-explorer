import type { JsonValue } from 'orca'
import '../protocol'

// The worker serializes allowlisted edits with startup recovery. Snapshot failures
// must never prevent the underlying Orca preference from being saved.
export async function savePreference(key: string, value: JsonValue): Promise<void> {
  await orca.plugin.request('preferences.write', { key, value })
  await orca.plugin.request('preferences.backup')
}
