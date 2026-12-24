import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { descriptions } from '../scripts/llms-copy.mjs'

const origin = 'https://lutaai.com'
const link = '<link rel="describedby" href="/llms.txt" />'
const heart = 'heart-sutra'

function fixture(t, slugs = [heart]) {
  const root = mkdtempSync(join(tmpdir(), 'luta-llms-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  function write(path, value) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), value)
  }
  const read = path => readFileSync(join(root, path), 'utf8')
  write('package.json', '{"type":"module"}')
  write('src/lib/marketingSeo.js', 'export const MARKETING_ORIGIN = "' + origin + '"')
  mkdirSync(join(root, 'scripts'))
  for (const file of ['build-llms.mjs', 'generate-llms.mjs', 'llms-copy.mjs']) {
    copyFileSync(new URL('../scripts/' + file, import.meta.url), join(root, 'scripts', file))
  }
  const books = []
  const pages = new Map()
  function html(file, url, lang, content = '') {
    const body = '<html lang="' + lang + '"><head><link rel="canonical" href="' + origin + url + '"></head>' + content
    pages.set(file, body)
    write('dist/' + file, body)
  }
  html('index.html', '/', 'zh-TW')
  for (const locale of ['zh-tw', 'zh-cn']) {
    const tw = locale === 'zh-tw'
    const lang = tw ? 'zh-TW' : 'zh-CN'
    const home = 'global/' + locale
    html('root-' + locale + '.html', '/', lang)
    html(home + '.html', '/' + home, lang)
    html('documents/' + home + '/sutras.html', '/' + home + '/sutras', lang)
    for (const slug of slugs) {
      const path = '/' + home + '/sutras/' + slug
      const { version, teiId } = descriptions[heart]
      books.push({ path, locale, teiId, version, reviewStatus: 'approved',
        title: tw ? '經名｜甲品' : '经名｜甲品', contentKind: 'chapter',
        scopeLabel: tw ? '卷一選段' : '卷一选段', translatorName: '玄奘' })
      html('documents' + path + '.html', path, lang, teiId + '<div id="text"></div><div id="listen"></div>' +
        '<section id="editions">T0251 玄奘 T0250 ' + (tw ? '鳩摩羅什' : '鸠摩罗什') +
        '<a href="https://cbetaonline.dila.edu.tw/zh/T0250">CBETA</a></section>')
    }
  }
  write('dist/sitemap.xml', books.map(b => '<loc>' + origin + b.path + '</loc>').join(''))
  const entries = books.filter(b => b.locale === 'zh-tw').map(b => ({
    data: { url: origin + b.path, identifier: 'CBETA ' + b.teiId },
  }))
  write('dist/.well-known/ard.json', JSON.stringify({ entries }))
  write('dist/app-shell.html', 'untouched')
  function run(enabled = true) {
    write('src/site/edition.js', 'export const editions = ' + JSON.stringify(books))
    const result = spawnSync(process.execPath, ['scripts/build-llms.mjs'], {
      cwd: root, encoding: 'utf8', env: { ...process.env, LUTA_LLMS_ENABLED: String(enabled) },
    })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(readdirSync(root).some(n => n.startsWith('.llms-')), false)
    assert.equal(read('dist/app-shell.html'), 'untouched')
    return result
  }
  function fallback(enabled) {
    const result = run(enabled)
    if (enabled !== false) assert.match(result.stderr, /\[llms\] skipped/)
    assert.ok(!existsSync(join(root, 'dist/llms.txt')))
    for (const [file, body] of pages) assert.equal(read('dist/' + file), body)
  }
  return { books, pages, write, read, run, fallback }
}

test('same CBETA number, distinct routes: one entry per active edition and only verified shortcuts', t => {
  for (const prefix of [[], ['part-one'], ['part-one', 'part-two'], ['part-two']]) {
    const { run, read, pages } = fixture(t, [heart, ...prefix])
    const result = run()
    assert.match(result.stdout, /\[llms\] installed/)
    const text = read('dist/llms.txt')
    assert.ok(text.startsWith('# 汝塔 LUTA'))
    assert.ok(text.includes('\nBase URL: ' + origin + '/\n'))
    const links = [...text.matchAll(/^- \[[^\]]+\]\(([^)]+)\): .+$/gm)].map(m => m[1])
    assert.equal(links.length, 8 + 2 * prefix.length)
    assert.equal(new Set(links).size, links.length)
    for (const locale of ['zh-tw', 'zh-cn']) {
      const base = 'global/' + locale + '/sutras/'
      assert.ok(links.includes(base + heart + '#editions'))
      for (const slug of ['part-one', 'part-two']) assert.equal(links.includes(base + slug), prefix.includes(slug))
    }
    if (prefix.length) {
      assert.ok(text.includes('《經名》〈甲品〉（卷一選段）'))
      assert.ok(text.includes('《经名》〈甲品〉（卷一选段）'))
    }
    for (const [file, body] of pages) assert.equal(read('dist/' + file), body.replace('</head>', link + '\n</head>'))
  }
})

test('a revised edition cannot inherit the previous editorial copy or shortcut', t => {
  const f = fixture(t)
  f.books.forEach(book => { book.version = 'revision-2' })
  f.run()
  const text = f.read('dist/llms.txt')
  assert.ok(text.includes('卷一選段'))
  assert.doesNotMatch(text, /#editions|T0250/)
})

test('missing metadata, draft, wrong pair, stale sitemap or ARD all leave the full original site', t => {
  for (const change of [
    f => { delete f.books[0].translatorName },
    f => { f.books[0].reviewStatus = 'draft' },
    f => { f.books[1].teiId = 'T08n0250' },
    f => { f.books[0].title = 'line\n- [link](unreviewed)' },
    f => f.books.pop(),
    f => f.books.push(f.books[0]),
    f => f.write('dist/sitemap.xml', ''),
    f => f.write('dist/.well-known/ard.json', '{"entries":[]}'),
  ]) {
    const f = fixture(t)
    change(f)
    f.fallback()
  }
})

test('a broken, duplicate or misleading fragment never leaves a dangling head link', t => {
  for (const replace of ['id="other"', 'id="editions" id="editions"', 'id="editions"></section><section']) {
    const f = fixture(t)
    const file = 'documents/global/zh-cn/sutras/heart-sutra.html'
    const html = f.pages.get(file).replace('id="editions"', replace)
    f.pages.set(file, html)
    f.write('dist/' + file, html)
    f.fallback()
  }
})

test('a successful worker exit with only index and llms.txt cannot replace the site', t => {
  const f = fixture(t)
  f.write('scripts/generate-llms.mjs', `
    import fs from 'node:fs'
    const stage = process.argv[2]
    fs.mkdirSync(stage)
    fs.copyFileSync('dist/index.html', stage + '/index.html')
    fs.writeFileSync(stage + '/llms.txt', '# incomplete')
    process.stdout.write('ready')
  `)
  f.fallback()
})

test('the handwritten introduction cannot link to an unpublished edition', t => {
  const f = fixture(t)
  const file = 'scripts/llms-copy.mjs'
  f.write(file, f.read(file).replace('](global/zh-cn/sutras)', '](global/zh-cn/sutras/draft-example)'))
  f.fallback()
})

test('the comparison link must lead to the promised edition within the target section', t => {
  const f = fixture(t)
  const file = 'documents/global/zh-cn/sutras/heart-sutra.html'
  const html = f.pages.get(file).replace('/zh/T0250', '/zh/T0251') +
    '<a href="https://cbetaonline.dila.edu.tw/zh/T0250">CBETA</a>'
  f.pages.set(file, html)
  f.write('dist/' + file, html)
  f.fallback()
})

test('paused, broken module, partial write and incomplete output all retain the original', t => {
  fixture(t).fallback(false)
  for (const script of [
    'invalid module syntax',
    "import fs from 'node:fs';fs.mkdirSync(process.argv[2]);fs.writeFileSync(process.argv[2]+'/llms.txt','partial')",
    "import fs from 'node:fs';fs.mkdirSync(process.argv[2]);fs.writeFileSync(process.argv[2]+'/index.html','partial');throw Error('write failed')",
  ]) {
    const f = fixture(t)
    f.write('scripts/generate-llms.mjs', script)
    f.fallback()
  }
})

function sourceFixture(t, ids) {
  const f = fixture(t, [heart, 'part-one'])
  const key = 'dist/.well-known/ard.json'
  const ard = JSON.parse(f.read(key))
  ard.entries[1].data.identifier = ids.length > 1 ? ids.map(id => 'CBETA ' + id) : 'CBETA ' + ids[0]
  f.write(key, JSON.stringify(ard))
  const parts = f.books.filter(b => b.path.endsWith('/part-one'))
  for (const book of parts) {
    const file = 'documents' + book.path + '.html'
    const html = f.read('dist/' + file).replace(book.teiId, ids.join(' '))
    f.pages.set(file, html)
    f.write('dist/' + file, html)
    book.teiId = ids.at(-1)
    if (ids.length > 1) book.sourceParts = ids.map(teiId => ({ teiId }))
  }
  return { f, key, ard, parts }
}

test('preserve uppercase CBETA suffix and reject malformed source number', t => {
  const { f } = sourceFixture(t, ['T19n1022A'])
  f.run()
  assert.equal(f.read('dist/llms.txt').split('T19n1022A').length, 3)
  sourceFixture(t, ['T19n1022AA']).f.fallback()
})

test('show both identifiers and reject incomplete ARD or mismatched source order', t => {
  const ids = ['T20n1161', 'T12n0325']
  const { f } = sourceFixture(t, ids)
  f.run()
  assert.equal(f.read('dist/llms.txt').split(ids.join('、')).length, 3)
  const incomplete = sourceFixture(t, ids)
  incomplete.ard.entries[1].data.identifier.pop()
  incomplete.f.write(incomplete.key, JSON.stringify(incomplete.ard))
  incomplete.f.fallback()
  const mismatch = sourceFixture(t, ids)
  mismatch.parts[1].sourceParts.reverse()
  mismatch.f.fallback()
})
