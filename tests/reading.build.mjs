import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { editions, loadEdition, quoteId } from '../src/site/edition.js'
import { baselines, validateEdition, validateCoverage, validateEntrances, digest } from '../scripts/reading-contract.mjs'
import { validateRenderedReading } from './rendered-reading.mjs'

const dist = new URL('../dist/', import.meta.url)
const load = path => readFile(new URL(path, dist), 'utf8')
const attribute = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')

test('all catalogue pages have complete indexable reading structures and discoverable entries', async () => {
  validateCoverage(editions.map(edition => edition.path), baselines.pages)
  const sitemap = await load('sitemap.xml')
  for (const summary of editions) {
    const edition = await loadEdition(summary.path)
    const baseline = baselines.pages[edition.path]
    const expectedIds = validateEdition(edition, baseline)
    const html = await load('documents' + edition.path + '.html')
    validateRenderedReading(html, edition)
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
    assert.ok(html.includes(`rel="canonical" href="https://lutaai.com${edition.path}"`))
    assert.ok(!/name="robots" content="[^"]*noindex/.test(html), `${edition.path}: published page noindex`)
    assert.ok(sitemap.includes('https://lutaai.com' + edition.path))
    const library = await load('documents/global/' + edition.locale + '/sutras.html')
    const home = await load('global/' + edition.locale + '.html')
    for (const document of [html, library, home]) {
      validateEntrances(document, edition.path)
    }
    assert.ok(library.includes(`class="library-photo" href="${edition.path}"`) || library.includes(`href="${edition.path}" class="library-photo"`), `${edition.path}: missing library card`)
    for (const [asset, expected] of Object.entries(baseline.assets)) {
      assert.equal(digest(await readFile(new URL('.' + asset, dist))), expected, `${edition.path}: built asset ${asset}`)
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
