import { assert, test } from 'orca/testing'
import { childEnv, findOrcaCli } from './run'

test('the host launcher wins, including an install path with spaces', () => {
  for (const [platform, cli] of [
    ['darwin', '/Applications/Orca Preview.app/Contents/Resources/bin/orca'],
    ['win32', 'C:\\Program Files\\Orca\\resources\\bin\\orca.exe'],
    ['linux', '/opt/orca/bin/orca-ide']
  ]) {
    const env = { ORCA_CLI_COMMAND: cli, PATH: '/other/bin' }
    assert.equal(findOrcaCli(platform, env, () => true), cli)
    assert.equal(findOrcaCli(platform, env, file => file !== cli), null)
  }
})

test('a bare macOS command can use the bundled app and a development command stays on its own launcher', () => {
  const bundled = '/Applications/Orca.app/Contents/Resources/bin/orca'
  const env = { ORCA_CLI_COMMAND: 'orca', PATH: '/tools' }
  assert.equal(findOrcaCli('darwin', env, file => file === bundled), bundled)
  assert.equal(findOrcaCli('darwin', env, () => true), '/tools/orca')
  assert.equal(findOrcaCli('linux', env, () => true), null)
  const dev = { ...env, ORCA_CLI_COMMAND: 'orca-dev' }
  assert.equal(findOrcaCli('linux', dev, file => file === '/tools/orca-dev'), '/tools/orca-dev')
  assert.equal(findOrcaCli('darwin', dev, file => file === bundled), null)
})

test('Windows uses a native executable and keeps drive letters and the child Path intact', () => {
  const env = { Path: 'C:\\One;D:\\Apps With Spaces\\bin;E:\\Other' }
  const cli = 'D:\\Apps With Spaces\\bin\\orca.exe'
  assert.equal(findOrcaCli('win32', env, file => file === cli), cli)
  assert.equal(findOrcaCli('win32', { ...env, ORCA_CLI_COMMAND: 'orca' }, file => file === cli), cli)
  assert.deepEqual(childEnv('win32', env), env)
  assert.equal(findOrcaCli('win32', { PATH: '.;relative;C:\\Tools' }, file => !file.endsWith('.exe') || !file.startsWith('C:')), null)
  assert.equal(findOrcaCli('win32', { ORCA_CLI_COMMAND: 'C:\\Tools\\orca.cmd' }, () => true), null)
})

test('Windows accepts quoted Path entries but never probes UNC, root-relative or drive-relative launchers', () => {
  const cli = 'D:\\Orca Desktop\\bin\\orca.exe'
  const checked: string[] = []
  const exists = (file: string) => { checked.push(file); return true }
  const env = { Path: '\\\\other\\apps;\\tools;C:relative;"D:\\Orca Desktop\\bin"' }
  assert.equal(findOrcaCli('win32', env, exists), cli)
  for (const command of ['\\\\other\\apps\\orca.exe', '\\tools\\orca.exe', 'C:orca.exe', 'orca.bat']) {
    assert.equal(findOrcaCli('win32', { ...env, ORCA_CLI_COMMAND: command }, exists), null)
  }
  assert.deepEqual(checked, [cli])
})

test('Linux only searches for orca-ide and macOS still prefers the bundled app over PATH', () => {
  const env = { PATH: '/usr/bin:/opt/custom' }
  assert.equal(findOrcaCli('linux', env, f => f === '/usr/bin/orca'), null)
  assert.equal(findOrcaCli('linux', env, f => f === '/opt/custom/orca-ide'), '/opt/custom/orca-ide')
  assert.equal(findOrcaCli('darwin', env, () => true), '/Applications/Orca.app/Contents/Resources/bin/orca')
  assert.equal(findOrcaCli('darwin', env, f => f === '/opt/custom/orca'), '/opt/custom/orca')
  assert.ok(childEnv('darwin', env).PATH?.startsWith('/usr/bin:/opt/custom:'))
})
