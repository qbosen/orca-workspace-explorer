import { assert, test } from 'orca/testing'
import { agentLabel, defaultAgents, parseStoredAgents } from './agents'
import { brandId } from './icons'

test('agent display labels match Orca and unknown ids never select an inherited property', () => {
  assert.deepEqual(['pi', 'codex', 'copilot', 'qodercli', 'dsb', 'unknown', 'constructor', 'custom'].map(agentLabel),
    ['Pi', 'Codex', 'GitHub Copilot', 'Qoder CLI', 'DeepSeek Build', 'Agent', 'constructor', 'custom'])
})

test('brand lookup matches known Orca aliases without accepting names or arbitrary image addresses', () => {
  for (const { id } of defaultAgents()) assert.ok(brandId(id))
  assert.equal(brandId('Claude-Agent-Teams'), 'claude')
  assert.equal(brandId('OpenCode2'), 'opencode')
  assert.equal(brandId('qoder-cn'), 'qoder')
  assert.equal(brandId('DSB'), 'dsh')
  for (const unknown of ['constructor', '__proto__', 'custom-agent', 'https://example.org/icon']) {
    assert.equal(brandId(unknown), null)
  }
})

test('parseStoredAgents keeps valid entries, fills missing names, and rejects corrupt cache', () => {
  assert.equal(parseStoredAgents(null), null)
  assert.equal(parseStoredAgents('gemini'), null)
  assert.deepEqual(parseStoredAgents([]), [])
  assert.equal(parseStoredAgents([{ id: 'bad id' }]), null)
  assert.deepEqual(
    parseStoredAgents([
      { id: 'gemini', name: '  Gemini Custom  ' },
      { id: 'opencode2', name: '' },
      { id: 'bad id!', name: 'Skip' },
      null
    ]),
    [
      { id: 'gemini', name: 'Gemini Custom' },
      { id: 'opencode2', name: 'OpenCode 2' }
    ]
  )
})

test('defaultAgents returns the built-in fallback list', () => {
  assert.deepEqual(
    defaultAgents().map((agent) => agent.id),
    ['claude', 'codex', 'opencode2', 'pi', 'cursor']
  )
})
