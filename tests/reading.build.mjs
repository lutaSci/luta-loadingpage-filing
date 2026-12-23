import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { editions, loadEdition, quoteId, readingPages } from '../src/site/edition.js'
import { baselines, validateEdition, validateCoverage, validateEntrances, validateExternalAssetUrl, isExternalAsset, digest } from '../scripts/reading-contract.mjs'
import { validateRenderedReading } from './rendered-reading.mjs'

const dist = new URL('../dist/', import.meta.url)
const load = path => readFile(new URL(path, dist), 'utf8')
const attribute = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w-]+)\s*=\s*(['"])(.*?)\2/g)]
    .map(([, name, , value]) => [name.toLowerCase(), value]))
}

const origin = 'https://lutaai.com'
const paths = Object.keys(readingPages)

function checkReadingSitemap(xml, reviewedDates = new Map()) {
  const sitemap = xml.replace(/<!--[\s\S]*?-->/g, '')
  const locations = []
  for (const [entry] of sitemap.matchAll(/<url\b[^>]*>[\s\S]*?<\/url>/g)) {
    const urls = [...entry.matchAll(/<loc\b[^>]*>([^<]+)<\/loc>/g)].map(match => match[1].trim())
    if (!urls.some(url => /\/sutras(?:[/?#]|$)/.test(url))) continue
    assert.equal(urls.length, 1, entry)
    const date = reviewedDates.get(urls[0])
    const dates = entry.match(/<lastmod\b[^>]*>/g) || []
    assert.equal(dates.length, date ? 1 : 0, urls[0])
    if (date) assert.ok(entry.includes('<lastmod>' + date + '</lastmod>'), urls[0])
    locations.push(urls[0])
  }
  assert.deepEqual(locations.sort(), paths.map(path => origin + path).sort())
}

test('reading sitemap and language pairs match the published catalogue exactly', async () => {
  // The current catalogue has no reviewed per-page update dates.
  checkReadingSitemap(await load('sitemap.xml'))
  for (const path of paths) {
    const head = (await load('documents' + path + '.html')).split('</head>')[0]
    const links = head.match(/<link\b[^>]*>/gi).map(attributes)
    const canonical = links.filter(link => link.rel === 'canonical')
    assert.deepEqual(canonical.map(link => link.href), [origin + path], path)
    for (const meta of head.match(/<meta\b[^>]*>/gi).map(attributes)) {
      if (/^(robots|googlebot)$/i.test(meta.name)) assert.doesNotMatch(meta.content, /\b(noindex|none)\b/i, path)
    }
    const alternates = links.filter(link => link.rel === 'alternate' && link.hreflang)
    const expected = ['zh-CN', 'zh-TW'].map(lang => {
      const other = path.replace(/\/zh-(tw|cn)\//, '/' + lang.toLowerCase() + '/')
      assert.ok(paths.includes(other), other)
      return [lang, origin + other]
    })
    expected.unshift(['x-default', origin + path.replace('/zh-cn/', '/zh-tw/')])
    assert.deepEqual(alternates.map(link => [link.hreflang, link.href]).sort(), expected, path)
  }
})

test('reading sitemap rejects omissions, drafts and unrelated date changes', () => {
  const entries = paths.map(path => '<url><loc>' + origin + path + '</loc></url>')
  const xml = '<urlset>' + entries.join('') + '</urlset>'
  checkReadingSitemap(xml)
  const first = origin + editions[0].path
  const loc = '<loc>' + first + '</loc>'
  assert.throws(() => checkReadingSitemap(xml.replace(loc, '')), assert.AssertionError)
  const draft = '<url><loc>' + first + '-draft</loc></url>'
  assert.throws(() => checkReadingSitemap(xml.replace('</urlset>', draft + '</urlset>')), assert.AssertionError)

  const tag = '<lastmod>2026-01-01</lastmod>'
  const dates = new Map([[first, '2026-01-01']])
  checkReadingSitemap(xml.replace(loc, loc + tag), dates)
  assert.throws(() => checkReadingSitemap(xml.replaceAll('</loc>', '</loc>' + tag), dates), assert.AssertionError)
})

test('all catalogue pages have complete indexable reading structures and discoverable entries', async () => {
  validateCoverage(editions.map(edition => edition.path), baselines.pages)
  for (const summary of editions) {
    const edition = await loadEdition(summary.path)
    const baseline = baselines.pages[edition.path]
    const expectedIds = validateEdition(edition, baseline)
    const html = await load('documents' + edition.path + '.html')
    if (edition.contentKind === 'guide') {
      for (const id of expectedIds) assert.ok(html.includes('id="' + id + '"'))
      assert.ok(html.includes('class="script-switch"') && html.includes('id="verse-source"'))
      assert.ok(html.includes('"@type":"Article"') && !html.includes('"@type":"AudioObject"'))
      const library = await load('documents/global/' + edition.locale + '/sutras.html')
      for (const document of [html, library, await load('global/' + edition.locale + '.html')]) {
        validateEntrances(document, edition.path)
      }
      assert.ok(library.includes('class="library-photo" href="' + edition.path + '"'))
      for (const item of edition.guide.excerpts) {
        assert.ok(html.includes(item.teiId + '_p' + item.line))
        assert.ok(html.includes('<mark>' + attribute(item.quote).replaceAll('<', '&lt;').replaceAll('>', '&gt;') + '</mark>'))
      }
      continue
    }
    validateRenderedReading(html, edition)
    const schema = [...html.split('</head>')[0].matchAll(/<script type="application\/ld\+json" id="reading-schema">([\s\S]+?)<\/script>/g)]
      .map(m => JSON.parse(m[1])).find(item => item['@type'] === 'Book')
    assert.ok(schema)
    const audio = edition.resources.audio
    if (audio?.src) {
      assert.equal(schema.audio['@type'], 'AudioObject')
      assert.equal(schema.audio.name, edition.title)
      assert.equal(schema.audio.contentUrl, new URL(audio.src, origin).href)
      assert.equal(schema.audio.duration, 'PT' + audio.duration + 'S')
    } else assert.equal(schema.audio, undefined)
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1]))
    for (const id of expectedIds) assert.ok(ids.has(id), `${edition.path}: missing anchor ${id}`)
    for (const [id] of edition.outline) assert.ok(ids.has(id), `${edition.path}: missing outline ${id}`)
    for (const question of edition.questions || []) assert.ok(ids.has(question.target), `${edition.path}: question target`)
    assert.ok(html.includes('class="script-switch"'), `${edition.path}: missing script switch`)
    const fullAudio = Boolean(edition.resources.audio?.src && (edition.resources.audio.format === 'annotated-full' || edition.paragraphs.every(p => edition.resources.paragraphs[p.id]?.audio)))
    assert.equal(html.includes('id="listen"'), fullAudio, `${edition.path}: listening control disagrees with available materials`)
    assert.equal((html.match(/class="plain-text"/g) || []).length,
      edition.paragraphs.filter(p => edition.resources.paragraphs[p.id]?.plain?.[edition.locale === 'zh-cn' ? 'hans' : 'hant']).length)
    const sections = ['id="text"', 'id="verse-source"', 'id="' + edition.editionDetails + '"', 'id="first-reading"', 'class="book-credit"', 'class="book-end"']
    let last = -1
    for (const section of sections) {
      const next = html.indexOf(section)
      assert.ok(next > last, `${edition.path}: absent/out-of-order ${section}`)
      last = next
    }
    assert.ok(html.includes(attribute(edition.seo.title)), `${edition.path}: title`)
    const library = await load('documents/global/' + edition.locale + '/sutras.html')
    const home = await load('global/' + edition.locale + '.html')
    for (const document of [html, library, home]) {
      validateEntrances(document, edition.path)
    }
    assert.ok(library.includes(`class="library-photo" href="${edition.path}"`) || library.includes(`href="${edition.path}" class="library-photo"`), `${edition.path}: missing library card`)
    for (const [asset, expected] of Object.entries(baseline.assets)) {
      if (isExternalAsset(asset)) {
        validateExternalAssetUrl(asset, expected, `${edition.path}: built external asset ${asset}`)
      } else {
        assert.equal(digest(await readFile(new URL('.' + asset, dist))), expected, `${edition.path}: built asset ${asset}`)
      }
    }
    for (const p of edition.paragraphs) p.phrases.forEach((_, i) => assert.ok(ids.has(quoteId(p, i))))
  }
})

test('missing rendered text, plain text and supplementary content cannot pass via intact anchors', async () => {
  const edition = await loadEdition('/global/zh-tw/sutras/diamond-sutra')
  const html = await load('documents' + edition.path + '.html')
  validateRenderedReading(html, edition)
  assert.throws(() => validateRenderedReading(html.replace(/<details class="preface"[\s\S]*?<\/details>/g, ''), edition), /supplementary/)
  const id = quoteId(edition.paragraphs[0], 0)
  assert.throws(() => validateRenderedReading(html.replace(new RegExp('(<span id="' + id + '"[^>]*>)[^<]*'), '$1'), edition), /sentence changed/)
  assert.throws(() => validateRenderedReading(html.replace(/(<p class="plain-text"[^>]*>[\s\S]*?<\/small>)[\s\S]*?<\/p>/, '$1</p>'), edition), /plain text changed/)
})

test('missing navigation entries and separate dropdown panels fail the real HTML check', async () => {
  const page = editions[0]
  const html = await load('documents' + page.path + '.html')
  validateEntrances(html, page.path)
  assert.throws(() => validateEntrances(html.replaceAll(`href="${page.path}"`, 'href="/wrong"'), page.path), /missing header\/footer/)
  assert.throws(() => validateEntrances(html + '<div id="site-book-links"></div>', page.path), /one shared dropdown/)
})
