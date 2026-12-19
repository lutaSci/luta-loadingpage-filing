// Independent opt-in check. Never add to *.build.mjs: failures here concern
// the directory only and must not stop an approved reading from going live.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { editions, readingPages } from '../src/site/edition.js'

const base = 'https://lutaai.com/'
const read = file => readFileSync('dist/' + file, 'utf8')
const off = process.env.LUTA_LLMS_ENABLED === 'false'
const files = new Map(Object.keys(readingPages).map(path => [path, 'documents' + path + '.html']))
for (const locale of ['zh-tw', 'zh-cn']) files.set('/global/' + locale, 'global/' + locale + '.html')

test('discovery follows the directory on the homepage variants and all reading and product pages', () => {
  for (const file of ['index.html', 'root-zh-tw.html', 'root-zh-cn.html', ...files.values()]) {
    const head = read(file).split('</head>')[0]
    assert.equal(head.split('href="/llms.txt"').length, off ? 1 : 2, file)
    if (!off) assert.ok(head.includes('<link rel="describedby" href="/llms.txt" />'), file)
  }
  for (const file of ['app-shell.html', '404.html']) assert.ok(!read(file).includes('/llms.txt'))
  assert.equal(existsSync('dist/llms.txt'), !off)
})

test('live edition coverage, language and unique on-page targets', { skip: off }, t => {
  const text = read('llms.txt')
  assert.ok(text.startsWith('# 汝塔 LUTA') && text.includes('\nBase URL: ' + base + '\n'))
  assert.ok(!text.includes('\uFFFD'))
  const destinations = new Set()
  const pages = new Set()
  for (const line of text.split('\n').filter(line => line.startsWith('- '))) {
    const [, title, ref, note] = line.match(/^- \[([^\]]+)\]\(([^)]+)\): (.+)$/) || []
    assert.ok(title && ref && note)
    const url = new URL(ref, base)
    const path = url.pathname
    assert.ok(url.origin + '/' === base && !url.search && files.has(path), ref)
    assert.ok(!destinations.has(url.href), ref)
    destinations.add(url.href)
    assert.ok(title.includes(path.includes('/zh-tw') ? '繁體' : '简体'), ref)
    if (url.hash) {
      assert.equal(read(files.get(path)).split(' id="' + url.hash.slice(1) + '"').length, 2, ref)
    } else {
      pages.add(path)
      const book = editions.find(b => b.path === path)
      if (book) assert.ok(note.startsWith('CBETA ' + book.teiId + ' · '), ref)
    }
  }
  assert.deepEqual(pages, new Set(files.keys()))
  t.diagnostic(destinations.size + ' links, sha256 ' + createHash('sha256').update(text).digest('hex'))
})
