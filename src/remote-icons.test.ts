import { assert, test } from 'orca/testing'
import { parseLooks } from './appearance'
import { downloadIcon, iconUrl } from './remote-icons'

const avatar = 'https://github.com/sample.png?size=64'
test('external project icons require consent and a supported HTTPS route', () => {
  const payload = JSON.stringify({
    result: { projects: [{ id: 'example', displayName: 'Demo', repoIcon: { type: 'image', src: avatar } }] }
  })
  assert.equal(parseLooks(payload).get('example')?.icon?.type, 'letters')
  assert.equal(parseLooks(payload, true).get('example')?.icon?.type, 'image')
  assert.ok(iconUrl('https://www.google.com/s2/favicons?domain=example.org&sz=64'))
  for (const url of [
    'http://github.com/example.png?size=64',
    'https://example.org/icon',
    'https://github.com:8080/sample.png?size=64',
    'https://user@github.com/sample.png?size=64',
    avatar + '&extra=1'
  ]) {
    assert.equal(iconUrl(url), null)
  }
})

test('each redirect is validated and credentials are omitted', async () => {
  const seen: string[] = []
  const read: typeof fetch = async (url, opts) => {
    seen.push(String(url))
    assert.equal(opts?.redirect, 'manual')
    assert.equal(opts?.credentials, 'omit')
    return new Response(null, {
      status: 302,
      headers: {
        location: seen.length === 1 ? 'https://avatars.githubusercontent.com/u/123?v=4' : 'https://example.org/next'
      }
    })
  }
  assert.equal(await downloadIcon(avatar, read), null)
  assert.equal(seen.length, 2)
})

test('opt-out stops downloads before the first request and again at redirects', async () => {
  let allowed = false
  let calls = 0
  const read: typeof fetch = async () => {
    calls++
    allowed = false
    return new Response(null, { status: 302, headers: { location: avatar } })
  }
  const check = async () => allowed
  assert.equal(await downloadIcon(avatar, read, check), null)
  assert.equal(calls, 0)
  allowed = true
  assert.equal(await downloadIcon(avatar, read, check), null)
  assert.equal(calls, 1)
})

test('icon stream is cancelled at the byte cap and unsupported content is discarded', async () => {
  let stopped = false
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(new Uint8Array(70000))
    },
    cancel() {
      stopped = true
    }
  })
  const headers = { 'content-type': 'image/png' }
  const result = await downloadIcon(avatar, async () => new Response(body, { headers }))
  assert.equal(result, null)
  assert.ok(stopped)
  assert.equal(
    await downloadIcon(avatar, async () => new Response('x', { headers: { 'content-type': 'image/svg+xml' } })),
    null
  )
  assert.equal(
    await downloadIcon(avatar, async () => new Response('demo', { headers })),
    'data:image/png;base64,ZGVtbw=='
  )
})
