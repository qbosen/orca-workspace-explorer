import { assert, test } from 'orca/testing'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createThemeReader } from './apptheme'
import { GEIST_URL } from './panel/font-data'
import { readFontFace } from './pluginfont'
import { pluginBytes } from './plugin-files'

test('real plugin files are bounded and symlinks cannot escape the locked version', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'explorer-test-'))
  try {
    const plugins = join(dir, 'plugins')
    const owner = join(plugins, 'test.demo')
    const root = join(owner, 'abc')
    for (const path of [plugins, owner, root]) await mkdir(path)
    await writeFile(
      join(plugins, 'plugins.lock.json'),
      JSON.stringify({ plugins: { 'test.demo': { contentHash: 'abc' } } })
    )
    await writeFile(
      join(root, 'orca-plugin.json'),
      JSON.stringify({
        contributes: {
          fonts: [{ family: 'Sample', faces: [{ path: 'linked.woff2' }, { path: 'real.woff2' }] }],
          themes: [
            { id: 'ok', path: 'theme.json' },
            { id: 'bad', path: 'escape/theme.json' }
          ]
        }
      })
    )
    const theme = JSON.stringify({ tokens: { color: '#123456' } })
    await writeFile(join(root, 'theme.json'), theme)
    await writeFile(join(dir, 'theme.json'), theme)
    await symlink(dir, join(root, 'escape'))
    const bytes = Buffer.from(GEIST_URL.split(',')[1], 'base64')
    await writeFile(join(dir, 'outside.woff2'), bytes)
    await writeFile(join(root, 'real.woff2'), bytes)
    await symlink(join(dir, 'outside.woff2'), join(root, 'linked.woff2'))
    const read = createThemeReader(plugins)
    assert.deepEqual(await read('plugin:test.demo/ok'), { color: '#123456' })
    assert.equal(await read('plugin:test.demo/bad'), null)
    assert.equal((await readFontFace('Sample (test.demo)', 0, plugins))?.face, null)
    assert.equal((await readFontFace('Sample (test.demo)', 1, plugins))?.face?.mime, 'font/woff2')
    assert.equal(await pluginBytes(plugins, join(root, 'real.woff2'), 128), null)
    assert.equal(await pluginBytes(plugins, join(root, 'theme.json'), 8), null)
    await rm(join(root, 'orca-plugin.json'))
    await symlink(join(dir, 'theme.json'), join(root, 'orca-plugin.json'))
    assert.equal(await read('plugin:test.demo/ok'), null)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
