type Preview = { id: string; favorite: boolean; timeout?: ReturnType<typeof setTimeout> }
type OpenResult = { opened: boolean; workspaceOpened?: boolean }

// A request can finish before or after workspace.changed. Only that event
// confirms a workspace for commands. Previews affect the highlight alone.
export class WorkspaceSelection {
  private current: string | null = null
  private pending: Preview[] = []
  private opening?: { target: Preview; result: Promise<OpenResult> }

  constructor(private repaint: () => void) {}

  get confirmed() { return this.current }
  get highlighted() { return this.pending.at(-1)?.id ?? this.current }

  openWorkspace(id: string, favorite: boolean, send: () => Promise<OpenResult>) {
    if (this.opening?.target.id === id) {
      // Share the host request, but respect the last click's scroll policy.
      this.opening.target.favorite = favorite
      this.repaint()
      return this.opening.result
    }
    const target = { id, favorite }
    const result = this.request(target, send).finally(() => {
      if (this.opening?.target === target) this.opening = undefined
    })
    this.opening = { target, result }
    return result
  }

  openSession<T extends OpenResult>(id: string | undefined, favorite: boolean, send: () => Promise<T>) {
    this.opening = undefined
    // Two chats in the same workspace are still different destinations.
    if (id) return this.request({ id, favorite }, send)
    this.consume(this.pending.length)
    this.repaint()
    return send()
  }

  changed(id: string | null): 'same' | 'preserve' | 'reveal' {
    // Host events carry only an ID. Consume the earliest matching click,
    // preserving any later visit to the same workspace.
    const match = this.pending.findIndex(target => target.id === id)
    const target = this.pending[match]
    if (target) this.consume(match + 1)
    if (this.opening && !this.pending.includes(this.opening.target)) this.opening = undefined
    if (id === this.current) {
      if (target) this.repaint()
      return 'same'
    }
    this.current = id
    return target?.favorite || this.pending.length ? 'preserve' : 'reveal'
  }

  private consume(count: number) {
    for (const target of this.pending.splice(0, count)) clearTimeout(target.timeout)
  }

  private async request<T extends OpenResult>(target: Preview, send: () => Promise<T>): Promise<T> {
    if (this.pending.length || target.id !== this.current) this.pending.push(target)
    this.repaint()
    let opened = false
    try {
      const result = await send()
      opened = result.opened || result.workspaceOpened === true
      return result
    } finally {
      const index = this.pending.indexOf(target)
      if (index >= 0) {
        if (!opened) {
          this.pending.splice(index, 1)
          if (index === this.pending.length) this.repaint()
        } else {
          target.timeout = setTimeout(() => {
            const position = this.pending.indexOf(target)
            if (position < 0) return
            // An earlier unanswered click must not resurface on expiry.
            this.consume(position + 1)
            if (!this.pending.length) this.repaint()
          }, 2000)
        }
      }
    }
  }
}
