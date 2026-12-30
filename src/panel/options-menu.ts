// The "Display options" window under the gear: drawn like Orca's "Workspace options" popover.
import { DENSITY_LABELS, DENSITY_MODES, DETAIL_LABELS, DETAIL_MODES, FOLDER_MARKS, FOLDER_MARK_LABELS, GROUP_LABELS, GROUP_MODES, GUIDE_LABELS, GUIDE_MODES, SETTING_TITLES, SORT_LABELS, SORT_MODES, defaultSortDirection, hasSortDirection, type DensityMode, type DetailMode, type FolderMark, type GroupMode, type GuideMode, type SortDirection, type SortMode, type TimeMode } from './display'
import { icon, type IconName } from './icons'
import { closePopover } from './menu'
import { t, language, type Language } from './i18n'
import { setTip } from './tooltip'
import { inlineKinds, type InlineChildren } from './local-config'

export type OptionsMenuOptions = {
  onImport: (button: HTMLButtonElement) => void
  onLanguage: (language: Language) => void
  group: GroupMode
  onGroup: (mode: GroupMode) => void
  detail: DetailMode
  onDetail: (mode: DetailMode) => void
  folders: FolderMark
  onFolders: (mark: FolderMark) => void
  guides: GuideMode
  onGuides: (mode: GuideMode) => void
  density: DensityMode
  onDensity: (mode: DensityMode) => void
  time: TimeMode
  onTime: (mode: TimeMode) => void
  inlineChildren: InlineChildren
  onInlineChildren: (next: InlineChildren) => void
  favoritesInMain: boolean
  onFavoritesInMain: (enabled: boolean) => void
  remoteIcons: boolean
  onRemoteIcons: (enabled: boolean) => void
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  return node
}

type Labels<T extends string> = Record<T, { short: string; full: string }>

/** One titled row of segments, as Orca's "Group by": one choice, arrows move it, a click applies it. */
function segmented<T extends string>(title: string, values: readonly T[], labels: Labels<T>, selected: T, onPick: (value: T) => void): HTMLElement[] {
  const section = el('div', 'options-section')
  section.textContent = t(title)
  const group = el('div', 'options-group')
  group.setAttribute('role', 'radiogroup')
  group.setAttribute('aria-label', t(title))

  const items = values.map((value) => {
    const item = el('button', 'segment')
    item.type = 'button'
    item.setAttribute('role', 'radio')
    item.setAttribute('aria-label', t(labels[value].full))
    setTip(item, t(labels[value].full))
    item.textContent = t(labels[value].short)
    item.addEventListener('click', () => {
      onPick(value)
      mark(value)
    })
    return { value, item }
  })
  const mark = (picked: T): void => {
    for (const { value, item } of items) {
      item.setAttribute('aria-checked', String(value === picked))
      item.tabIndex = value === picked ? 0 : -1
      item.classList.toggle('on', value === picked)
    }
  }
  mark(selected)
  const current = items.find(({ value }) => value === selected)
  if (current) current.item.dataset.autofocus = ''
  group.append(...items.map(({ item }) => item))

  group.addEventListener('keydown', (event) => {
    const at = items.findIndex(({ item }) => item === document.activeElement)
    const go = (target: (typeof items)[number] | undefined): void => {
      if (!target) return
      target.item.focus()
      target.item.click()
      event.preventDefault()
    }
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        return go(items[Math.min(items.length - 1, at + 1)])
      case 'ArrowLeft':
      case 'ArrowUp':
        return go(items[Math.max(0, at - 1)])
    }
  })
  return [section, group]
}

/** One switch row, as Orca's Filters in "Workspace options": icon and label on the left, pill toggle on the right. */
export function toggleRow(title: string, tip: string, glyph: IconName, checked: boolean, onToggle: (next: boolean) => void): HTMLElement {
  let on = checked
  const button = el('button', 'options-toggle')
  button.type = 'button'
  button.setAttribute('role', 'switch')
  setTip(button, t(tip))
  const main = el('span', 'options-toggle-main')
  const mark = el('span', 'options-toggle-icon')
  mark.appendChild(icon(glyph))
  const label = el('span', 'options-toggle-label')
  label.textContent = t(title)
  main.append(mark, label)
  const track = el('span', 'switch')
  track.setAttribute('aria-hidden', 'true')
  track.appendChild(el('span', 'switch-thumb'))
  button.append(main, track)
  const sync = (): void => {
    button.setAttribute('aria-checked', String(on))
    button.classList.toggle('on', on)
  }
  sync()
  button.addEventListener('click', () => {
    on = !on
    sync()
    onToggle(on)
  })
  return button
}

function expansionOptions(options: OptionsMenuOptions): HTMLElement {
  const section = el('div', 'expansion-options')
  const header = el('button', 'options-toggle')
  header.type = 'button'
  header.setAttribute('aria-label', t(SETTING_TITLES.inlineChildren))
  header.setAttribute('aria-expanded', 'false')
  header.setAttribute('aria-controls', 'inline-options')
  const name = el('span', 'options-toggle-main')
  const mark = el('span', 'options-toggle-icon')
  mark.append(icon('branch'))
  name.append(mark, t(SETTING_TITLES.inlineChildren))
  const summary = el('span', 'expansion-summary')
  header.append(name, summary, icon('chevron'))
  const body = el('div', 'expansion-body')
  body.id = 'inline-options'
  body.hidden = true
  const note = el('div', 'expansion-note')
  note.textContent = t('选择可在主面板展开的内容。点击数量也能在下方查看详情。')
  body.append(note)
  let chosen = options.inlineChildren
  const sync = () => {
    const n = inlineKinds.filter(k => chosen[k]).length
    summary.textContent = n === 0 ? t('仅下栏') : n === inlineKinds.length ? t('全部开启') : n + ' / ' + inlineKinds.length
  }
  const labels: Record<keyof InlineChildren, [string, IconName, string]> = {
    bots: ['机器人对话', 'chat', '在机器人下展开对话'],
    groups: ['群聊与话题', 'group', '在群聊下展开话题和成员'],
    worktrees: ['项目下的工作树', 'branch', '在项目下显示主工作树和关联工作树'],
    sessions: ['工作树内的会话', 'terminal', '在工作树下展开会话、终端、分屏和标签']
  }
  for (const key of inlineKinds) {
    const [title, glyph, tip] = labels[key]
    body.append(toggleRow(title, tip, glyph, chosen[key], enabled => {
      chosen = { ...chosen, [key]: enabled }
      sync()
      options.onInlineChildren(chosen)
    }))
  }
  header.onclick = () => {
    body.hidden = !body.hidden
    header.setAttribute('aria-expanded', String(!body.hidden))
    if (!body.hidden) section.scrollIntoView({block:'nearest'})
  }
  sync()
  section.append(header, body)
  return section
}

export function buildOptionsMenu(options: OptionsMenuOptions): HTMLElement {
  const root = el('div', 'menu options')
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', t('Display options'))
  const title = el('div', 'options-title')
  title.textContent = t('Display options')
  // The folder marks and tree guides describe the folder tree, so they show only while it is drawn.
  const folderOptions = el('div', 'options-folder')
  folderOptions.hidden = options.group !== 'folder'
  folderOptions.append(
    ...segmented(SETTING_TITLES.folders, FOLDER_MARKS, FOLDER_MARK_LABELS, options.folders, options.onFolders),
    ...segmented(SETTING_TITLES.guides, GUIDE_MODES, GUIDE_LABELS, options.guides, options.onGuides)
  )
  const separator = el('div', 'menu-separator')
  separator.setAttribute('role', 'separator')
  const projectsHeading = el('div', 'options-subtitle')
  projectsHeading.textContent = t('Projects')
  root.append(
    title,
    ...segmented<Language>(SETTING_TITLES.language, ['zh', 'en'] as const, {
      zh: { short: '中文', full: '中文' }, en: { short: 'English', full: 'English' }
    }, language(), options.onLanguage),
    toggleRow(SETTING_TITLES.favoritesInMain, '开启后，收藏显示在机器人上方。关闭后，收藏单独显示在一个页签中。', 'star', options.favoritesInMain, options.onFavoritesInMain),
    expansionOptions(options),
    separator.cloneNode(),
    ...segmented(SETTING_TITLES.density, DENSITY_MODES, DENSITY_LABELS, options.density, options.onDensity),
    ...segmented(SETTING_TITLES.detail, DETAIL_MODES, DETAIL_LABELS, options.detail, options.onDetail),
    toggleRow(SETTING_TITLES.time, 'Time since last activity', 'clock', options.time === 'show', (on) => options.onTime(on ? 'show' : 'hide')),
    separator,
    projectsHeading,
    ...segmented(SETTING_TITLES.group, GROUP_MODES, GROUP_LABELS, options.group, (mode) => {
      folderOptions.hidden = mode !== 'folder'
      options.onGroup(mode)
    }),
    folderOptions,
    toggleRow('加载外部项目图标', '从 GitHub 加载头像，从 Google 加载网站图标。请求可能包含仓库所有者名称或网站域名。', 'open', options.remoteIcons, options.onRemoteIcons)
  )
  const load = el('button', 'options-toggle')
  load.type = 'button'
  load.setAttribute('aria-haspopup', 'dialog')
  load.textContent = t('从社区版导入设置')
  load.addEventListener('click', () => options.onImport(load))
  root.append(separator.cloneNode(), load)
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' && !event.shiftKey && document.activeElement === root.lastElementChild) closePopover()
  })
  return root
}

export function confirmImport(title: string, summary: string, apply: () => void): HTMLElement {
  const root = el('div', 'edit-form')
  root.setAttribute('role', 'alertdialog')
  root.setAttribute('aria-label', title)
  const heading = el('div', 'options-title')
  heading.textContent = title
  const note = el('div', 'confirm-text')
  note.id = 'import-summary'
  note.textContent = summary
  root.setAttribute('aria-describedby', note.id)
  const actions = el('div', 'confirm-actions')
  const cancel = el('button', 'btn')
  cancel.type = 'button'
  cancel.textContent = t('Cancel')
  cancel.dataset.autofocus = ''
  cancel.onclick = closePopover
  const submit = el('button', 'btn primary')
  submit.type = 'button'
  submit.textContent = t('确认导入')
  submit.onclick = apply
  actions.append(cancel, submit)
  root.append(heading, note, actions)
  return root
}

export type SortMenuOptions = {
  sort: SortMode
  dir: SortDirection
  canReset: boolean
  onPick: (sort: SortMode, dir: SortDirection) => void
  onReset: () => void
}

/** Compact menu under the header's sort button: picking an inactive mode applies its default order; clicking the active one reverses it. */
export function buildSortMenu(options: SortMenuOptions): HTMLElement {
  let currentSort = options.sort
  let currentDir = options.dir
  let canReset = options.canReset
  const root = el('div', 'menu')
  root.setAttribute('role', 'menu')
  root.setAttribute('aria-label', t('Sort by'))
  const heading = el('div', 'options-section')
  heading.textContent = t('Sort by')
  root.appendChild(heading)

  const items = SORT_MODES.map((mode) => {
    const button = el('button', 'menu-item')
    button.type = 'button'
    button.setAttribute('role', 'menuitemradio')
    const radio = el('span', 'sort-radio')
    radio.setAttribute('aria-hidden', 'true')
    const label = el('span', 'launch-label')
    label.textContent = t(SORT_LABELS[mode])
    button.append(radio, label)
    button.addEventListener('click', () => {
      if (mode === currentSort) {
        if (!hasSortDirection(mode)) return
        currentDir = currentDir === 'asc' ? 'desc' : 'asc'
      } else {
        currentSort = mode
        currentDir = defaultSortDirection(mode)
      }
      sync()
      options.onPick(currentSort, currentDir)
    })
    root.appendChild(button)
    return { mode, button, radio, label }
  })

  const resetSeparator = el('div', 'menu-separator')
  resetSeparator.setAttribute('role', 'separator')
  const resetButton = el('button', 'menu-item')
  resetButton.type = 'button'
  resetButton.tabIndex = -1
  resetButton.setAttribute('role', 'menuitem')
  const resetIcon = el('span', 'sort-radio')
  resetIcon.setAttribute('aria-hidden', 'true')
  resetIcon.appendChild(icon('reset'))
  const resetLabel = el('span', 'launch-label')
  resetLabel.textContent = t('Reset manual order')
  resetButton.append(resetIcon, resetLabel)
  resetButton.addEventListener('click', () => {
    if (!canReset) return
    canReset = false
    sync()
    options.onReset()
  })
  root.append(resetSeparator, resetButton)

  const sync = (): void => {
    for (const { mode, button, radio, label } of items) {
      const active = mode === currentSort
      button.setAttribute('aria-checked', String(active))
      button.tabIndex = active ? 0 : -1
      radio.classList.toggle('on', active)
      button.replaceChildren(...(active && hasSortDirection(mode) ? [radio, label, icon(currentDir === 'asc' ? 'arrowUp' : 'arrowDown')] : [radio, label]))
    }
    resetButton.disabled = !canReset
  }
  sync()
  const active = items.find(({ mode }) => mode === currentSort)
  if (active) active.button.dataset.autofocus = ''

  root.addEventListener('keydown', (event) => {
    const focusable = [...items.map(({ button }) => button), ...(resetButton.disabled ? [] : [resetButton])]
    const at = focusable.findIndex((button) => button === document.activeElement)
    const go = (index: number): void => {
      focusable[(index + focusable.length) % focusable.length].focus()
      event.preventDefault()
    }
    if (event.key === 'ArrowDown') go(at + 1)
    else if (event.key === 'ArrowUp') go(at - 1)
    else if (event.key === 'Tab') closePopover()
  })
  return root
}
