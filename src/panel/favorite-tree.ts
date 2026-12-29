// favorites:v1 still owns membership. This flat index stores only folder names,
// parent links and sibling order, never the underlying workspace or chat data.
export type FavoriteNode = { id: string; parent: string; name?: string; folded?: boolean }
export type Layout = readonly FavoriteNode[]
export type Placement = 'inside' | 'before' | 'after'
export const ROOT = ''
export const LAYOUT_KEY = 'favoriteFolders:v1'
export const PANE_KEY = 'explorerTab:v1'
const PREFIX = 'favdir:'

export function restoreLayout(stored: unknown, favorites: readonly string[]): FavoriteNode[] {
  const remaining = new Set(favorites)
  const folders = new Map<string, FavoriteNode>()
  const nodes: FavoriteNode[] = []
  for (const value of Array.isArray(stored) ? stored : []) {
    if (!value || typeof value.id !== 'string' || !value.id) continue
    const id = value.id
    const parent = typeof value.parent === 'string' ? value.parent : ROOT
    if (id.startsWith(PREFIX) && !remaining.has(id)) {
      const name = typeof value.name === 'string' ? value.name.trim() : ''
      if (!name || folders.has(id)) continue
      const folder = { id, parent, name, folded: value.folded === true }
      folders.set(id, folder)
      nodes.push(folder)
    } else if (remaining.delete(id)) nodes.push({ id, parent })
  }
  // Restore old flat lists, including unavailable workspaces, in their saved order.
  for (const id of remaining) nodes.push({ id, parent: ROOT })
  for (const node of nodes) {
    if (!folders.has(node.parent)) node.parent = ROOT
    else if (node.name && !canNest(folders, node.id, node.parent)) node.parent = ROOT
  }
  return nodes
}

function canNest(byId: Map<string, FavoriteNode>, id: string, parent: string) {
  const seen = new Set([id])
  while (parent) {
    const folder = byId.get(parent)
    if (!folder?.name || seen.has(parent)) return false
    seen.add(parent)
    parent = folder.parent
  }
  return true
}

export function moveFavorite(nodes: Layout, id: string, target: string, position: Placement): Layout {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const source = byId.get(id)
  const anchor = byId.get(target)
  if (!source || id === target || (!anchor && (target !== ROOT || position !== 'inside'))) return nodes
  const parent = position === 'inside' ? target : anchor!.parent
  if (!canNest(byId, id, parent)) return nodes
  const next = nodes.filter((n) => n.id !== id)
  const at = position === 'inside' ? next.length : next.indexOf(anchor!) + Number(position === 'after')
  next.splice(at, 0, { ...source, parent })
  return revealParents(next, parent)
}

export function revealParents(nodes: Layout, parent: string): Layout {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const open = new Set<string>()
  while (parent && !open.has(parent)) {
    open.add(parent)
    parent = byId.get(parent)?.parent ?? ROOT
  }
  return nodes.map((n) => (n.folded && open.has(n.id) ? { ...n, folded: false } : n))
}

export function createFolder(nodes: Layout, parent: string, name: string, uid: string): Layout {
  const id = PREFIX + uid
  if (!name.trim() || nodes.some((n) => n.id === id) || (parent && !nodes.some((n) => n.id === parent && n.name)))
    return nodes
  return [...revealParents(nodes, parent), { id, parent, name: name.trim(), folded: false }]
}

// Dissolving a folder promotes its children in place, preserving their order.
export function removeFolder(nodes: Layout, id: string): Layout {
  const folder = nodes.find((n) => n.id === id && n.name)
  if (!folder) return nodes
  const children = nodes.filter((n) => n.parent === id).map((n) => ({ ...n, parent: folder.parent }))
  return nodes.flatMap((n) => (n.id === id ? children : n.parent === id ? [] : [n]))
}

export function groupChildren(nodes: Layout) {
  const children = new Map<string, FavoriteNode[]>()
  for (const node of nodes) {
    const list = children.get(node.parent) ?? []
    list.push(node)
    children.set(node.parent, list)
  }
  return children
}

export function destinations(nodes: Layout, id: string) {
  const items = [{ id: ROOT, label: '收藏根目录' }]
  const children = groupChildren(nodes)
  function visit(parent: string, path: string) {
    for (const node of children.get(parent) ?? []) {
      if (!node.name || node.id === id) continue
      items.push({ id: node.id, label: path + node.name })
      visit(node.id, path + node.name + ' / ')
    }
  }
  visit(ROOT, '')
  return items
}

export function dropPlacement(isFolder: boolean, fraction: number): Placement {
  if (isFolder && fraction >= 0.23 && fraction <= 0.77) return 'inside'
  return fraction < 0.5 ? 'before' : 'after'
}
