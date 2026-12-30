import { assert, test } from 'orca/testing'
import { WorkspaceSelection } from './workspace-selection'

const opened = async () => ({ opened: true })

test('late refusal of B leaves a newer B highlighted while commands follow confirmations', async () => {
  const selection = new WorkspaceSelection(() => {})
  selection.changed('a')
  const first = selection.openWorkspace('b', false, async () => { throw Error('refused') })
  const middle = selection.openWorkspace('c', false, opened)
  const latest = selection.openWorkspace('b', true, opened)
  await assert.rejects(() => first)
  await Promise.all([middle, latest])
  assert.equal(selection.highlighted, 'b')
  assert.equal(selection.confirmed, 'a')
  assert.equal(selection.changed('c'), 'preserve')
  assert.equal(selection.confirmed, 'c')
  assert.equal(selection.highlighted, 'b')
  assert.equal(selection.changed('b'), 'preserve')
  assert.equal(selection.confirmed, 'b')
  assert.equal(selection.changed('c'), 'reveal')
  assert.equal(selection.highlighted, 'c')
})

test('clicks on chats sharing a workspace each reach their own destination', async () => {
  const selection = new WorkspaceSelection(() => {})
  selection.changed('a')
  const workspace = selection.openWorkspace('b', false, opened)
  const first = selection.openSession('b', false, async () => ({ opened: true, tab: 'first' }))
  const second = selection.openSession('b', true, async () => ({ opened: true, tab: 'second' }))
  await workspace
  assert.equal((await first).tab, 'first')
  assert.equal((await second).tab, 'second')
  assert.equal(selection.changed('b'), 'preserve')
  assert.equal(selection.changed('b'), 'same')
  assert.equal(selection.changed('b'), 'same')
  assert.equal(selection.changed('a'), 'reveal')
  assert.equal(selection.highlighted, 'a')
})
