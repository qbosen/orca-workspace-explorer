import { assert, test } from 'orca/testing'
import { buildTree, folderPath } from './tree'
import { isProjectFolder, type GroupNode, type TreeNode } from './types'

const HOME = '/Users/me'

test('folders: first folder under home is one root, a project outside home hangs off its parent', () => {
  assert.deepEqual(folderPath('/Users/me/Space/Dev/projects/app', HOME), ['~/Space', 'Dev', 'projects'])
  assert.deepEqual(folderPath('/Users/me/Space/app', HOME), ['~/Space'])
  assert.deepEqual(folderPath('/Users/me/app', HOME), ['~'])
  assert.deepEqual(folderPath('/Volumes/disk/Courses/Drumeo/', HOME), ['/Volumes/disk/Courses'])
  assert.deepEqual(folderPath('/app', HOME), ['/'])
})

test('folders keep Windows drive roots, UNC shares and a literal backslash on POSIX', () => {
  const home = 'C:\\Users\\Alex\\'
  assert.deepEqual(folderPath('c:\\Users\\Alex\\Work\\Team\\Demo\\', home), ['~/Work', 'Team'])
  assert.deepEqual(folderPath('C:/Users/Alex/app', home), ['~'])
  assert.deepEqual(folderPath('C:/Users/Alexander/app', home), ['C:/Users/Alexander'])
  assert.deepEqual(folderPath('D:\\Demo', home), ['D:/'])
  assert.deepEqual(folderPath('\\\\server\\share\\Demo', home), ['//server/share'])
  assert.deepEqual(folderPath('\\\\wsl$\\Ubuntu\\home\\dev\\app', home), ['//wsl$/Ubuntu/home/dev'])
  assert.deepEqual(folderPath('/Users/me/one\\two/repo', HOME), ['~/one\\two'])
})

test('drive root home and extended Windows paths group without changing workspace keys', () => {
  assert.deepEqual(folderPath('\\\\?\\c:\\Projects\\Team\\App', 'C:\\'), ['~/Projects', 'Team'])
  assert.deepEqual(folderPath('\\\\?\\UNC\\server\\share\\Demo', null), ['//server/share'])
  const path = 'D:\\Work\\Example'
  const workspace = { name: 'Example', path, projectId: 'repo', branch: null }
  const id = 'repo::' + path
  const [group] = buildTree([{ id: 'repo', name: 'Example', path }], [
    { ...workspace, id: id + '::workspace:second' },
    { ...workspace, id, path: 'd:/Work/Example' }
  ], null)
  const [main] = group.children
  assert.equal(main.key, 'ws:' + id)
  assert.equal(main.children[1].key, 'ws:' + id + '::workspace:second')
})

test('a mixed-separator network share finds the main checkout even when a linked one appears first', () => {
  const project = { id: 'p', name: 'Demo', path: '//server\\share/Team\\Demo' }
  const rows = ['//server/share/Team/Branch', '\\\\server\\share\\Team\\Demo'].map(path => ({
    id: 'r::' + path, name: 'Demo', path, projectId: project.id, branch: 'main'
  }))
  const [parent] = buildTree([project], rows, null)
  assert.equal(parent.label, '//server/share/Team')
  const [main] = parent.children
  assert.ok(main.kind === 'workspace' && main.workspaceId === rows[1].id)
})

test('the main checkout matches across separators without rewriting host IDs or merging case-sensitive paths', () => {
  const projects = [{ id: 'p', name: 'Demo', path: 'C:\\Work\\Demo\\' }]
  const workspaces = ['C:/Work/demo', 'c:/Work/Demo'].map(path => ({
    id: 'repo::' + path, path, name: 'Demo', projectId: 'p', branch: 'main'
  }))
  const [group] = buildTree(projects, workspaces, null)
  const [project] = group.children
  assert.equal(project.kind === 'workspace' && project.workspaceId, workspaces[1].id)
  assert.equal(project.children[0].key, 'ws:repo::c:/Work/Demo:primary')
})

const labels = (nodes: readonly TreeNode[]): string[] => nodes.map((node) => node.label)

test('builds the folder tree: folders first, then projects, each sorted', () => {
  const projects = [
    { id: 'p1', name: 'zeta', path: `${HOME}/Space/Dev/zeta` },
    { id: 'p2', name: 'Alpha', path: `${HOME}/Space/Dev/alpha` },
    { id: 'p3', name: 'nested', path: `${HOME}/Space/Dev/projects/nested` },
    { id: 'p4', name: 'drumeo', path: '/Volumes/disk/Courses/Drumeo' },
    { id: 'p5', name: 'secret', path: `${HOME}/Space/Dev/secret`, hidden: true }
  ]
  const workspaces = projects.map((project) => ({
    id: `w-${project.id}`,
    name: project.name,
    projectId: project.id,
    path: project.path,
    branch: 'main'
  }))
  const tree = buildTree(projects, workspaces, HOME)
  assert.deepEqual(labels(tree), ['/Volumes/disk/Courses', '~/Space'])
  const dev = (tree[1].children[0] as GroupNode).children
  assert.deepEqual(labels(dev), ['projects', 'Alpha', 'zeta'])
})

test('a project with other worktrees folds: the main checkout is its first child, then the linked ones', () => {
  const projects = [{ id: 'p1', name: 'app', path: `${HOME}/Space/app` }]
  const workspaces = [
    { id: 'w2', name: 'feature', projectId: 'p1', path: `${HOME}/orca/app/feature`, branch: 'feature/x' },
    { id: 'w1', name: 'main', projectId: 'p1', path: `${HOME}/Space/app`, branch: 'main' }
  ]
  const [root] = buildTree(projects, workspaces, HOME)
  const [project] = root.children
  assert.equal(project.kind === 'workspace' && project.workspaceId, 'w1')
  assert.equal(project.kind === 'workspace' && project.detail, undefined)
  assert.equal(project.kind === 'workspace' && isProjectFolder(project), true)
  const [primary, linked] = project.children
  assert.equal(primary.kind === 'workspace' && primary.primary, true)
  assert.equal(primary.label, 'app')
  assert.equal(primary.kind === 'workspace' && primary.detail, 'main')
  assert.equal(primary.kind === 'workspace' && primary.workspaceId, 'w1')
  assert.notEqual(primary.key, project.key)
  assert.equal(linked.kind === 'workspace' && linked.linked, true)
  assert.equal(linked.kind === 'workspace' && linked.detail, 'feature/x')
})

test('the primary child stays first whatever the worktrees are called, and takes the status', () => {
  const projects = [{ id: 'p1', name: 'zz', path: `${HOME}/Space/zz` }]
  const workspaces = [
    { id: 'w2', name: 'aaa', projectId: 'p1', path: `${HOME}/orca/zz/aaa`, branch: 'a' },
    { id: 'w1', name: 'zz', projectId: 'p1', path: `${HOME}/Space/zz`, branch: 'main', status: { state: 'working', unread: false } }
  ]
  const [root] = buildTree(projects, workspaces, HOME)
  const [project] = root.children
  assert.deepEqual(labels(project.children), ['zz', 'aaa'])
  assert.equal(project.kind === 'workspace' && project.attention, 'none')
  assert.equal(project.children[0].kind === 'workspace' && project.children[0].attention, 'working')
})

test('a project without other worktrees is one row that opens its workspace', () => {
  const projects = [{ id: 'p1', name: 'app', path: `${HOME}/Space/app` }]
  const workspaces = [{ id: 'w1', name: 'app', projectId: 'p1', path: `${HOME}/Space/app`, branch: 'main' }]
  const [root] = buildTree(projects, workspaces, HOME)
  const [project] = root.children
  assert.equal(project.children.length, 0)
  assert.equal(project.kind === 'workspace' && isProjectFolder(project), false)
  assert.equal(project.kind === 'workspace' && project.detail, 'main')
})

test('folder workspaces have no branch, and the tree stays plain JSON', () => {
  const projects = [{ id: 'p1', name: 'notes', path: `${HOME}/Space/notes` }]
  const workspaces = [{ id: 'w1', name: 'notes', projectId: 'p1', path: `${HOME}/Space/notes`, branch: null }]
  const tree = buildTree(projects, workspaces, HOME)
  assert.deepEqual(JSON.parse(JSON.stringify(tree)), tree)
})

test('status becomes the strongest need: permission over unread over working', () => {
  const projects = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, path: `${HOME}/Space/${id}` }))
  const statuses = [
    { state: 'working', unread: true },
    { state: 'permission', unread: true },
    { state: 'working', unread: false },
    { state: 'inactive', unread: false }
  ]
  const workspaces = projects.map((project, index) => ({
    id: `w-${project.id}`,
    name: project.id,
    projectId: project.id,
    path: project.path,
    branch: null,
    status: statuses[index]
  }))
  const [root] = buildTree(projects, workspaces, HOME)
  const attention = root.children.map((node) => (node.kind === 'workspace' ? node.attention : null))
  assert.deepEqual(attention, ['unread', 'permission', 'working', 'none'])
})

test('a workspace carries its last activity time; none or zero leaves it out', () => {
  const projects = [{ id: 'p1', name: 'app', path: `${HOME}/app` }]
  const row = { id: 'w1', name: 'app', projectId: 'p1', path: `${HOME}/app`, branch: 'main' }
  const find = (lastActivityAt?: number | null): TreeNode => {
    const [group] = buildTree(projects, [{ ...row, status: { state: 'done', unread: false, lastActivityAt } }], HOME)
    return (group as GroupNode).children[0]
  }
  assert.equal((find(1234) as { activeAt?: number }).activeAt, 1234)
  assert.equal('activeAt' in find(null), false)
  assert.equal('activeAt' in find(0), false)
})
