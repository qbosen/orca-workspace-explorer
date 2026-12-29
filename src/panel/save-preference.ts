import type { JsonValue } from 'orca'
import '../protocol'

// Only signal the worker after Orca has accepted the edit. The worker rereads
// its own keys and never accepts a file path or arbitrary JSON from the frame.
export async function savePreference(key: string, value: JsonValue): Promise<void> {
  await orca.storage.set(key, value)
  await orca.plugin.request('preferences.backup')
}
