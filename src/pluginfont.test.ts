import { assert, test } from 'orca/testing'
import { join, resolve } from 'node:path'
import { fontContainer, fontPluginsDir, readFontFace } from './pluginfont'
import { GEIST_URL } from './panel/font-data'

test('font lookup stays in the supplied profile and skips unknown directories outside macOS', () => {
  const profile = resolve('profile with spaces')
  assert.equal(fontPluginsDir(profile), join(profile, 'plugins'))
  assert.equal(fontPluginsDir('', 'win32'), '')
  assert.equal(fontPluginsDir('D:\\Profile Files\\Orca', 'win32'), 'D:\\Profile Files\\Orca\\plugins')
  assert.equal(fontPluginsDir('\\\\remote\\profile', 'win32'), '')
  assert.equal(fontPluginsDir('\\relative', 'win32'), '')
  assert.equal(fontPluginsDir('relative', 'linux'), '')
})

const root = resolve('/plugins/a.b/abc123')
const files: Record<string, unknown> = {
  [join('/plugins', 'plugins.lock.json')]: { plugins: { 'a.b': { contentHash: 'abc123' } } },
  [join(root, 'orca-plugin.json')]: {
    contributes: {
      fonts: [
        {
          family: 'Plex',
          faces: [
            { path: 'fonts/r.woff2', weight: '400', style: 'normal' },
            { path: 'fonts/i.woff2', weight: '400', style: 'italic' },
            { path: 'fonts/b.woff2', weight: '700', style: 'normal' },
            { path: '../../escape.woff2', weight: '400', style: 'normal' }
          ]
        }
      ]
    }
  }
}
const readJson = async (path: string): Promise<unknown> => files[path] ?? Promise.reject(new Error(`missing ${path}`))
const base64 = GEIST_URL.split(',')[1]
const readBytes = async () => Buffer.from(base64, 'base64')

test('upright faces only, with their count and data', async () => {
  const first = await readFontFace('Plex (a.b)', 0, '/plugins', readJson, readBytes)
  assert.deepEqual(first, { total: 3, face: { weight: '400', mime: 'font/woff2', data: base64 } })
  const second = await readFontFace('Plex (a.b)', 1, '/plugins', readJson, readBytes)
  assert.equal(second?.face?.weight, '700')
})

test('a path leaving the plugin folder gives no face but keeps the count', async () => {
  assert.deepEqual(await readFontFace('Plex (a.b)', 2, '/plugins', readJson, readBytes), { total: 3, face: null })
})

test('a file over the size cap gives no face but keeps the count', async () => {
  const big = async () => new Uint8Array(1_000_000)
  assert.deepEqual(await readFontFace('Plex (a.b)', 0, '/plugins', readJson, big), { total: 3, face: null })
})

test('invalid signatures, lengths and mismatched formats do not pass as font data', async () => {
  const bytes = await readBytes()
  assert.equal(fontContainer(bytes, 'font/woff'), false)
  assert.equal(fontContainer(bytes.slice(0, 80), 'font/woff2'), false)
  const bogus = async () => new Uint8Array(256)
  assert.equal((await readFontFace('Plex (a.b)', 0, '/plugins', readJson, bogus))?.face, null)
})

test('an unknown font, plugin or index give null', async () => {
  assert.equal(await readFontFace('Plex (a.b)', 9, '/plugins', readJson, readBytes), null)
  assert.equal(await readFontFace('Other (a.b)', 0, '/plugins', readJson, readBytes), null)
  assert.equal(await readFontFace('Plex (x.y)', 0, '/plugins', readJson, readBytes), null)
  assert.equal(await readFontFace('Geist', 0, '/plugins', readJson, readBytes), null)
})
