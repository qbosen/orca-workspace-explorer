import { assert, test } from 'orca/testing'
import { launchAgent, launchArgs } from './launch'
import { LAUNCH_FAILURE } from './types'

test('launch args: model and effort go together, an empty prompt is left out', () => {
  const base = { workspaceId: 'identity:wt2:local:abc', agent: 'codex', surface: 'chat' as const }
  assert.deepEqual(launchArgs({ ...base, model: 'gpt-6-luna', effort: 'high', prompt: 'Fix it' }), [
    'agent',
    'launch',
    '--agent',
    'codex',
    '--worktree',
    'identity:wt2:local:abc',
    '--focus',
    '--json',
    '--surface',
    'chat',
    '--model=gpt-6-luna',
    '--effort=high',
    '--prompt=Fix it'
  ])
  const plain = launchArgs({ ...base, effort: 'high', prompt: '  ' })
  assert.equal(
    plain.some((a) => /^--(effort|prompt)/.test(a)),
    false
  )
})

test('flag-like user input stays in a single CLI value', () => {
  const args = launchArgs({ agent: 'pi', workspaceId: 'folder:a', prompt: '--example=x\nmore', model: '--test' })
  assert.deepEqual(args.slice(-2), ['--model=--test', '--prompt=--example=x\nmore'])
})

test('launch args: no surface flag leaves the choice to Orca', () => {
  const args = launchArgs({ workspaceId: 'identity:wt2:local:abc', agent: 'pi' })
  assert.equal(args.includes('--surface'), false)
})

const sample = { workspaceId: 'folder:demo', agent: 'pi', prompt: 'SYNTHETIC-PRIVATE-PROMPT' }
test('launch exposes only the fixed message on refusal, timeout, stderr, malformed responses and spawn errors', async () => {
  const secret = sample.prompt
  const privateError = (err: unknown) =>
    err instanceof Error && err.message === LAUNCH_FAILURE && !String(err.stack).includes(secret)
  const responses: [Error | null, string, string][] = [
    [null, JSON.stringify({ ok: false, error: { message: secret } }), secret],
    [Object.assign(new Error('timeout ' + secret), { code: 'ETIMEDOUT', killed: true }), '', ''],
    [new Error('exec ' + secret), '{"ok":true}', secret],
    [null, secret, secret],
    [null, '{}', '']
  ]
  for (const response of responses) {
    await assert.rejects(
      launchAgent(
        sample,
        (_file, _args, _opts, callback) => callback(...response),
        () => 'demo'
      ),
      privateError
    )
  }
  await assert.rejects(
    launchAgent(
      sample,
      () => {
        throw new Error(secret)
      },
      () => 'demo'
    ),
    privateError
  )
  await assert.rejects(
    launchAgent(
      sample,
      () => {},
      () => null
    ),
    privateError
  )
})

test('a Windows folder workspace and literal prompt use separate arguments without a visible console', async () => {
  const workspaceId = 'repo::D:\\Projects\\Demo & Tools::workspace:second'
  const prompt = '--example="& %text%"\nnext line'
  const exe = 'C:\\Program Files\\Orca\\resources\\bin\\orca.exe'
  await launchAgent(
    { agent: 'pi', workspaceId, prompt, model: 'provider/model', surface: 'terminal' },
    (file, args, opts, done) => {
      assert.equal(file, exe)
      assert.equal(opts.windowsHide, true)
      assert.deepEqual(args, [
        'agent', 'launch', '--agent', 'pi', '--worktree', 'id:' + workspaceId, '--focus', '--json',
        '--surface', 'terminal', '--model=provider/model', '--prompt=' + prompt
      ])
      done(null, '{"ok":true}', '')
    },
    () => exe
  )
})

test('only a confirmed launch succeeds, without returning CLI data', async () => {
  let calls = 0
  const result = await launchAgent(
    sample,
    (_file, _args, opts, callback) => {
      calls++
      assert.equal(opts.timeout, 60_000)
      callback(null, JSON.stringify({ ok: true, result: sample }), '')
    },
    () => 'demo'
  )
  assert.equal(calls, 1)
  assert.equal(result, undefined)
})
