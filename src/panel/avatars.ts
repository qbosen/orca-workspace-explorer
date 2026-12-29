import type { Item, SessionIndex } from '../sessions'
import type { TreeNode, WorkspaceNode } from '../types'
import { generateLetters, PALETTE } from '../repo-mark'
import { icon, projectIcon } from './icons'
import { markColors } from './mark'
import { MASCOTS } from './mascot-data'

type ProjectMark = Pick<WorkspaceNode, 'key' | 'label' | 'icon' | 'color'>

function color(key: string) {
  let id = 0
  for (let i = 0; i < key.length; i++) id = (id * 31 + key.charCodeAt(i)) >>> 0
  return PALETTE[1 + (id % (PALETTE.length - 1))]
}

function picture(face: HTMLElement, src: string) {
  const image = document.createElement('img')
  image.alt = ''
  image.draggable = false
  const fallback = face.textContent
  image.onerror = () => {
    face.textContent = fallback
  }
  image.src = src
  face.replaceChildren(image)
}

export class SessionAvatars {
  private bots = new Map<string, Item>()
  private projects = new Map<string, ProjectMark>()
  private rooms = new Map<string, Item[]>()
  // Only local workspace roots are joined to the SDK tree. A linked checkout
  // inherits its parent's mark even when that project is folded or hidden.
  index(index: SessionIndex, nodes: TreeNode[]) {
    this.bots = new Map(index.bots.map((bot) => [bot.key, bot]))
    this.projects.clear()
    this.rooms.clear()
    const assign = (item: Item, project: ProjectMark) => {
      if (!item.floating && (item.kind === 'workspace' || item.threadKey)) this.projects.set(item.key, project)
      for (const child of item.children ?? []) assign(child, project)
    }
    const visit = (tree: TreeNode[], parent?: WorkspaceNode) => {
      for (const node of tree) {
        if (node.kind === 'group') visit(node.children)
        else {
          const project = parent ?? node
          const workspace = index.workspaces[node.workspaceId]
          if (workspace && !node.primary) assign(workspace, project)
          visit(node.children, project)
        }
      }
    }
    visit(nodes)
    // A folder workspace can have active chats but no project in the SDK tree.
    // Use its own label and stable key, never another project's matching name.
    for (const root of Object.values(index.workspaces)) {
      if (!this.projects.has(root.key)) assign(root, root)
    }
    for (const group of index.groups) {
      const members = (group.children ?? []).filter((child) => child.kind === 'agent')
      this.rooms.set(group.key, members)
      for (const topic of group.children ?? []) {
        if (topic.kind === 'group') this.rooms.set(topic.key, members.length ? members : topic.children ?? [])
      }
    }
  }

  private bot(bot: Item) {
    const face = document.createElement('span')
    face.className = 'bot-face'
    const avatar = bot.avatar
    const tint = color(bot.key)
    for (const scheme of ['light', 'dark'] as const) {
      const tone = markColors(tint, scheme)
      face.style.setProperty('--mark-fg-' + scheme, tone.foreground)
      face.style.setProperty('--mark-bg-' + scheme, tone.background)
    }
    face.textContent = Array.from(bot.label.trim())[0]?.toUpperCase() ?? '?'
    if (avatar?.startsWith('mascot:')) {
      const id = avatar.slice(7)
      if (Object.hasOwn(MASCOTS, id)) picture(face, MASCOTS[id])
    } else if (avatar) {
      face.textContent = avatar
      face.classList.add('emoji')
    }
    return face
  }

  face(item: Item): Element | null {
    if (item.kind === 'bot') return this.bot(item)
    if (item.kind === 'group') {
      const group = document.createElement('span')
      group.className = 'group-face'
      const members = this.rooms.get(item.key) ?? []
      for (const m of members.slice(0, 2).reverse()) group.append(this.bot(this.bots.get(m.botKey ?? '') ?? m))
      if (!members.length) group.append(this.bot(item))
      if (members.length < 2) group.append(icon('chat'))
      return group
    }
    const project = this.projects.get(item.key)
    if (project)
      return projectIcon(
        project.icon ?? { type: 'letters', text: generateLetters(project.label) },
        project.color ?? color(project.key)
      )
    const bot = item.botKey && this.bots.get(item.botKey)
    return bot ? this.bot(bot) : null
  }
}
