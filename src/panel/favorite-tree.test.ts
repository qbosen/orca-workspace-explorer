import { assert, test } from 'orca/testing'
import {
  ROOT,
  createFolder,
  moveFavorite,
  removeFolder,
  restoreLayout,
  groupChildren,
  destinations,
  dropPlacement,
  type Layout
} from './favorite-tree'

const favorites = ['ws:p', 'entry:bot', 'entry:room', 'entry:offline']
const ids = (nodes: Layout, parent = ROOT) => (groupChildren(nodes).get(parent) ?? []).map((n) => n.id)
const make = () =>
  createFolder(createFolder(restoreLayout(null, favorites), ROOT, 'Work', 'a'), 'favdir:a', 'Next', 'b')

test('flat favorites keep order on upgrade, new stars land at root and missing items stay addressable', () => {
  assert.deepEqual(ids(restoreLayout(null, favorites)), favorites)
  const tree = moveFavorite(make(), 'entry:offline', 'favdir:b', 'inside')
  const restored = restoreLayout(JSON.parse(JSON.stringify(tree)), [...favorites, 'ws:new'])
  assert.deepEqual(ids(restored, 'favdir:b'), ['entry:offline'])
  assert.deepEqual(ids(restored), ['ws:p', 'entry:bot', 'entry:room', 'favdir:a', 'ws:new'])
  assert.deepEqual(ids(restoreLayout(restored, ['ws:new']), 'favdir:b'), [])
})

test('move mixed favorites across folders, reorder and move to root', () => {
  let tree: Layout = moveFavorite(make(), 'entry:room', 'favdir:b', 'inside')
  tree = moveFavorite(tree, 'ws:p', 'entry:room', 'before')
  tree = moveFavorite(tree, 'entry:bot', 'entry:room', 'after')
  assert.deepEqual(ids(tree, 'favdir:b'), ['ws:p', 'entry:room', 'entry:bot'])
  tree = moveFavorite(tree, 'ws:p', 'entry:bot', 'after')
  assert.deepEqual(ids(tree, 'favdir:b'), ['entry:room', 'entry:bot', 'ws:p'])
  tree = moveFavorite(tree, 'entry:bot', ROOT, 'inside')
  assert.deepEqual(ids(tree), ['entry:offline', 'favdir:a', 'entry:bot'])
})

test('folders move as one subtree and cannot be nested in themselves or their descendants', () => {
  const nested = moveFavorite(make(), 'entry:bot', 'favdir:b', 'inside')
  assert.equal(moveFavorite(nested, 'favdir:a', 'favdir:b', 'inside'), nested)
  assert.equal(moveFavorite(nested, 'favdir:a', 'entry:bot', 'before'), nested)
  assert.equal(moveFavorite(nested, 'favdir:b', 'favdir:b', 'inside'), nested)
  assert.equal(moveFavorite(nested, 'entry:bot', 'entry:room', 'inside'), nested)
  assert.equal(moveFavorite(nested, 'entry:bot', 'missing', 'before'), nested)
  assert.deepEqual(
    destinations(nested, 'favdir:a').map((n) => n.id),
    [ROOT]
  )
  const moved = moveFavorite(nested, 'favdir:b', 'ws:p', 'before')
  assert.deepEqual(ids(moved, 'favdir:b'), ['entry:bot'])
  assert.equal(ids(moved)[0], 'favdir:b')
})

test('removing a folder promotes its contents in place, with descendants intact', () => {
  const nested = moveFavorite(make(), 'entry:bot', 'favdir:b', 'inside')
  const moved = moveFavorite(nested, 'favdir:a', 'entry:room', 'before')
  const flat = removeFolder(moved, 'favdir:a')
  assert.deepEqual(ids(flat), ['ws:p', 'favdir:b', 'entry:room', 'entry:offline'])
  assert.deepEqual(ids(flat, 'favdir:b'), ['entry:bot'])
  assert.deepEqual(ids(removeFolder(flat, 'favdir:b')), favorites)
})

test('reject empty folders names, restore bad parent links without losing favorites', () => {
  const base = make()
  assert.equal(createFolder(base, ROOT, '  ', 'c'), base)
  const repaired = restoreLayout(
    [
      { id: 'favdir:one', name: '1', parent: 'favdir:two' },
      { id: 'favdir:two', name: '2', parent: 'favdir:one' },
      { id: 'ws:p', parent: 'x' },
      { id: 'ws:p', parent: 'favdir:one' },
      null
    ],
    favorites
  )
  assert.equal(new Set(repaired.map((n) => n.id)).size, 6)
  assert.equal(destinations(repaired, 'ws:p').length, 3)
  assert.ok(ids(repaired).includes('ws:p'))
})

test('drop zones and folded destinations', () => {
  assert.equal(dropPlacement(true, 0.05), 'before')
  assert.equal(dropPlacement(true, 0.5), 'inside')
  assert.equal(dropPlacement(true, 0.95), 'after')
  assert.equal(dropPlacement(false, 0.4), 'before')
  const folded = make().map((n) => (n.name ? { ...n, folded: true } : n))
  const moved = moveFavorite(folded, 'ws:p', 'favdir:b', 'inside')
  assert.deepEqual(ids(moved, 'favdir:b'), ['ws:p'])
  assert.ok(moved.every((n) => !n.folded))
})
