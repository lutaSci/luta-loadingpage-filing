import assert from 'node:assert/strict'
import { linkSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MARKETING_ORIGIN as origin } from '../src/lib/marketingSeo.js'
import { editions } from '../src/site/edition.js'
import { descriptions, intro, shortcuts } from './llms-copy.mjs'

const locales = ['zh-tw', 'zh-cn']
const scripts = { 'zh-tw': '繁體', 'zh-cn': '简体' }
const discovery = '<link rel="describedby" href="/llms.txt" />'
const legacy = new Set(['heart-sutra', 'diamond-sutra', 'lotus-universal-gate'])

function field(value) {
  assert.ok(typeof value === 'string' && value.trim() && !/[\r\n<>[\]\\]/.test(value), 'Invalid catalogue text')
  return value.trim()
}

function genericLabel(book) {
  const [main, part] = book.title.split('｜')
  const label = book.contentKind === 'chapter' && part
    ? '《' + main + '》〈' + part + '〉' : '《' + book.title + '》'
  return [book.scopeLabel ? label + '（' + book.scopeLabel + '）' : label, book.translatorName]
}

function entry(book, label, note, fragment = '') {
  const ref = book.path.slice(1) + fragment
  return '- [' + field(label) + ' · ' + scripts[book.locale] + '](' + ref + '): ' + field(note)
}

function section(html, id) {
  assert.equal(html.split(' id="' + id + '"').length, 2, 'Missing or duplicate fragment ' + id)
  const tag = html.match(new RegExp('<(div|section) id="' + id + '"[^>]*>'))
  assert.ok(tag, 'Unexpected fragment container ' + id)
  return html.slice(tag.index + tag[0].length).split('</' + tag[1] + '>')[0]
}

function sourceIds(book) {
  const ids = book.sourceParts?.map(part => part.teiId) ?? [book.teiId]
  assert.ok(ids.length && ids.includes(book.teiId), 'Missing primary source')
  for (const id of ids) assert.match(field(id), /^T\d+n\d+[a-zA-Z]?$/)
  return ids
}

function collect(books) {
  const pairs = new Map()
  for (const book of books) {
    const slug = book.path.split('/').at(-1)
    assert.match(slug, /^[a-z0-9-]+$/)
    assert.ok(locales.includes(book.locale))
    assert.equal(book.path, '/global/' + book.locale + '/sutras/' + slug)
    assert.ok(book.reviewStatus === 'approved' || (legacy.has(slug) && book.reviewStatus === undefined), 'Unapproved edition')
    if (book.contentKind === 'guide') {
      for (const key of ['version', 'title', 'introduction']) field(book[key])
      assert.equal(book.pageId, slug)
    } else {
      sourceIds(book)
      for (const key of ['version', 'title', 'translatorName']) field(book[key])
      if (slug !== 'heart-sutra') field(book.scopeLabel)
    }
    if (!pairs.has(slug)) pairs.set(slug, {})
    const pair = pairs.get(slug)
    assert.ok(!pair[book.locale], 'Duplicate edition')
    pair[book.locale] = book
  }
  assert.ok(pairs.size)
  for (const pair of pairs.values()) {
    const tw = pair['zh-tw'], cn = pair['zh-cn']
    assert.ok(tw && cn && tw.contentKind === cn.contentKind && tw.teiId === cn.teiId && tw.version === cn.version, 'Unpaired edition')
    if (tw.contentKind !== 'guide') assert.deepEqual(sourceIds(tw), sourceIds(cn), 'Unpaired sources')
  }
  return pairs
}

// Stage on the same filesystem. Unchanged media are never opened for writing.
// Every modified page gets a new inode, even when generation fails midway.
function stageFiles(source, stage, pages, prefix = '') {
  mkdirSync(join(stage, prefix))
  for (const item of readdirSync(join(source, prefix), { withFileTypes: true })) {
    const file = prefix + item.name
    if (item.isDirectory()) {
      stageFiles(source, stage, pages, file + '/')
    } else {
      assert.ok(item.isFile(), 'Unexpected file type in build')
      if (!pages.has(file)) linkSync(join(source, file), join(stage, file))
    }
  }
}

// Called only after the original reading and rendered-site checks have passed.
function generate(source, stage, books) {
  const pairs = collect(books)
  // The introduction is hand-edited. Only the library and product entries belong here.
  const homes = locales.map(locale => 'global/' + locale)
  assert.deepEqual(intro.match(/^Base URL: .*$/gm), ['Base URL: ' + origin + '/'])
  assert.deepEqual([...intro.matchAll(/\]\(([^)]*)\)/g)].map(m => m[1]),
    [...homes.map(home => home + '/sutras'), ...homes], 'Unexpected introduction link')
  const read = file => readFileSync(join(source, file), 'utf8')
  const mapped = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(match => match[1]).filter(url => url.includes('/sutras/'))
  assert.deepEqual(mapped.sort(), books.map(book => origin + book.path).sort(), 'Sitemap mismatch')
  const ard = JSON.parse(read('.well-known/ard.json')).entries.map(({ data }) => [data.url, data.identifier])
  assert.deepEqual(ard.sort(), books.filter(b => b.locale === 'zh-tw')
    .map(b => [origin + b.path, b.contentKind === 'guide' ? b.pageId : b.sourceParts ? sourceIds(b).map(id => 'CBETA ' + id) : 'CBETA ' + b.teiId]).sort(), 'ARD mismatch')

  const pages = new Map()
  function page(file, path, locale) {
    const html = read(file)
    const head = html.split('</head>')[0]
    assert.ok(head.includes('<link rel="canonical" href="' + origin + path + '"'), 'Canonical mismatch')
    assert.ok(head.includes('<html lang="' + (locale === 'zh-tw' ? 'zh-TW' : 'zh-CN') + '"'), 'Language mismatch')
    assert.ok(!head.includes('/llms.txt') && html.includes('</head>'), 'Invalid discovery target')
    pages.set(file, html.replace('</head>', discovery + '\n</head>'))
    return html
  }

  page('index.html', '/', 'zh-tw')
  const quick = [], full = []
  const order = new Set([...Object.keys(descriptions), ...pairs.keys()])
  for (const locale of locales) {
    const tw = locale === 'zh-tw'
    const home = 'global/' + locale
    page('root-' + locale + '.html', '/', locale)
    page(home + '.html', '/' + home, locale)
    page('documents/' + home + '/sutras.html', '/' + home + '/sutras', locale)
    const links = [], anchors = new Map()
    for (const slug of order) {
      if (!pairs.has(slug)) continue
      const book = pairs.get(slug)[locale]
      const html = page('documents' + book.path + '.html', book.path, locale)
      if (book.contentKind === 'guide') {
        assert.ok(html.includes('id="text"') && html.includes('id="verse-source"'), 'Incomplete guide')
        links.push(entry(book, book.title, book.introduction))
        continue
      }
      const copy = descriptions[slug]
      const current = copy && copy.version === book.version && copy.teiId === book.teiId
      const [label, note] = current ? copy[locale] : genericLabel(book)
      assert.ok(html.includes('id="text"') && sourceIds(book).every(id => html.includes(id)), 'Missing text or source')
      if (/朗[讀读]/.test(note)) assert.ok(html.includes('id="listen"'), 'Missing listening option')
      links.push(entry(book, label, 'CBETA ' + sourceIds(book).join('、') + ' · ' + note))
      const shortcut = current && shortcuts[slug]
      if (shortcut) {
        const [name, description, ...terms] = shortcut[locale]
        const fragment = section(html, shortcut.id)
        if (slug === 'heart-sutra') {
          assert.match(fragment, /<a\b[^>]*\shref="https:\/\/cbetaonline\.dila\.edu\.tw\/zh\/T0250"/, 'Missing T0250 comparison link')
        }
        const text = fragment.replace(/<[^>]+>/g, '')
        assert.ok(terms.every(term => text.includes(term)), 'Unexpected fragment content ' + shortcut.id)
        anchors.set(slug, entry(book, name, description, '#' + shortcut.id))
      }
    }
    if (anchors.size) quick.push((tw ? '## 繁體｜經句、譯本與底本' : '## 简体｜经句、译本与底本') +
      '\n\n' + Object.keys(shortcuts).filter(key => anchors.has(key)).map(key => anchors.get(key)).join('\n'))
    full.push((tw ? '## 繁體｜經典、章品與咒文' : '## 简体｜经典、章品与咒文') + '\n\n' + links.join('\n'))
  }

  const text = [intro, ...quick, ...full].join('\n\n') + '\n'
  stageFiles(source, stage, pages)
  for (const [file, html] of pages) {
    writeFileSync(join(stage, file), html, { flag: 'wx' })
    assert.equal(readFileSync(join(stage, file), 'utf8'), html)
  }
  writeFileSync(join(stage, 'llms.txt'), text, { flag: 'wx' })
  assert.equal(readFileSync(join(stage, 'llms.txt'), 'utf8'), text)
}

export function generateLlmsDirectory(source, stage, books) {
  generate(source, stage, books)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  generate('dist', process.argv[2], editions)
  process.stdout.write('ready')
}
