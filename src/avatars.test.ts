import { assert, test } from 'orca/testing'
import { createAvatarReader } from './avatars'
import { supportsRequest } from './orca-connection'
import { buildIndex, type Item } from './sessions'
import { MASCOTS } from './panel/mascot-data'

const version = 'upload:sample'
const bot: Item = { key: 'owner', label: 'Name', kind: 'bot', sidebarId: 'local/test', avatar: version }

// Header fixtures only. Panel interaction tests exercise actual PNG decoding.
function png(width = 512, height = width, bytes = 80) {
  const data = new Uint8Array(bytes)
  data.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])
  const view = new DataView(data.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return Buffer.from(data).toString('base64')
}

test('the picture route accepts a single bot id and never writes an avatar', () => {
  assert.ok(supportsRequest('bots.avatar.read', { botId: 'test-123' }))
  assert.equal(supportsRequest('bots.avatar.read', { botId: '../test' }), false)
  assert.equal(supportsRequest('bots.avatar.read', { botId: 'test', catalogRevision: 1 }), false)
  assert.equal(supportsRequest('bots.avatar.upload', { botId: 'test' }), false)
})

test('untrusted fields and remote uploads stay out of the session index', () => {
  const avatars = [
    'mascot:A1',
    '👩🏽‍💻',
    'https://example.org/i',
    '../../img',
    'data:image/png;base64,xx',
    'upload:../bad',
    version
  ]
  const inventory = {
    agents: [],
    terminals: [],
    worktrees: [],
    snapshots: [],
    warnings: [],
    partial: false,
    groups: [],
    bots: avatars.map((avatar, i) => ({ id: String(i), name: 'Twin', avatar, chats: [] }))
  }
  const local = buildIndex(inventory, new Map())
  assert.deepEqual(
    local.bots.map((b) => b.avatar),
    ['mascot:A1', '👩🏽‍💻', undefined, undefined, undefined, undefined, version]
  )
  const remote = buildIndex({ ...inventory, server: 'paired' }, new Map())
  assert.equal(remote.bots[6].avatar, undefined)
  assert.equal(remote.bots[0].avatar, 'mascot:A1')
  assert.equal(Object.keys(MASCOTS).length, 20)
  for (const src of Object.values(MASCOTS)) assert.ok(src.startsWith('data:image/webp;base64,UklGR'))
})

test('only a current local upload can be requested, independent of remote names and ids', async () => {
  let count = 0
  const reader = createAvatarReader(async (method, params) => {
    count++
    assert.equal(method, 'bots.avatar.read')
    assert.deepEqual(params, { botId: 'test' })
    return { avatar: version, png: png() }
  })
  reader.update([
    bot,
    { ...bot, key: 'remote', server: 'lab' },
    { ...bot, key: 'other', sidebarId: 'runtime:other/test' }
  ])
  for (const key of ['unknown', 'remote', 'other', 'test']) assert.equal(await reader.read(key, version, 0), null)
  for (const offset of [-1, 0.5, 23, 4 * 1024 * 1024]) assert.equal(await reader.read(bot.key, version, offset), null)
  assert.equal(await reader.read(bot.key, 'upload:changed', 0), null)
  assert.equal(count, 0)
  assert.deepEqual(await reader.read(bot.key, version, 0), { data: png(), more: false })
  reader.update([])
  assert.equal(await reader.read(bot.key, version, 0), null)
  assert.equal(count, 1)
})

test('multipart avatar responses stay below the IPC limit and never mix versions', async () => {
  const full = png(1024, 1024, 2 * 1024 * 1024)
  let calls = 0
  const reader = createAvatarReader(async () => {
    calls++
    return { avatar: version, png: full }
  })
  reader.update([bot])
  let all = ''
  for (let i = 0; i < 5; i++) {
    const part = await reader.read(bot.key, version, all.length)
    assert.ok(part)
    assert.ok(JSON.stringify(part).length < 1024 * 1024)
    all += part!.data
    if (!part!.more) break
  }
  assert.equal(all === full, true)
  assert.equal(calls, 1)
  const pending = reader.read(bot.key, version, 0)
  reader.update([{ ...bot, avatar: 'upload:new' }])
  assert.equal(await pending, null)
  assert.equal(await reader.read(bot.key, 'upload:new', 0), null)
})

test('malformed, non-square, oversized or unavailable images fall back locally', async () => {
  for (const value of [
    null,
    '/tmp/image',
    'data:image/svg+xml,svg',
    png(100),
    png(512, 1024),
    png(2001),
    png(512, 512, 2 * 1024 * 1024 + 1)
  ]) {
    const reader = createAvatarReader(async () => ({ avatar: version, png: value }))
    reader.update([bot])
    assert.equal(await reader.read(bot.key, version, 0), null)
  }
  const reader = createAvatarReader(async () => {
    throw Error('refused')
  })
  reader.update([bot])
  assert.equal(await reader.read(bot.key, version, 0), null)
})
