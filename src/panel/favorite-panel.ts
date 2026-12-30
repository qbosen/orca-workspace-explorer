import { savePreference } from './save-preference'
import { closePopover, openPopover, buildEditForm } from './menu'
import { icon, type IconName } from './icons'
import { setTip } from './tooltip'
import { t } from './i18n'
import {
  createFolder,
  destinations,
  dropPlacement,
  groupChildren,
  moveFavorite,
  removeFolder,
  restoreLayout,
  LAYOUT_KEY,
  PANE_KEY,
  ROOT,
  type Layout,
  type FavoriteNode,
  type Placement
} from './favorite-tree'

type Leaf = (id: string, filter: boolean) => HTMLElement | DocumentFragment | null

function control(label: string, glyph: IconName, invoke: () => void, cls = 'tool') {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = cls
  el.setAttribute('aria-label', label)
  el.append(icon(glyph))
  el.addEventListener('click', (e) => {
    e.stopPropagation()
    invoke()
  })
  if (cls === 'menu-item') {
    el.setAttribute('role', 'menuitem')
    el.append(label)
  } else setTip(el, label)
  return el
}

function popup(anchor: HTMLElement, content: HTMLElement) {
  const box = anchor.getBoundingClientRect()
  openPopover({ x: box.left, y: box.bottom + 2, onClose: () => anchor.focus({ preventScroll: true }) }, content)
  content.querySelector<HTMLElement>('input,button:enabled')?.focus()
}

export class FavoritePanel {
  readonly element = document.createElement('div')
  readonly tab = document.createElement('button')
  readonly mainTab = document.createElement('button')
  readonly list = document.createElement('div')
  readonly section = document.createElement('button')
  private header = document.createElement('div')
  private tabs = document.createElement('div')
  private inline = false
  private count = document.createElement('span')
  private tools = document.createElement('div')
  private foldAll = control(t('收起所有收藏目录'), 'collapseAll', () => this.foldFolders())
  private add = control(t('新建收藏目录'), 'folderPlus', () => this.edit(this.add, ROOT))
  private layout: Layout = []
  private members: readonly string[] = []
  private active = false
  private dragId = ''
  private external = false
  private scrollFrame = 0
  private scrollSpeed = 0
  private lastScroll = 0
  private marker?: HTMLElement
  private saving: Promise<unknown> = Promise.resolve()

  constructor(
    private main: HTMLElement,
    private render: () => void,
    private error: (reason: unknown) => void,
    private saveMembers: (members: string[]) => void,
    private mainAction: HTMLButtonElement,
    private settings: HTMLButtonElement,
    private projectGroupDrop: (event: DragEvent, drop: boolean) => boolean,
    toggleSection: () => void
  ) {
    this.element.className = 'upper-pane'
    const { header, tabs, section } = this
    section.type = 'button'
    section.className = 'section-toggle header-title'
    section.setAttribute('aria-controls', 'pane-favorites')
    section.onclick = toggleSection
    tabs.className = 'upper-tabs'
    tabs.setAttribute('role', 'tablist')
    this.count.className = 'section-count'
    for (const [tab, panel, name] of [
      [this.mainTab, main, 'main'],
      [this.tab, this.list, 'favorites']
    ] as const) {
      tab.type = 'button'
      tab.id = 'tab-' + name
      panel.id = 'pane-' + name
      tab.setAttribute('role', 'tab')
      tab.setAttribute('aria-controls', panel.id)
      panel.setAttribute('role', 'tabpanel')
      panel.setAttribute('aria-labelledby', tab.id)
      tab.onclick = () => this.select(tab === this.tab)
      tab.onkeydown = (e) => {
        if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return
        e.preventDefault()
        this.select(e.key === 'End' || (e.key !== 'Home' && !this.active))
        ;(this.active ? this.tab : this.mainTab).focus()
      }
      tabs.append(tab)
    }
    this.tools.className = 'upper-tools'
    this.list.className = 'tree fav-tree'
    this.list.tabIndex = 0
    this.list.addEventListener('keydown', (e) => {
      if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return
      const actions = Array.from(
        this.list.querySelectorAll<HTMLElement>('.bookmark-toggle:enabled,.row,.session-item:enabled')
      )
      if (!actions.length) return
      const at = actions.indexOf(document.activeElement as HTMLElement)
      const target = e.key === 'Home' ? 0 : e.key === 'End' ? actions.length - 1 : at + (e.key === 'ArrowDown' ? 1 : -1)
      e.preventDefault()
      e.stopPropagation()
      actions[Math.max(0, Math.min(target, actions.length - 1))].focus()
    })
    this.list.ondragover = (e) => this.onDrag(e, false)
    this.list.ondrop = (e) => this.onDrag(e, true)
    this.list.ondragleave = (e) => {
      if (!(e.relatedTarget instanceof Node) || !this.list.contains(e.relatedTarget)) {
        this.clearMarker()
        this.autoScroll(0)
      }
    }
    for (const target of [this.tab, this.section]) {
      target.ondragover = (e) => {
        if (!this.external) return
        e.preventDefault()
        target.classList.add('drop-target')
      }
      target.ondragleave = () => target.classList.remove('drop-target')
      target.ondrop = (e) => {
        if (!this.external) return
        e.preventDefault()
        const id = this.dragId
        this.finish()
        if (!this.members.includes(id)) this.saveMembers([...this.members, id])
        else this.render()
      }
    }
    header.append(tabs, section, this.tools)
    this.element.append(header, this.list, main)
    this.show()
  }

  localize() {
    this.section.setAttribute('aria-label', t('收藏'))
    this.tabs.setAttribute('aria-label', t('导航视图'))
    this.list.setAttribute('aria-label', t('收藏'))
    this.mainTab.setAttribute('aria-label', t('主面板'))
    this.tab.setAttribute('aria-label', t('收藏'))
    this.mainTab.replaceChildren(icon('repo'), t('主面板'))
    this.tab.replaceChildren(icon('star'), t('收藏'))
    if (!this.inline) this.tab.append(this.count)
    this.add.setAttribute('aria-label', t('新建收藏目录'))
    setTip(this.add, t('新建收藏目录'))
  }

  get inMain() {
    return this.inline
  }
  get selected() {
    return !this.inline && this.active
  }

  setInMain(enabled: boolean) {
    if (this.inline === enabled) return
    if (this.selected) this.lastScroll = this.list.scrollTop
    this.inline = enabled
    this.element.scrollTop = 0
    this.show()
  }

  get dragging() {
    return !!this.dragId
  }

  restore(tab: string, layout: Layout, favorites: readonly string[]) {
    this.members = favorites
    this.layout = layout
    this.active = tab === 'favorites'
    this.show()
  }

  // A project can be dragged directly into a visible favorite folder.
  startProjectDrag(key: string) {
    if (!this.inline) return
    this.dragId = key
    this.external = true
    this.list.classList.add('sorting')
  }

  endProjectDrag() {
    if (this.inline && this.external) this.finish()
  }

  // Only accept drags started inside this instance. No application keys in the OS clipboard.
  watchSources(element: HTMLElement) {
    element.addEventListener('dragstart', (e) => {
      const source = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-star-key]') : null
      if (!source?.dataset.starKey) return
      e.stopPropagation()
      this.dragId = source.dataset.starKey
      this.external = true
      if (!this.list.hidden) this.list.classList.add('sorting')
      if (e.dataTransfer) {
        e.dataTransfer.setData('application/x-orca-favorite', 'shortcut')
        e.dataTransfer.effectAllowed = 'copyMove'
      }
      source.ondragend = () => {
        if (this.external) {
          this.finish()
          this.render()
        }
      }
    })
  }

  private show() {
    this.element.classList.toggle('combined', this.inline)
    this.header.className = this.inline ? 'header favorites-header' : 'upper-nav'
    this.tabs.hidden = this.inline
    this.section.hidden = !this.inline
    this.main.hidden = this.selected
    this.list.hidden = !this.inline && !this.active
    for (const [panel, tab] of [
      [this.main, this.mainTab],
      [this.list, this.tab]
    ] as const) {
      panel.setAttribute('role', this.inline ? 'group' : 'tabpanel')
      if (this.inline) panel.removeAttribute('aria-labelledby')
      else panel.setAttribute('aria-labelledby', tab.id)
    }
    if (this.inline) this.settings.before(this.mainAction)
    else {
      this.mainAction.remove()
      this.tab.append(this.count)
    }
    this.tools.replaceChildren(...(this.inline || this.active ? [this.foldAll, this.add] : [this.mainAction]))
    for (const tab of [this.mainTab, this.tab]) {
      const selected = (tab === this.tab) === this.active
      tab.setAttribute('aria-selected', String(selected))
      tab.tabIndex = selected ? 0 : -1
    }
  }

  select(favorites: boolean) {
    if (this.inline || favorites === this.active || this.dragging) return
    if (this.active) this.lastScroll = this.list.scrollTop
    this.active = favorites
    this.show()
    this.render()
    if (this.active) this.list.scrollTop = this.lastScroll
    void savePreference(PANE_KEY, favorites ? 'favorites' : 'main').catch(this.error)
  }

  // Only the local star list controls membership.
  sync(favorites: readonly string[]) {
    if (this.members === favorites) return
    this.members = favorites
    const next = restoreLayout(this.layout, favorites)
    if (this.layout.length) this.persist(next)
    this.layout = next
  }

  private persist(next: Layout) {
    this.saving = this.saving.then(() => savePreference(LAYOUT_KEY, [...next])).catch(this.error)
  }

  private change(next: Layout, focus?: string) {
    if (next === this.layout) return
    this.layout = next
    this.persist(next)
    this.render()
    if (focus)
      this.list
        .querySelector<HTMLElement>('[data-bookmark="' + CSS.escape(focus) + '"]')
        ?.scrollIntoView({ block: 'nearest' })
  }

  private foldFolders() {
    const fold = this.layout.some((n) => n.name && !n.folded)
    this.change(this.layout.map((n) => (n.name ? { ...n, folded: fold } : n)))
  }

  private edit(anchor: HTMLElement, parent: string, folder?: FavoriteNode) {
    const form = buildEditForm({
      name: folder?.name ?? '',
      title: folder ? t('重命名目录') : parent ? t('新建子目录') : t('新建收藏目录'),
      submitLabel: folder ? t('保存') : t('创建'),
      onSave: (name) => {
        if (this.layout.some((n) => n.name === name && n.parent === parent && n.id !== folder?.id)) {
          const input = form.querySelector('input')!
          input.setCustomValidity(t('该目录下已有同名文件夹'))
          input.reportValidity()
          input.oninput = () => input.setCustomValidity('')
          return
        }
        closePopover()
        if (folder)
          this.change(
            this.layout.map((n) => (n.id === folder.id ? { ...n, name } : n)),
            folder.id
          )
        else {
          const next = createFolder(this.layout, parent, name, crypto.getRandomValues(new Uint32Array(4)).join('-'))
          this.change(next, next.at(-1)?.id)
        }
      }
    })
    form.querySelector('input')?.setAttribute('aria-label', t('目录名称'))
    popup(anchor, form)
  }

  private moveMenu(anchor: HTMLElement, node: FavoriteNode) {
    const menu = document.createElement('div')
    menu.className = 'menu bookmark-menu'
    menu.setAttribute('role', 'menu')
    menu.setAttribute('aria-label', t('移动到'))
    for (const dest of destinations(this.layout, node.id)) {
      const item = control(
        dest.id ? dest.label : t('收藏根目录'),
        dest.id ? 'folder' : 'home',
        () => {
          closePopover()
          this.change(moveFavorite(this.layout, node.id, dest.id, 'inside'), node.id)
        },
        'menu-item'
      )
      item.disabled = node.parent === dest.id
      menu.append(item)
    }
    popup(anchor, menu)
  }

  private folderMenu(anchor: HTMLElement, node: FavoriteNode) {
    const menu = document.createElement('div')
    menu.className = 'menu bookmark-menu'
    menu.setAttribute('role', 'menu')
    menu.append(
      control(t('新建子目录'), 'folderPlus', () => this.edit(anchor, node.id), 'menu-item'),
      control(t('重命名'), 'edit', () => this.edit(anchor, node.parent, node), 'menu-item'),
      control(t('移动到…'), 'folderInput', () => this.moveMenu(anchor, node), 'menu-item'),
      control(
        t('删除目录，保留内容'),
        'folderX',
        () => {
          closePopover()
          this.change(removeFolder(this.layout, node.id), node.parent)
        },
        'menu-item'
      )
    )
    popup(anchor, menu)
  }

  private folderRow(node: FavoriteNode, expanded: boolean, count: number, filtered: boolean) {
    const row = document.createElement('div')
    row.className = 'bookmark-folder'
    const label = node.name!
    const toggle = control(
      label,
      expanded ? 'chevronDown' : 'chevron',
      () => {
        this.change(this.layout.map((n) => (n.id === node.id ? { ...n, folded: expanded } : n)))
      },
      'bookmark-toggle'
    )
    toggle.dataset.focus = node.id
    toggle.setAttribute('aria-expanded', String(expanded))
    toggle.disabled = filtered
    const title = document.createElement('span')
    title.className = 'bookmark-name'
    title.textContent = label
    const amount = document.createElement('span')
    amount.className = 'section-count'
    amount.textContent = String(count)
    toggle.append(icon(expanded ? 'folderOpen' : 'folder'), title, amount)
    const plus = control(t('在 {0} 下新建子目录',label), 'folderPlus', () => this.edit(plus, node.id))
    const more = control(t('{0} 的目录操作',label), 'more', () => this.folderMenu(more, node))
    more.setAttribute('aria-haspopup', 'menu')
    plus.hidden = filtered
    row.append(toggle, plus, more)
    row.oncontextmenu = (e) => {
      e.preventDefault()
      this.folderMenu(more, node)
    }
    row.onkeydown = (e) => {
      if (e.key === 'F2') {
        e.preventDefault()
        this.edit(toggle, node.parent, node)
      }
      if (e.target === toggle && ((e.key === 'ArrowLeft' && expanded) || (e.key === 'ArrowRight' && !expanded))) {
        e.preventDefault()
        toggle.click()
      }
    }
    return row
  }

  private clearMarker() {
    this.marker?.classList.remove('bookmark-before', 'bookmark-after', 'bookmark-inside')
    this.marker = undefined
  }

  private autoScroll(speed: number) {
    this.scrollSpeed = speed
    if (!speed) {
      cancelAnimationFrame(this.scrollFrame)
      this.scrollFrame = 0
    } else if (!this.scrollFrame) {
      const frame = () => {
        const scroller = this.inline ? this.element : this.list
        scroller.scrollTop += this.scrollSpeed
        this.scrollFrame = requestAnimationFrame(frame)
      }
      this.scrollFrame = requestAnimationFrame(frame)
    }
  }

  private finish() {
    this.autoScroll(0)
    this.external = false
    this.tab.classList.remove('drop-target')
    this.section.classList.remove('drop-target')
    this.clearMarker()
    this.dragId = ''
    this.list.classList.remove('sorting')
  }

  private onDrag(event: DragEvent, drop: boolean) {
    if (!this.dragId) return
    const box = (this.inline ? this.element : this.list).getBoundingClientRect()
    if (!drop) this.autoScroll(event.clientY < box.top + 18 ? -5 : event.clientY > box.bottom - 18 ? 5 : 0)
    if (this.external && this.projectGroupDrop(event, drop)) {
      this.clearMarker()
      return
    }
    const block = event.target instanceof Element ? event.target.closest<HTMLElement>('.bookmark-block') : null
    const hit = block?.querySelector<HTMLElement>('[data-bookmark]')
    if (block && !hit) return
    const target = hit?.dataset.bookmark ?? ROOT
    const rect = hit?.getBoundingClientRect()
    const placement: Placement = rect
      ? dropPlacement(hit!.classList.contains('bookmark-folder'), (event.clientY - rect.top) / rect.height)
      : 'inside'
    const add = this.external && !this.members.includes(this.dragId)
    const layout = add ? [...this.layout, { id: this.dragId, parent: ROOT }] : this.layout
    const next = moveFavorite(layout, this.dragId, target, placement)
    this.clearMarker()
    if (next === layout) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    if (drop) {
      const id = this.dragId
      this.finish()
      if (add) this.saveMembers([...this.members, id])
      this.change(next, id)
    } else {
      this.marker = hit ?? this.list
      this.marker.classList.add('bookmark-' + placement)
    }
  }

  private enableDrag(row: HTMLElement, node: FavoriteNode) {
    row.draggable = true
    row.dataset.bookmark = node.id
    row.ondragstart = (e) => {
      this.dragId = node.id
      this.list.classList.add('sorting')
      row.classList.add('dragging')
      if (e.dataTransfer) {
        e.dataTransfer.setData('application/x-orca-favorite', 'move')
        e.dataTransfer.effectAllowed = 'move'
      }
    }
    row.ondragend = () => {
      row.classList.remove('dragging')
      if (this.dragId) {
        this.finish()
        this.render()
      }
    }
  }

  draw(favorites: readonly string[], needle: string, leaf: Leaf, readonly = false, folded = false) {
    this.count.textContent = String(favorites.length)
    if (this.inline) {
      this.list.hidden = folded && !needle
      this.section.disabled = !!needle
      this.section.setAttribute('aria-expanded', String(!this.list.hidden))
      this.section.replaceChildren(icon(this.list.hidden ? 'chevron' : 'chevronDown'), t('收藏'), this.count)
      this.tools.hidden = this.list.hidden
    } else this.tools.hidden = false
    if (this.list.hidden) {
      this.list.replaceChildren()
      return
    }
    const visible = new Set(favorites)
    const layout = readonly
      ? restoreLayout(null, favorites)
      : this.layout.filter((node) => node.name || visible.has(node.id))
    const children = groupChildren(layout)
    const dirs = layout.filter((n) => n.name)
    const expand = dirs.every((n) => n.folded)
    const foldTitle = expand ? t('展开所有收藏目录') : t('收起所有收藏目录')
    this.foldAll.disabled = !!needle || dirs.length === 0
    this.foldAll.replaceChildren(icon(expand ? 'expandAll' : 'collapseAll'))
    this.foldAll.setAttribute('aria-label', foldTitle)
    setTip(this.foldAll, foldTitle)
    this.add.disabled = readonly || !!needle
    const draggable = !needle && !readonly
    const drawLevel = (parent: string, depth: number, filter: boolean) => {
      const part = document.createDocumentFragment()
      for (const node of children.get(parent) ?? []) {
        const block = document.createElement('div')
        block.className = depth ? 'bookmark-block nested' : 'bookmark-block'
        block.style.setProperty('--nest', String(depth))
        let row: HTMLElement
        if (node.name) {
          const expanded = !!needle || !node.folded
          const match = node.name.toLowerCase().includes(needle)
          const nested = expanded ? drawLevel(node.id, depth + 1, filter && !match) : null
          if (filter && !match && !nested?.childElementCount) continue
          row = this.folderRow(node, expanded, children.get(node.id)?.length ?? 0, !!needle)
          block.append(row)
          part.append(block)
          if (nested) part.append(nested)
        } else {
          const content = leaf(node.id, filter)
          if (!content) continue
          block.append(content)
          row = block.querySelector<HTMLElement>('.row, .entry-favorite')!
          for (const project of block.querySelectorAll<HTMLElement>('.row')) {
            project.tabIndex = -1
            project.dataset.focus = 'favorite-project/' + project.dataset.key
            project.onkeydown = (e) => {
              if (e.target !== project || (e.key !== 'Enter' && e.key !== ' ')) return
              e.preventDefault()
              project.click()
            }
          }
          if (dirs.length && !readonly) {
            const label = row.querySelector('.label,.session-title')?.textContent ?? t('收藏')
            const move = control(t('移动 {0} 到目录',label), 'folderInput', () => this.moveMenu(move, node))
            move.classList.add('bookmark-move')
            move.dataset.focus = 'move/' + node.id
            move.setAttribute('aria-haspopup', 'menu')
            row.append(move)
          }
          part.append(block)
        }
        if (draggable) this.enableDrag(row, node)
      }
      return part
    }
    const body = drawLevel(ROOT, 0, !!needle)
    if (!body.childElementCount) {
      const empty = document.createElement('div')
      empty.className = 'favorite-empty'
      empty.append(icon('star'), needle ? t('没有匹配的收藏') : t('点击项目、机器人或对话旁的星标即可收藏。'))
      body.append(empty)
    }
    const rootDrop = document.createElement('div')
    rootDrop.className = 'root-drop'
    rootDrop.textContent = t('移到收藏根目录')
    this.list.replaceChildren(body, rootDrop)
  }
}
