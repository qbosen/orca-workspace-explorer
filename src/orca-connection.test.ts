import { assert, test } from 'orca/testing'
import { localEndpoint } from './orca-connection'

const endpoint = '\\\\.\\pipe\\orca-4832-a_B9'
const pipe = { kind: 'named-pipe', endpoint }
const socket = { kind: 'unix', endpoint: '/local/orca.sock' }
const metadata = { pid: 4832, runtimeId: 'a_B9-rest', transports: [socket, pipe] }

test('platform selects a local Orca transport without confusing a named pipe with a Unix socket', () => {
  assert.equal(localEndpoint(metadata, 'win32'), endpoint)
  for (const platform of ['darwin', 'linux']) {
    assert.equal(localEndpoint(metadata, platform), socket.endpoint)
    assert.equal(localEndpoint({ transports: [pipe] }, platform), null)
  }
  assert.equal(localEndpoint({ transports: [socket] }, 'win32'), null)
})

test('Windows rejects remote, device, malformed and unrelated pipes before connecting', () => {
  for (const address of [
    '\\\\server\\pipe\\orca-4832-a_B9', '\\\\localhost\\pipe\\orca-4832-a_B9',
    '\\\\?\\pipe\\orca-4832-a_B9', '\\\\.\\pipe\\other', '//./pipe/orca-4832-a_B9',
    endpoint + '\\next', endpoint + '\0', endpoint + '\n', endpoint + '-extra', 'tcp://host', ''
  ]) {
    assert.equal(localEndpoint({ ...metadata, transports: [{ ...pipe, endpoint: address }] }, 'win32'), null)
  }
})

test('Windows requires a unique pipe matching both the published PID and runtime suffix', () => {
  for (const pid of [undefined, 0, -5, 4833, 4832.1, 4294967296]) {
    assert.equal(localEndpoint({ ...metadata, pid }, 'win32'), null)
  }
  for (const runtimeId of [undefined, '', '!@#', 'OTHER']) {
    assert.equal(localEndpoint({ ...metadata, runtimeId }, 'win32'), null)
  }
  assert.equal(localEndpoint({ ...metadata, transports: [pipe, pipe] }, 'win32'), null)
  assert.equal(localEndpoint({}, 'win32'), null)
})
