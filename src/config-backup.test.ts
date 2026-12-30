import { createHash } from 'node:crypto'
import { assert, test } from 'orca/testing'
import type { JsonValue } from 'orca'
import { lstat, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createBackup, profileDirectory } from './config-backup'
import { defaultTabs } from './panel/conversation-tabs'
import { createLocalConfig } from './panel/local-config'

type Values = Record<string, JsonValue>
function storage(values: Values) {
  return {
    get: async (key: string) => values[key] ?? null,
    set: async (key: string, value: JsonValue) => {
      values[key] = value
    },
    delete: async (key: string) => { delete values[key] },
    keys: async () => Object.keys(values)
  }
}
async function isolated(run: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(await realpath(tmpdir()), 'we-test-'))
  try {
    await run(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
test('the local edition never restores or overwrites the community profile', async () =>
  isolated(async home => {
    const local = await profileDirectory(home, home)
    const profileId = createHash('sha256').update(home).digest('hex').slice(0, 16)
    const community = join(home, '.config', 'workspace-explorer', profileId)
    await archive(community, { 'favorites:v1': ['ws:market'] }).save()
    const settings: Values = {}
    await archive(local, settings).prepare()
    assert.deepEqual(settings, {})
    await archive(local, { 'favorites:v1': ['ws:local'] }).save()
    assert.deepEqual(JSON.parse(await read(community)).values['favorites:v1'], ['ws:market'])
  }))

const favorites = Array.from({ length: 12 }, (_, i) => 'ws:workspace-' + i)
const layout = [
  { id: 'favdir:a', name: 'Group', parent: '', folded: false },
  { id: 'favdir:b', name: 'Nested', parent: 'favdir:a', folded: true },
  ...favorites.map((id) => ({ id, parent: 'favdir:b' }))
]
const initial = (): Values => ({
  'favorites:v1': [...favorites],
  'favoriteFolders:v1': layout,
  'favoritesInMain:v1': true,
  'language:v1': 'en',
  'inlineChildren:v1': { bots: false, groups: true, worktrees: true, sessions: false },
  'conversationTabs:v1': { active: 'running', entries: [...defaultTabs(true).entries, { kind: 'break', id: 'line' }] },
  'explorerTab:v1': 'favorites',
  'bot-sort:v1': '名称',
  'display:v1': { density: 'spacious', detail: 'title' },
  'groups:v1': [{ id: 'one', name: 'Work', projects: ['ws:one'] }],
  hidden: ['ws:hidden'],
  'hidden:v1': ['ws:hidden'],
  'manualOrder:v1': { folder: ['ws:one'], flat: [] },
  'split:v1': 0.55,
  'last:pi': { model: 'example', effort: 'medium' },
  collapsed: ['section:bots']
})
const archive = (dir: string, values: Values) => createBackup(storage(values), async () => dir)
const versions = async (dir: string) => (await readdir(dir)).filter((name) => name.startsWith('snapshot-')).sort()
const read = (dir: string) => readFile(join(dir, 'config.json'), 'utf8')

test('Windows and UNC workspace IDs survive snapshot and restore without path rewriting', async () =>
  isolated(async dir => {
    const ids = ['ws:repo::D:\\项目 Files\\Demo::workspace:second', 'ws:r::\\\\wsl$\\Ubuntu\\home\\demo']
    const settings = { 'favorites:v1': ids, 'manualOrder:v1': { flat: ids, folder: [] } }
    await archive(dir, { ...settings, 'nativeThreads:v1': true }).save()
    const restored: Values = {}
    await archive(dir, restored).prepare()
    assert.deepEqual(restored, settings)
  }))

test('manual import previews differences, preserves private choices and rejects stale confirmation', async () =>
  isolated(async home => {
    const dir = join(home, 'workspace-explorer-dev', 'profile')
    const peer = join(home, 'workspace-explorer', 'profile')
    const source = initial()
    source['display:v1'] = { detail: 'message', density: 'spacious' }
    const live: Values = { 'favorites:v1': ['ws:old'], 'nativeThreads:v1': true, 'last:pi': { model: 'own' } }
    const backup = archive(dir, live)
    await backup.prepare()
    await assert.rejects(() => backup.previewImport())
    await archive(peer, source).save()
    const first = await backup.previewImport()
    assert.equal(first.favorites, 12)
    assert.equal(first.tabs, true)
    assert.deepEqual(live['favorites:v1'], ['ws:old'])
    await backup.write('favorites:v1', ['ws:mine'])
    await assert.rejects(() => backup.applyImport(first.token))
    const second = await backup.previewImport()
    await archive(peer, { ...source, 'favorites:v1': [] }).save()
    await assert.rejects(() => backup.applyImport(second.token))
    assert.deepEqual(live['favorites:v1'], ['ws:mine'])
    const before = await read(peer)
    const preview = await backup.previewImport()
    assert.equal(preview.favorites, 0)
    assert.equal((await backup.applyImport(preview.token)).backedUp, true)
    assert.deepEqual(live['favorites:v1'], [])
    assert.deepEqual(live['conversationTabs:v1'], source['conversationTabs:v1'])
    assert.deepEqual(live['display:v1'], { detail: 'branch', density: 'spacious' })
    assert.equal(live['nativeThreads:v1'], true)
    assert.equal(live['remoteIcons:v1'], undefined)
    assert.deepEqual(live['last:pi'], { model: 'own' })
    assert.equal((await backup.previewImport()).changed, 0)
    assert.equal(await read(peer), before)
    await writeFile(join(peer, 'config.json'), 'damaged')
    await assert.rejects(() => backup.previewImport())
  }))

test('import ignores other profiles and refuses a linked source or a damaged tabs file', async () =>
  isolated(async home => {
    const dir = join(home, 'workspace-explorer-dev', 'profile')
    const peerRoot = join(home, 'workspace-explorer')
    const peer = join(peerRoot, 'profile')
    const backup = archive(dir, {})
    await archive(join(peerRoot, 'other'), initial()).save()
    await assert.rejects(() => backup.previewImport())
    await assert.rejects(() => lstat(peer))
    if (process.platform !== 'win32') {
      await symlink(join(peerRoot, 'other'), peer)
      await assert.rejects(() => backup.previewImport())
      await rm(peer)
    }
    await archive(peer, initial()).save()
    await writeFile(join(peer, 'tabs', 'config.json'), 'damaged')
    await assert.rejects(() => backup.previewImport())
  }))

test('a failed import restores earlier writes and removes newly created keys', async () =>
  isolated(async home => {
    const dir = join(home, 'workspace-explorer-dev', 'profile')
    const peer = join(home, 'workspace-explorer', 'profile')
    await archive(peer, initial()).save()
    const live: Values = { 'favorites:v1': ['ws:old'] }
    const original = storage(live)
    const backup = createBackup({ ...original, set: async (key, value) => {
      if (key === 'conversationTabs:v1') throw Error('quota')
      await original.set(key, value)
    } }, async () => dir)
    const { token } = await backup.previewImport()
    await assert.rejects(() => backup.applyImport(token))
    assert.deepEqual(live, { 'favorites:v1': ['ws:old'] })
  }))

test('a fresh profile creates no empty file and initializes from only relevant settings', async () =>
  isolated(async (dir) => {
    const data: Values = { 'tree:v2': {}, 'nativeThreads:v1': true, 'remoteIcons:v1': true }
    const status = await archive(dir, data).prepare()
    assert.equal(status.restored, 0)
    assert.deepEqual(await readdir(dir), [])
  }))

test('reinstall restores twelve favorite ids, nested layout and preferences but never permissions or caches', async () =>
  isolated(async (dir) => {
    const data = {
      ...initial(),
      'nativeThreads:v1': true,
      'remoteIcons:v1': true,
      'texts:v1': 'PRIVATE',
      'tree:v2': 'PRIVATE',
      'agents:v1': 'PRIVATE',
      'sidebar:v1': 'PRIVATE',
      future: 'PRIVATE',
      'models:agent': 'PRIVATE'
    }
    await archive(dir, data).prepare()
    const body = await read(dir)
    assert.ok(!body.includes('PRIVATE') && !body.includes('nativeThreads') && !body.includes('remoteIcons'))
    if (process.getuid) assert.equal((await lstat(join(dir, 'config.json'))).mode & 0o777, 0o600)
    const fresh: Values = {}
    const result = await archive(dir, fresh).prepare()
    assert.equal(result.restored, 15)
    const wanted = initial()
    delete wanted.hidden
    assert.deepEqual(fresh, wanted)
    const view = createLocalConfig(fresh)
    assert.equal(view.language, 'en')
    assert.deepEqual(view.tree.favorites, favorites)
    assert.deepEqual(view.layout, layout)
    assert.equal(view.remoteIcons, false)
    assert.deepEqual(view.tabs, wanted['conversationTabs:v1'])
    assert.equal(view.favoritesInMain, true)
    assert.deepEqual(view.inlineChildren, { bots: false, groups: true, worktrees: true, sessions: false })
    assert.equal((await versions(dir)).length, 1)
  }))

test('an old Floating switch cannot invalidate an entire pre-tabs snapshot', async () =>
  isolated(async dir => {
    await archive(dir, { 'showFloating:v1': false, 'favorites:v1': favorites }).prepare()
    const fresh: Values = {}
    await archive(dir, fresh).prepare()
    assert.deepEqual(fresh['favorites:v1'], favorites)
    assert.deepEqual(createLocalConfig(fresh).tabs, defaultTabs(true))
    fresh['conversationTabs:v1'] = defaultTabs()
    await archive(dir, fresh).save()
    assert.deepEqual(createLocalConfig(fresh).tabs, defaultTabs())
  }))

test('missing keys are repaired without rolling back newer settings or an intentional empty list', async () =>
  isolated(async (dir) => {
    await archive(dir, initial()).prepare()
    const live: Values = { 'favorites:v1': [], 'favoriteFolders:v1': [], 'split:v1': 0.38, 'conversationTabs:v1': defaultTabs() }
    await archive(dir, live).prepare()
    assert.deepEqual(live['favorites:v1'], [])
    assert.deepEqual(live['favoriteFolders:v1'], [])
    assert.equal(live['split:v1'], 0.38)
    assert.deepEqual(live['conversationTabs:v1'], defaultTabs())
    assert.equal(live['explorerTab:v1'], 'favorites')
    const restart: Values = {}
    await archive(dir, restart).prepare()
    assert.deepEqual(restart, live)
    const keep = JSON.parse(await readFile(join(dir, 'before-clear.json'), 'utf8'))
    assert.deepEqual(keep.values['favorites:v1'], favorites)
    assert.deepEqual(keep.values['favoriteFolders:v1'], layout)
    assert.equal((await versions(dir)).length, 2)
  }))

test('the pre-release inline tab layout migrates before rewriting the old-format snapshot', async () =>
  isolated(async dir => {
    const values = initial()
    delete values.hidden
    const body = { version: 1, savedAt: new Date().toISOString(), values }
    const text = JSON.stringify({ ...body, sha256: createHash('sha256').update(JSON.stringify(body)).digest('hex') })
    const old = 'snapshot-1700000000000-00000000-0000-0000-0000-000000000000.json'
    await writeFile(join(dir, 'config.json'), text)
    await writeFile(join(dir, old), text)
    const live: Values = {}
    await archive(dir, live).prepare()
    assert.deepEqual(live, values)
    assert.equal(await readFile(join(dir, old), 'utf8'), text)
    assert.equal(JSON.parse(await read(dir)).values['conversationTabs:v1'], undefined)
    const tabs = join(dir, 'tabs')
    assert.deepEqual(JSON.parse(await read(tabs)).values, { 'conversationTabs:v1': values['conversationTabs:v1'] })
    await writeFile(join(tabs, 'config.json'), '{')
    const next: Values = {}
    await archive(dir, next).prepare()
    assert.deepEqual(next, live)
    assert.deepEqual(JSON.parse(await read(tabs)).values['conversationTabs:v1'], values['conversationTabs:v1'])
  }))

test('old readers see the latest language and intentional clear without rotating tab history', async () =>
  isolated(async dir => {
    const live: Values = { 'favorites:v1': favorites, 'language:v1': 'zh' }
    const backup = archive(dir, live)
    await backup.prepare()
    live['conversationTabs:v1'] = defaultTabs()
    await backup.save()
    live['favorites:v1'] = []
    live['language:v1'] = 'en'
    await backup.save()
    const old = JSON.parse(await read(dir)).values
    assert.deepEqual(old, { 'favorites:v1': [], 'language:v1': 'en' })
    assert.equal(JSON.parse(await readFile(join(dir, 'before-clear.json'), 'utf8')).values['conversationTabs:v1'], undefined)
    const refreshed: Values = { ...old, 'language:v1': 'zh' }
    await archive(dir, refreshed).prepare()
    assert.deepEqual(refreshed, { ...live, 'language:v1': 'zh' })
  }))

test('a missing or damaged primary file is rebuilt from a verified version', async () =>
  isolated(async (dir) => {
    const primary = join(dir, 'config.json')
    await archive(dir, initial()).prepare()
    await rm(primary)
    const recovered: Values = {}
    await archive(dir, recovered).prepare()
    assert.deepEqual(recovered['favorites:v1'], favorites)
    const corrupted = (await read(dir)).replace('workspace-0', 'different')
    await writeFile(primary, corrupted)
    const fresh: Values = {}
    await archive(dir, fresh).prepare()
    assert.deepEqual(fresh['favorites:v1'], favorites)
    assert.ok(!(await read(dir)).includes('different'))
  }))

test('truncated latest backup falls back past a corrupt history entry', async () =>
  isolated(async (dir) => {
    const data: Values = { 'favorites:v1': ['ws:a'] }
    const backup = archive(dir, data)
    await backup.prepare()
    data['favorites:v1'] = ['ws:b']
    await backup.save()
    await writeFile(join(dir, 'config.json'), '{')
    await writeFile(join(dir, (await versions(dir)).at(-1)!), '{')
    const fresh: Values = {}
    await archive(dir, fresh).prepare()
    assert.deepEqual(fresh['favorites:v1'], ['ws:a'])
  }))

test('storage failures, invalid data and missing keys during live changes cannot replace a good snapshot', async () =>
  isolated(async (dir) => {
    const data = initial()
    const backup = archive(dir, data)
    await backup.prepare()
    const previous = await read(dir)
    data['favorites:v1'] = 'bad'
    await assert.rejects(() => backup.save())
    delete data['favorites:v1']
    await assert.rejects(() => backup.save())
    await assert.rejects(() =>
      createBackup(
        {
          ...storage(data),
          get: async () => {
            throw Error('busy')
          }
        },
        async () => dir
      ).save()
    )
    assert.equal(await read(dir), previous)
    await backup.prepare()
    assert.deepEqual(data['favorites:v1'], favorites)
  }))

test('a corrupt only copy and symlinks are preserved without following them', async () =>
  isolated(async (dir) => {
    const path = join(dir, 'config.json')
    await writeFile(path, 'damaged')
    await assert.rejects(() => archive(dir, initial()).prepare())
    assert.equal(await read(dir), 'damaged')
    if (process.platform === 'win32') return
    await rm(path)
    const outside = join(dir, 'other')
    await writeFile(outside, 'untouched')
    await symlink(outside, path)
    await assert.rejects(() => archive(dir, initial()).prepare())
    assert.equal(await readFile(outside, 'utf8'), 'untouched')
    const link = join(dir, 'link')
    await symlink(dir, link)
    await assert.rejects(() => archive(link, initial()).prepare())
  }))

test('a panel clear submitted during recovery wins in storage and the next snapshot', async () =>
  isolated(async (dir) => {
    await archive(dir, { 'favorites:v1': favorites }).save()
    const live: Values = {}
    const store = storage(live)
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    let started!: () => void
    const reading = new Promise<void>(resolve => { started = resolve })
    const backup = createBackup({
      ...store,
      get: async key => {
        const value = await store.get(key)
        if (key === 'favorites:v1' && value === null) {
          started()
          await gate
        }
        return value
      }
    }, async () => dir)
    const restore = backup.prepare()
    await reading
    const clear = backup.write('favorites:v1', [])
    release()
    await Promise.all([restore, clear])
    await backup.save()
    assert.deepEqual(live['favorites:v1'], [])
    assert.deepEqual(JSON.parse(await read(dir)).values['favorites:v1'], [])
    await assert.rejects(() => backup.write('nativeThreads:v1', true))
    await assert.rejects(() => backup.write('favorites:v1', [1]))
  }))

test('a save signal from a panel that wrote directly invalidates an outstanding missing-key read', async () =>
  isolated(async dir => {
    await archive(dir, { 'favorites:v1': favorites }).save()
    const live: Values = {}
    const store = storage(live)
    let saved: Promise<unknown> | undefined
    const backup = createBackup({
      ...store,
      get: async key => {
        const value = await store.get(key)
        if (key === 'favorites:v1' && value === null) {
          await store.set(key, [])
          saved = backup.save()
        }
        return value
      }
    }, async () => dir)
    assert.equal((await backup.prepare()).restored, 0)
    await saved
    assert.deepEqual(live['favorites:v1'], [])
    assert.deepEqual(JSON.parse(await read(dir)).values['favorites:v1'], [])
  }))

test('backups serialize rapid changes and bound history without rotating on redundant writes', async () =>
  isolated(async (dir) => {
    const data = initial()
    const backup = archive(dir, data)
    await Promise.all([backup.save(), backup.save(), backup.save()])
    assert.equal((await versions(dir)).length, 1)
    for (let n = 0; n < 23; n++) {
      data['favorites:v1'] = ['ws:' + n]
      await backup.save()
    }
    assert.equal((await versions(dir)).length, 20)
    assert.equal((await readdir(dir)).length, 22)
    assert.equal((await versions(join(dir, 'tabs'))).length, 1)
    const fresh: Values = {}
    await archive(dir, fresh).prepare()
    assert.deepEqual(fresh['favorites:v1'], ['ws:22'])
  }))

test('malformed nested fields never carry prompt text into history', async () =>
  isolated(async (dir) => {
    const data: Values = { 'last:pi': { model: 'example', prompt: 'private' } }
    await assert.rejects(() => archive(dir, data).save())
    assert.deepEqual(await readdir(dir), [])
  }))
