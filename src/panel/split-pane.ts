import { savePreference } from './save-preference'
import { splitRatio } from './conversations'
import { SPLIT_KEY } from './local-config'
import { setTip } from './tooltip'
import { t } from './i18n'

/** Keep the divider outside both scroll containers and stable across background refreshes. */
export class SplitPane {
  readonly element = document.createElement('div')
  readonly chats = document.createElement('section')
  private bar = document.createElement('div')
  private ratio = 0.6
  private mode: 'both' | 'main' | 'chats' = 'both'
  private touched = false

  constructor(main: HTMLElement, private onChange: () => void, private error: (reason: unknown) => void) {
    const { element, bar, chats } = this
    element.className = 'explorer-split'
    main.setAttribute('role', 'region')
    chats.className = 'chats-pane'
    bar.className = 'split-handle'
    bar.tabIndex = 0
    bar.setAttribute('role', 'separator')
    bar.setAttribute('aria-orientation', 'horizontal')
    bar.setAttribute('aria-valuemin', '10')
    bar.setAttribute('aria-valuemax', '90')
    element.append(main, bar, chats)
    this.localize()
    this.apply()
    let offset = 0
    bar.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return
      bar.setPointerCapture(e.pointerId)
      offset = e.clientY - bar.getBoundingClientRect().top
    }
    bar.onpointermove = (e) => {
      if (!bar.hasPointerCapture(e.pointerId)) return
      const rect = element.getBoundingClientRect()
      this.update((e.clientY - rect.top - offset) / Math.max(1, rect.height - bar.offsetHeight))
    }
    bar.onlostpointercapture = () => this.save()
    bar.ondblclick = () => {
      this.update(0.6)
      this.save()
    }
    bar.onkeydown = (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') return
      e.preventDefault()
      this.update(e.key === 'Enter' ? 0.6 : this.ratio + (e.key === 'ArrowUp' ? -0.05 : 0.05))
      this.save()
    }
  }

  localize() {
    this.element.firstElementChild?.setAttribute('aria-label', t('主面板'))
    this.chats.setAttribute('aria-label', t('对话面板'))
    this.bar.setAttribute('aria-label', t('调整面板高度'))
    setTip(this.bar, t('拖动调整高度 · 双击恢复 60 / 40'))
  }

  get folded() {
    return this.mode === 'main'
  }
  get maximized() {
    return this.mode === 'chats'
  }
  show(mode: 'both' | 'main' | 'chats') {
    this.mode = mode
    this.apply()
    this.onChange()
  }
  restore(value: unknown) {
    if (!this.touched && typeof value === 'number') this.update(splitRatio(value))
  }
  private apply() {
    this.element.dataset.mode = this.mode
    this.element.style.setProperty('--upper', String(this.ratio))
    this.element.style.setProperty('--lower', String(1 - this.ratio))
    this.bar.setAttribute('aria-valuenow', String(Math.round(this.ratio * 100)))
  }
  private update(n: number) {
    this.ratio = splitRatio(n)
    this.touched = true
    this.apply()
  }
  private save() {
    savePreference(SPLIT_KEY, this.ratio).catch(this.error)
  }
}
