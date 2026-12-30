// The agents the right-click menu offers: Orca's installed agents, with a built-in fallback.
import type { InstalledAgent } from '../types'

const DEFAULT_AGENT_IDS = ['claude', 'codex', 'opencode2', 'pi', 'cursor'] as const

// Orca 1.4.326 formatAgentTypeLabel, including status-only aliases. See THIRD_PARTY_NOTICES.md.
const NAMES: Record<string, string> = {
  claude: 'Claude',
  'claude-agent-teams': 'Claude Agent Teams',
  codebuddy: 'CodeBuddy',
  openclaude: 'OpenClaude',
  codex: 'Codex',
  devin: 'Devin',
  ante: 'Ante',
  trae: 'Trae',
  muse: 'Muse',
  dsh: 'DeepSeek Harness',
  reasonix: 'Reasonix',
  zcode: 'ZCode',
  autohand: 'Autohand Code',
  opencode: 'OpenCode',
  opencode2: 'OpenCode 2',
  'mimo-code': 'MiMo Code',
  'minimax-code': 'MiniMax Code',
  pi: 'Pi',
  omp: 'OMP',
  'prime-agent': 'Prime Agent',
  qoder: 'Qoder CLI',
  'qoder-cn': 'Qoder CLI China',
  gemini: 'Gemini',
  antigravity: 'Antigravity',
  aider: 'Aider',
  goose: 'Goose',
  amp: 'Amp',
  kilo: 'Kilocode',
  kiro: 'Kiro',
  crush: 'Charm',
  aug: 'Auggie',
  cline: 'Cline',
  codebuff: 'Codebuff',
  freebuff: 'Freebuff',
  'command-code': 'Command Code',
  continue: 'Continue',
  cursor: 'Cursor',
  droid: 'Droid',
  kimi: 'Kimi',
  'mistral-vibe': 'Mistral Vibe',
  'qwen-code': 'Qwen Code',
  rovo: 'Rovo Dev',
  hermes: 'Hermes',
  openclaw: 'OpenClaw',
  copilot: 'GitHub Copilot',
  grok: 'Grok',
  jcode: 'Jcode',
  qodercli: 'Qoder CLI',
  qoderclicn: 'Qoder CLI China',
  dsb: 'DeepSeek Build'
}

export function knownAgent(id: string): boolean {
  return Object.hasOwn(NAMES, id)
}

export function agentLabel(id: string): string {
  if (!id || id === 'unknown') return 'Agent'
  return knownAgent(id) ? NAMES[id] : id
}

/** Fallback list used before the first `agents.installed` response or when the CLI is unavailable. */
export function defaultAgents(): InstalledAgent[] {
  return DEFAULT_AGENT_IDS.map((id) => ({ id, name: agentLabel(id) }))
}

/** Parses a cached `InstalledAgent[]` list from plugin storage. */
export function parseStoredAgents(value: unknown): InstalledAgent[] | null {
  if (!Array.isArray(value)) return null
  const agents: InstalledAgent[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const raw = item as { id?: unknown; name?: unknown }
    if (typeof raw.id !== 'string' || !/^[a-z0-9-]+$/.test(raw.id)) continue
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : agentLabel(raw.id)
    agents.push({ id: raw.id, name })
  }
  return agents.length > 0 || value.length === 0 ? agents : null
}
