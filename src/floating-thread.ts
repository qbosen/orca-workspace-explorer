import type { OrcaCall } from './orca-connection'
import { FLOATING_WORKSPACE_ID, type Tabs } from './sessions'

type Cli = (args: string[]) => Promise<unknown>
type App = { bundleId: string; pid: number }
type WindowInfo = { id: number; isMinimized: boolean; isOffscreen: boolean }
type Snapshot = {
  app: App
  window: WindowInfo
  treeText: string
  rootElementIndex?: number
  disabledElementIndexes?: number[]
  truncation: { truncated: boolean }
}

const bundle = 'com.stablyai.orca'
const liveLabels = new Set([
  '代理已完成',
  '代理已完成 · 未读',
  '工作中',
  '监控后台任务',
  '受阻',
  '等待输入',
  '已中断',
  '失败',
  '空闲',
  '需注意',
  '已打开',
  'Agent finished',
  'Agent finished · Unread',
  'Working',
  'Monitoring background tasks',
  'Blocked',
  'Waiting for input',
  'Interrupted',
  'Failed',
  'Idle',
  'Needs attention',
  'Open'
])
const notFound = '未找到唯一的原生对话按钮。请在 Orca 左侧展开 Threads，确认对话可见且没有重名。'
const changed = 'Floating 标签已变更，请刷新后重试。'
const unavailable = '无法读取本机 Orca 的辅助功能控件。请检查权限，或直接从 Threads 打开对话。'
const session = 'explorer-threads-' + crypto.randomUUID()

function validWindow(w: WindowInfo) {
  return w && Number.isSafeInteger(w.id) && w.id > 0 && w.isMinimized === false && w.isOffscreen === false
}

// Ignore nested plugin/web content. A long chat can truncate the tail of the
// whole window. Re-read the matched card alone before allowing any action.
function inDesktop(lines: string[], index: number) {
  let depth = lines[index].search(/\S/)
  let html = 0
  for (let i = index - 1; i >= 0 && depth > 0; i--) {
    const start = lines[i].search(/\S/)
    if (start < 0 || start >= depth) continue
    depth = start
    if (/^\d+ HTML\b/.test(lines[i].trim())) html++
  }
  return html === 1
}

// The renderer keeps a separate selection from the runtime inventory. Only the native
// Threads action below selects a chat in the renderer. Never send a second activation.
// A lookup may outlive either the user's consent or the latest navigation.
// Check before each read and the single click, including post-click verification.
export async function openFloatingThread(
  rpc: OrcaCall, cli: Cli, sessionId: string, tabId: string,
  current: () => boolean, allowed: () => Promise<boolean>
) {
  const stopped = Symbol()
  const check = async () => {
    if (!current() || !(await allowed()) || !current()) throw stopped
  }
  try {
    const click = await locateFloatingThread(rpc, cli, sessionId, tabId, check)
    const result = await click()
    await check()
    return result
  } catch (error) {
    if (error === stopped) return { opened: false as const, notice: '' }
    throw error
  }
}

export async function locateFloatingThread(
  rpc: OrcaCall, cli: Cli, sessionId: string, tabId: string,
  check: () => Promise<void> = async () => {} // The standalone read-only audit never invokes the click.
) {
  async function readTab() {
    await check()
    const { snapshots } = (await rpc('session.tabs.listAll', {})) as { snapshots: Tabs[] }
    const frame = snapshots.find((s) => s.worktree === FLOATING_WORKSPACE_ID)
    const tab = frame?.tabs.find((t) => t.type === 'agent-session' && t.id === tabId && t.sessionId === sessionId)
    if (!frame || !tab) throw new Error(changed)
    const title = tab.title?.trim()
    const agent = tab.agent?.trim().toLowerCase()
    if (
      !title ||
      !agent ||
      /[\r\n\t\u2028\u2029]/.test(title) ||
      !/^[a-z0-9-]+$/.test(agent) ||
      frame.tabs.filter((t) => t.title?.trim() === title).length !== 1
    )
      throw new Error(notFound)
    return { title, agent, selected: frame.activeTabId === tabId && tab.isActive === true }
  }
  const { title, agent } = await readTab()
  const appArgs = ['--app', bundle, '--environment', 'local']
  // Never put titles, chat IDs or window text on the command line or into error messages.
  await check()
  const list = (await cli(['computer', 'list-windows', ...appArgs]).catch(() => {
    throw new Error(unavailable)
  })) as { app: App; windows: WindowInfo[] }
  if (
    list.app?.bundleId !== bundle ||
    !Number.isSafeInteger(list.app.pid) ||
    list.windows?.length !== 1 ||
    !validWindow(list.windows[0])
  ) {
    throw new Error('仅支持一个可见的 Orca 窗口，请从原生 Threads 选择对话。')
  }
  const id = list.windows[0].id
  const scope = [...appArgs, '--session', session, '--window-id', String(id), '--no-screenshot']
  async function observe(...args: string[]) {
    await check()
    const { snapshot: s } = (await cli(['computer', 'get-app-state', ...scope, ...args]).catch(() => {
      throw new Error(unavailable)
    })) as { snapshot: Snapshot }
    if (
      s?.app?.bundleId !== bundle ||
      s.app.pid !== list.app.pid ||
      !validWindow(s.window) ||
      s.window.id !== id ||
      typeof s.treeText !== 'string'
    )
      throw new Error(unavailable)
    return s
  }

  // The title can be arbitrary text. Match complete native button labels, with no
  // interpolation into selectors or regular expressions. A saved/closed thread is not a live tab.
  const tree = await observe('--query', 'Floating workspace')
  const lines = tree.treeText.split('\n')
  const matches = lines.flatMap((line, i) => {
    const item = /^\s*(\d+) button (.+)$/.exec(line)
    if (!item || !item[2].startsWith(title + ', ') || !inDesktop(lines, i)) return []
    const rest = item[2].slice(title.length + 2).split(', ')
    if (
      rest.length !== 3 ||
      rest[0].toLowerCase() !== agent ||
      rest[1] !== 'Floating workspace' ||
      !liveLabels.has(rest[2])
    )
      return []
    const card = /^\s*(\d+) container$/.exec(lines[i - 1] ?? '')
    return card ? [{ parent: card[1], button: item[1], label: line.trim() }] : []
  })
  if (matches.length !== 1) throw new Error(notFound)
  const { parent, button, label } = matches[0]
  const verify = async () => {
    const tab = await readTab()
    if (tab.title !== title || tab.agent !== agent) throw new Error(changed)
    const card = await observe('--element-index', parent)
    const controls = card.treeText
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => /^\d+ button /.test(line))
    const marker = controls[1]?.replace(/^\d+ button /, '')
    // Check the companion button to exclude look-alike labels. Never press it.
    if (
      card.truncation?.truncated !== false ||
      card.rootElementIndex !== Number(parent) ||
      controls.length !== 2 ||
      controls[0] !== label ||
      !['移至“已完成”', '重新打开对话', 'Move to Done', 'Reopen thread'].some(
        (prefix) => marker === prefix + ': ' + title
      ) ||
      card.disabledElementIndexes?.includes(Number(button))
    )
      throw new Error(notFound)
  }
  await verify()
  return async () => {
    await check()
    const result = (await cli(['computer', 'click', ...scope, '--element-index', button]).catch(() => {
      throw new Error('未确认原生对话点击，请检查 Threads。未重试。')
    })) as { action?: { delivery?: string; verification?: { reason?: string } } }
    const notice = { opened: false as const, notice: '已点选原生 Threads，尚无法确认浮动面板和目标标签。未重试。' }
    if (result.action?.delivery !== 'background' || result.action.verification?.reason === 'suspected_noop')
      return notice
    for (const delay of [0, 250]) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
      const tab = await readTab()
      if (tab.title !== title || tab.agent !== agent) return notice
      if (!tab.selected) continue
      const panel = await observe('--query', '浮动工作区')
      const shown = (s: Snapshot) =>
        /^\s*\d+ button (?:最小化浮动工作区|Minimize floating workspace)\s*$/im.test(s.treeText)
      if (shown(panel) || shown(await observe('--query', 'Floating workspace'))) return { opened: true as const }
    }
    return notice
  }
}
