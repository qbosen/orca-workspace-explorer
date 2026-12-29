import { assert, test } from 'orca/testing'
import { buildIndex } from './sessions'
import { MASCOTS } from './panel/mascot-data'

const version = 'upload:sample'
test('untrusted fields and uploads stay out of the session index', () => {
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
    ['mascot:A1', '👩🏽‍💻', undefined, undefined, undefined, undefined, undefined]
  )
  const remote = buildIndex({ ...inventory, server: 'paired' }, new Map())
  assert.equal(remote.bots[6].avatar, undefined)
  assert.equal(remote.bots[0].avatar, 'mascot:A1')
  assert.equal(Object.keys(MASCOTS).length, 20)
  for (const src of Object.values(MASCOTS)) assert.ok(src.startsWith('data:image/webp;base64,UklGR'))
})
