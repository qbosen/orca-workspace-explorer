import { t, language } from './i18n'
import { icon, type IconName } from './icons'
import { openPopover, closePopover } from './menu'
import { toggleRow } from './options-menu'
import { TABS_KEY } from './local-config'
import { savePreference } from './save-preference'
import { setTip } from './tooltip'
import {
  defaultTabs, describeTab, moveEntry, originName, origins, resolveTabs, statuses, statusNames,
  tabName, tabPreview, tabRows, type ConversationTab, type TabEntry, type TabLayout
} from './conversation-tabs'

export type NativeNavigation = { available: () => boolean; enabled: () => boolean; toggle: (enabled: boolean) => void }

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}

function button(cls: string, label: string, onClick: () => void, glyph?: IconName) {
  const node = element('button', cls)
  node.type = 'button'
  node.setAttribute('aria-label', label)
  if (glyph) {
    node.append(icon(glyph))
    setTip(node, label)
  } else node.textContent = label
  node.onclick = onClick
  return node
}

function popup(anchor: HTMLElement, body: HTMLElement, cleanup?: () => void) {
  const box = anchor.getBoundingClientRect()
  openPopover({ x: box.right, y: box.bottom + 2, onClose: () => {
    cleanup?.()
    anchor.setAttribute('aria-expanded', 'false')
    anchor.focus({ preventScroll: true })
  } }, body)
  anchor.setAttribute('aria-expanded', 'true')
  body.querySelector('button')?.focus({ preventScroll: true })
}

const newId = () => crypto.getRandomValues(new Uint32Array(4)).join('-')

const nativeNote = 'Orca 的插件接口暂时无法直接打开浮动面板。开启后，插件会通过 macOS 辅助功能模拟点击 Threads 中的对应对话，可能将其标为已读。'

export class SessionTabs {
  readonly bar = element('div', 'session-nav')
  readonly settings = button('tool', '', () => this.manage(), 'settings')
  private selection = resolveTabs(defaultTabs())!
  private lastLayout?: TabLayout
  private locale = ''
  private saving = Promise.resolve()
  private dragging?: number
  refreshPreview?: () => void

  constructor(
    private change: () => void,
    private countText: (tab: ConversationTab) => string,
    private native: NativeNavigation,
    private error: (reason: unknown) => void
  ) {
    this.settings.setAttribute('aria-haspopup', 'dialog')
    this.settings.disabled = true
    new ResizeObserver(() => this.fit()).observe(this.bar)
  }

  restore(layout: TabLayout) {
    this.selection = resolveTabs(layout) ?? this.selection
    this.settings.disabled = false
  }

  private get layout() { return this.selection.layout }
  get active() { return this.selection.active }

  private update(entries: TabEntry[], active = this.layout.active) {
    const next = resolveTabs({ entries, active })
    if (!next) return
    this.selection = next
    this.saving = this.saving.then(() => savePreference(TABS_KEY, next.layout)).catch(this.error)
    this.change()
  }

  private select(tab: ConversationTab) {
    if (tab.id !== this.layout.active) this.update(this.layout.entries, tab.id)
  }

  render(scope?: HTMLElement) {
    const { bar, layout } = this
    const label = t('对话设置')
    this.settings.setAttribute('aria-label', label)
    setTip(this.settings, label)
    if (scope) {
      this.lastLayout = undefined
      bar.replaceChildren(scope)
      return
    }
    if (layout === this.lastLayout && this.locale === language()) return
    this.locale = language()
    this.lastLayout = layout
    bar.replaceChildren()
    for (const [i, { start, tabs }] of tabRows(layout.entries).entries()) {
      const row = element('div', 'conversation-row')
      const group = t('第 {0} 行', i + 1)
      row.setAttribute('role', 'group')
      row.setAttribute('aria-label', group)
      if (!tabs.length) {
        row.classList.add('empty-row')
        row.textContent = t('拖到这里另起一行')
        this.dropTarget(row, () => start)
      } else {
        for (const tab of tabs) {
          const b = button('session-tab', tabName(tab), () => this.select(tab))
          b.setAttribute('aria-pressed', String(tab.id === layout.active))
          b.dataset.focus = 'conversation/' + tab.id
          setTip(b, tabName(tab) + ' · ' + describeTab(tab))
          this.sortable(b, b, layout.entries.indexOf(tab), false)
          row.append(b)
        }
        const more = button('conversation-more', t('第 {0} 行的所有页签', i + 1), () => {
          const menu = element('div', 'conversation-overflow')
          for (const tab of tabs) {
            const pick = button('menu-item', tabName(tab), () => {
              closePopover()
              this.select(tab)
              this.bar.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
            })
            pick.replaceChildren(element('span', 'launch-label', tabName(tab)))
            if (tab.id === layout.active) pick.append(icon('check'))
            setTip(pick, describeTab(tab))
            menu.append(pick)
          }
          popup(more, menu)
        }, 'more')
        more.setAttribute('aria-haspopup', 'true')
        this.dropTarget(more, () => layout.entries.indexOf(tabs[tabs.length - 1]) + 1)
        row.append(more)
      }
      bar.append(row)
    }
    this.fit()
  }

  // Measure in the host font, reserving space for the active tab before hiding the tail.
  private fit() {
    const width = this.bar.clientWidth
    if (!width) return
    for (const row of this.bar.querySelectorAll<HTMLElement>('.conversation-row:not(.empty-row)')) {
      const tabs = Array.from(row.querySelectorAll<HTMLButtonElement>('.session-tab'))
      const more = row.lastElementChild as HTMLButtonElement
      for (const tab of tabs) tab.hidden = false
      more.hidden = true
      row.classList.add('measure')
      const widths = tabs.map(tab => tab.getBoundingClientRect().width)
      row.classList.remove('measure')
      let total = widths.reduce((sum, w) => sum + w + 3, -3)
      if (total <= width) continue
      more.hidden = false
      total += 26
      let left = tabs.length
      for (let i = tabs.length - 1; total > width && left > 1 && i >= 0; i--) {
        if (tabs[i].getAttribute('aria-pressed') === 'true') continue
        left--
        tabs[i].hidden = true
        total -= widths[i] + 3
      }
    }
  }

  private dropTarget(node: HTMLElement, slot: (event: DragEvent) => number, refresh?: () => void) {
    node.ondragover = e => {
      if (this.dragging === undefined) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
      node.classList.add('tab-target')
    }
    node.ondragleave = () => node.classList.remove('tab-target')
    node.ondrop = e => {
      if (this.dragging === undefined) return
      e.preventDefault()
      node.classList.remove('tab-target')
      const entries = moveEntry(this.layout.entries, this.dragging, slot(e))
      this.endDrag()
      if (entries !== this.layout.entries) {
        this.update(entries)
        refresh?.()
      }
    }
  }

  private endDrag() {
    this.dragging = undefined
    this.bar.classList.remove('sorting')
  }

  private sortable(node: HTMLElement, handle: HTMLElement, index: number, vertical: boolean, refresh?: () => void) {
    handle.draggable = true
    handle.ondragstart = e => {
      this.dragging = index
      if (!vertical) this.bar.classList.add('sorting')
      if (e.dataTransfer) {
        e.dataTransfer.setData('application/x-conversation-tab', String(index))
        e.dataTransfer.effectAllowed = 'move'
      }
    }
    handle.ondragend = () => this.endDrag()
    this.dropTarget(node, e => {
      const box = node.getBoundingClientRect()
      const fraction = vertical ? (e.clientY - box.top) / box.height : (e.clientX - box.left) / box.width
      const after = fraction > 0.6 || (fraction >= 0.4 && this.dragging! < index)
      return index + Number(after)
    }, refresh)
  }

  private manage() {
    const menu = element('div', 'options conversation-settings')
    menu.setAttribute('role', 'dialog')
    menu.setAttribute('aria-label', t('对话设置'))
    const show = (index?: number, control = '.tab-grip') => {
      this.refreshPreview = undefined
      const { entries } = this.layout
      const rows = tabRows(entries)
      let rowIndex = 0
      const heading = element('div', 'tab-heading')
      heading.append(element('strong', '', t('对话设置')), button('tool', t('关闭设置'), closePopover, 'close'))
      const add = button('tab-action', t('添加页签'), () => edit())
      add.prepend(icon('add'))
      const line = button('tab-action', t('插入换行'), () => {
        this.update([...entries, { kind: 'break', id: newId() }])
        show(entries.length)
      })
      line.prepend(icon('enter'))
      const controls = element('div', 'tab-buttons')
      controls.append(add, line)
      const list = element('div', 'tab-entries')
      entries.forEach((entry, i) => {
        const row = element('div', 'tab-config')
        row.dataset.entry = entry.id
        const label = entry.kind === 'break' ? t('换行符') : tabName(entry)
        const handle = button('tool tab-grip', t('拖动排序 {0}', label), () => {})
        handle.textContent = '⠿'
        handle.onkeydown = e => {
          if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
          e.preventDefault()
          const next = moveEntry(entries, i, e.key === 'ArrowUp' ? i - 1 : i + 2)
          if (next === entries) return
          this.update(next)
          show(next.indexOf(entry))
        }
        setTip(handle, t('拖动排序，或按 Alt + ↑ / ↓'))
        this.sortable(row, handle, i, true, () => show(this.layout.entries.indexOf(entry)))
        row.append(handle)
        if (entry.kind === 'break') {
          row.classList.add('tab-break')
          const mergesRows = rows[rowIndex].tabs.length && rows[rowIndex + 1].tabs.length
          rowIndex++
          row.append(icon('enter'), element('span', '', t('从这里换行')), button('tool', t(mergesRows ? '合并上下两行' : '移除换行符'), () => {
            this.update(entries.filter(e => e !== entry))
            show(i)
          }, 'close'))
        } else {
          const change = button('tab-summary', t('编辑页签 {0}', label), () => edit(entry))
          change.replaceChildren(element('span', '', label), element('small', '', describeTab(entry)), icon('edit'))
          setTip(change, label + ' · ' + describeTab(entry))
          const eye = button('tool tab-visibility', t(entry.hidden ? '显示页签 {0}' : '隐藏页签 {0}', label), () => {
            this.update(entries.map(e => e === entry ? { ...entry, hidden: !entry.hidden } : e))
            show(i, '.tab-visibility')
          }, entry.hidden ? 'eye-off' : 'eye')
          eye.disabled = entry === this.selection.onlyVisible
          row.classList.toggle('tab-hidden', entry.hidden)
          row.append(change, eye)
        }
        list.append(row)
      })
      menu.replaceChildren(heading, controls, element('div', 'tab-note', t('拖动页签或换行符调整顺序。空行仅在拖动时显示。')), list)
      if (this.native.available()) {
        const native = toggleRow('浮动对话定位', nativeNote, 'open', this.native.enabled(), this.native.toggle)
        native.querySelector('.options-toggle-main')?.append(element('span', 'options-experimental', t('实验性')))
        menu.append(element('div', 'menu-separator'), native, element('div', 'tab-note', t(nativeNote)))
      }
      if (index === undefined) return
      const target = list.children[Math.min(index, entries.length - 1)]
      const focus = index < 0 ? add : target.querySelector<HTMLElement>(control + ':enabled') ??
        target.querySelector<HTMLElement>('.tab-grip')
      focus?.focus()
    }

    const edit = (original?: ConversationTab) => {
      const { entries } = this.layout
      const draft: ConversationTab = original ? { ...original } :
        { id: newId(), kind: 'tab', name: '', hidden: false, sources: [], statuses: [] }
      const form = element('form', 'tab-editor')
      const name = element('input', 'edit-input')
      name.required = true
      name.maxLength = 48
      name.autocomplete = 'off'
      name.value = original ? tabName(original) : ''
      name.placeholder = t('页签名称')
      name.setAttribute('aria-label', name.placeholder)
      name.oninput = () => name.setCustomValidity('')
      const summary = element('div', 'tab-preview')
      summary.setAttribute('aria-live', 'polite')
      const preview = () => {
        const matches = this.countText(draft)
        if (summary.lastElementChild?.textContent === matches && summary.firstElementChild?.textContent === tabPreview(draft)) return
        summary.replaceChildren(element('div', '', tabPreview(draft)), element('div', 'tab-note', matches))
      }
      this.refreshPreview = preview
      function choices<T extends string>(label: string, values: T[], text: (v: T) => string, selected: T[], set: (v: T[]) => void) {
        const group = element('div', 'tab-buttons')
        group.setAttribute('role', 'group')
        group.setAttribute('aria-label', label)
        const sync = () => {
          Array.from(group.children).forEach((node, i) =>
            node.setAttribute('aria-pressed', String(i ? selected.includes(values[i - 1]) : !selected.length)))
        }
        for (const value of [null, ...values]) {
          group.append(button('tab-action', value === null ? t('全部') : text(value), () => {
            selected = value === null ? [] : selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value]
            set(selected)
            sync()
            preview()
          }))
        }
        sync()
        form.append(element('div', 'tab-note', label), group)
      }
      form.append(element('strong', '', t(original ? '编辑页签' : '添加页签')), name)
      choices(t('对话来源（可多选）'), origins, originName, draft.sources, v => { draft.sources = v })
      choices(t('对话状态（可多选）'), statuses, s => t(statusNames[s]), draft.statuses, v => { draft.statuses = v })
      preview()
      const actions = element('div', 'tab-buttons tab-actions')
      if (original && original !== this.selection.onlyVisible) {
        actions.append(button('tab-action remove-tab', t('移除页签'), () => {
          this.update(entries.filter(e => e !== original))
          show(entries.indexOf(original))
        }))
      }
      const save = element('button', 'tab-action save-tab', t('保存'))
      save.type = 'submit'
      actions.append(button('tab-action', t('取消'), () => show(original ? entries.indexOf(original) : -1, '.tab-summary')), save)
      form.append(summary, element('div', 'tab-note', t('预览只按页签条件统计，不计入搜索词。')), actions)
      form.onsubmit = event => {
        event.preventDefault()
        const title = name.value.trim()
        if (!title || entries.some(e => e.kind === 'tab' && e !== original && tabName(e) === title)) {
          name.setCustomValidity(t(title ? '页签名称已存在' : '请填写页签名称'))
          name.reportValidity()
          return
        }
        if (!original || title !== tabName(original)) draft.name = title
        this.update(original ? entries.map(e => e === original ? draft : e) : [...entries, draft],
          draft.hidden ? this.layout.active : draft.id)
        closePopover()
      }
      menu.replaceChildren(form)
      name.focus()
      name.select()
    }
    show()
    popup(this.settings, menu, () => { this.refreshPreview = undefined })
  }
}
