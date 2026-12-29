#!/usr/bin/env node
// Compose the store artwork with the same bundled typeface as the plugin.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright')
const raw = process.argv[2]
if (!raw) throw Error('Run scripts/screenshots.sh to generate the isolated fixture images')
const data = (path, mime) => 'data:' + mime + ';base64,' + readFileSync(path).toString('base64')
const mark = data('images/icon.svg', 'image/svg+xml')
const font = readFileSync('src/panel/font-data.ts', 'utf8').match(/data:font[^']+/)[0]
const scenes = [
  ['Workspace<br><em>Explorer</em>', 'A split sidebar for Orca', ''],
  [
    'Your chats,<br>your tabs',
    'Filter by source and status. Drag tabs across rows to keep your most used views in reach.',
    'Conversations'
  ],
  [
    'Inside a<br>worktree',
    'Expand a workspace to see each split, running agent and pending request.',
    'Workspace activity'
  ],
  ['Favorites in<br>folders', 'Drag projects, bots and chats into a folder tree of your own.', 'Favorites']
]
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 256, height: 256 } })
  await page.route('**/*', (r) => r.abort())
  await page.setContent('<body style="margin:0"><img width="256" src="' + mark + '"></body>')
  await page.screenshot({ path: 'images/icon.png', omitBackground: true })
  await page.setViewportSize({ width: 1600, height: 1000 })
  for (const mode of ['light', 'dark']) {
    for (const [n, [headline, subtitle, section]] of scenes.entries()) {
      if (!n && mode === 'dark') continue
      const capture = n === 0 ? 'dark-1' : mode + '-' + n
      const image = data(join(raw, capture + '.png'), 'image/png')
      const dark = mode === 'dark'
      await page.setContent(`<!doctype html><meta charset=utf-8><style>
        @font-face{font-family:Geist;src:url(${font})}
        *{box-sizing:border-box}
        body{margin:0;overflow:hidden;background:${dark ? '#0a2828' : '#f3f3e8'};color:${
        dark ? '#f7f4ea' : '#0b3836'
      };font-family:Geist}
        .grid{position:absolute;inset:0;background:radial-gradient(currentColor 1.6px,transparent 1.7px) 0 0 / 26px 26px;opacity:.19;mask-image:linear-gradient(90deg,transparent 36%,black 88%)}
        .folder{position:absolute;top:161px;left:828px;transform:rotate(-8deg);width:824px;height:669px;background:${
          dark ? '#196158' : '#b8ead9'
        };border-radius:64px}
        .folder:before{position:absolute;content:'';top:-66px;left:0;width:340px;height:180px;background:inherit;border-radius:60px 60px 0 0;transform:skewX(22deg);transform-origin:bottom}
        .folder:after{position:absolute;content:'';left:24px;top:40px;width:810px;height:686px;background:${
          dark ? '#25816c' : '#64d3ae'
        };border-radius:50px;transform:rotate(13deg)}
        header{position:absolute;left:106px;top:92px;display:flex;align-items:center;gap:24px;font-size:32px;letter-spacing:-1px;font-weight:550}
        header img{width:90px}
        main{position:absolute;left:106px;top:335px}
        h1{font-size:${n ? 113 : 121}px;font-weight:650;line-height:1;letter-spacing:-.055em;margin:0}
        em{font-style:normal;color:${dark ? '#76eac3' : '#087258'}}
        p{font-size:39px;font-weight:420;line-height:1.34;letter-spacing:-1.3px;margin:44px 0 0;max-width:655px}
        footer{position:absolute;bottom:90px;left:106px;display:flex;align-items:center;gap:18px;font-size:24px;font-weight:520;letter-spacing:.04em}
        footer:before{content:'';display:block;width:49px;height:4px;background:currentColor}
        .screen{position:absolute;top:51px;left:951px;border-radius:22px;width:462px;box-shadow:0 28px 72px #0b38363b,0 4px 16px #0b383632}
      </style><div class=grid></div><div class=folder></div>
      <header><img src="${mark}">${n ? 'Workspace Explorer' : 'Orca plugin'}</header>
      <main><h1>${headline}</h1><p>${subtitle}</p></main>
      <footer>${section || 'MIT license'}</footer><img class=screen src="${image}">`)
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all([...document.images].map((i) => i.decode()))
      })
      await page.screenshot({
        path: n ? 'images/screenshot-' + mode + '-' + n + '.jpg' : 'images/cover.jpg',
        quality: 94
      })
    }
  }
} finally {
  await browser.close()
}
