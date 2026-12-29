import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { validateGuide } from '../src/site/guide.js'
import { featuredEditions } from '../src/site/librarySearch.js'
import { editions, loadEdition, quoteId } from '../src/site/edition.js'

export const digest = value => createHash('sha256').update(value).digest('hex')
export const editionDigest = edition => digest(JSON.stringify(edition))
export const EXTERNAL_MEDIA_ORIGIN = 'https://static.lutaai.co'
export const EXTERNAL_ASSET_PATTERN = /^https:\/\/static\.lutaai\.co\/website-reading\/(media|sources)\/([a-f0-9]{64})\.(mp3|png|jpg|xml)$/
export const isExternalAsset = asset => typeof asset === 'string' && /^https?:\/\//.test(asset)
export function validateExternalAssetUrl(asset, expectedDigest, label = asset) {
  assert.ok(!/aliyuncs\.com/i.test(asset), `${label}: raw Aliyun OSS URL forces attachment downloads; use ${EXTERNAL_MEDIA_ORIGIN}`)
  const match = EXTERNAL_ASSET_PATTERN.exec(asset)
  assert.ok(match, `${label}: external reading asset must be content-addressed under ${EXTERNAL_MEDIA_ORIGIN}/website-reading/`)
  assert.equal(match[2], expectedDigest, `${label}: external asset URL digest does not match expected SHA-256`)
  return { kind: match[1], digest: match[2], ext: match[3] }
}
export const publicAssets = edition => [edition.resources?.audio?.src, edition.resources?.catalog?.cover,
  ...(edition.sourceParts?.map(part => part.sourceDownload) || [edition.sourceDownload])].filter(Boolean)
export const baselines = JSON.parse(await readFile(new URL('../tests/fixtures/reading-baselines.json', import.meta.url)))

export function validateEdition(edition, baseline) {
  const label = edition.path
  assert.ok(baseline, `${label}: no reviewed baseline; do not publish a new catalogue entry without page review`)
  if (edition.contentKind === 'guide') {
    const ids = validateGuide(edition.guide)
    assert.equal(baseline.contentKind, 'guide')
    assert.equal(edition.guide.excerpts.length, baseline.excerptCount)
    assert.equal(editionDigest(edition), baseline.editionSha256, label + ': guide changed')
    return ids
  }
  if (edition.sourceParts) {
    const sources = new Map(edition.sourceParts.map(part => [part.teiId, part]))
    assert.equal(sources.size, edition.sourceParts.length, label + ': duplicate source')
    for (const part of sources.values()) {
      assert.ok(part.start && part.end && part.sourceDownload && part.sourceSha256, label + ': missing source range')
      assert.equal(baseline.assets[part.sourceDownload], part.sourceSha256, label + ': source digest mismatch')
    }
    const lines = new Map()
    for (const p of edition.paragraphs) {
      for (const phrase of p.phrases) {
        const source = sources.get(phrase.teiId)
        assert.ok(source && phrase.line >= source.start && phrase.line <= source.end, label + ': phrase outside source')
        lines.set(phrase.id, source.teiId)
      }
    }
    for (const q of edition.questions) assert.equal(lines.get(q.target), q.teiId, label + ': citation source mismatch')
  }
  const deferred = baseline.deferredMaterials || []
  assert.ok(deferred.every(key => ['audio', 'plain', 'cover'].includes(key)), `${label}: unknown material deferral`)
  if (deferred.length) assert.ok(baseline.materialDecision?.trim(), `${label}: deferred materials need a scoped review decision`)
  if (deferred.includes('audio')) assert.equal(edition.resources?.audio ?? null, null, `${label}: deferred audio must not borrow another edition`)
  else assert.ok(edition.resources?.audio?.src && edition.resources.audio.duration > 0, `${label}: audio missing`)
  if (deferred.includes('cover')) assert.ok(!edition.catalogUUID && !edition.resources?.catalog, `${label}: deferred cover must not borrow another edition`)
  else if (baseline.coverOrigin === 'generated') {
    assert.ok(baseline.coverDecision?.trim(), `${label}: generated cover needs a scoped review decision`)
    assert.ok(!edition.catalogUUID && edition.resources?.catalog?.cover && edition.resources.catalog.coverOrigin === 'generated' && edition.resources.catalog.coverDecision?.trim(), `${label}: generated cover provenance missing`)
  } else assert.ok(edition.catalogUUID && edition.resources?.catalog?.cover, `${label}: App catalogue/cover missing`)
  assert.ok(edition.resources.simplified, `${label}: script conversion missing`)
  assert.ok(edition.source && edition.sourceSha256 && edition.teiId, `${label}: source missing`)
  assert.ok(edition.paragraphs.length > 0, `${label}: text missing`)
  const ids = new Set()
  const gaps = baseline.reviewedGaps || {}
  if (baseline.reviewedGaps) {
    assert.ok(baseline.reviewedPreviewSha256 && baseline.reviewEvidence, label + ': partial material review missing')
    for (const key of ['plain', 'audio']) {
      const missing = edition.paragraphs.filter(p => !edition.resources.paragraphs[p.id]?.[key]).map(p => p.id)
      assert.deepEqual(missing, gaps[key] || [], label + ': changed material coverage ' + key)
    }
  }
  let previousEnd = 0
  for (const paragraph of edition.paragraphs) {
    const add = id => { assert.ok(id && !ids.has(id), `${label}: duplicate/empty anchor ${id}`); ids.add(id) }
    add(paragraph.id)
    assert.ok(paragraph.text && paragraph.line && paragraph.phrases.length, `${label}: empty paragraph`)
    paragraph.phrases.forEach((_, i) => add(quoteId(paragraph, i)))
    const material = edition.resources.paragraphs?.[paragraph.id]
    if (deferred.includes('plain') || gaps.plain?.includes(paragraph.id)) assert.equal(material?.plain ?? null, null, `${label}: deferred plain text must remain absent`)
    else assert.ok(material?.plain?.hant?.trim() && material?.plain?.hans?.trim(), `${label}: plain text missing at ${paragraph.id}`)
    assert.equal(material.simplified?.length, paragraph.phrases.length, `${label}: simplified mapping at ${paragraph.id}`)
    assert.ok(material.simplified.every(text => typeof text === 'string' && text.trim()), `${label}: simplified text missing`)
    const audio = material.audio
    if (deferred.includes('audio') || gaps.audio?.includes(paragraph.id)) {
      assert.equal(audio ?? null, null, `${label}: deferred paragraph audio must remain absent`)
      continue
    }
    assert.ok(audio && Number.isFinite(audio.start) && Number.isFinite(audio.end), `${label}: paragraph audio missing`)
    assert.ok(audio.start >= previousEnd - 0.01 && audio.end > audio.start && audio.end <= edition.resources.audio.duration + 0.01,
      `${label}: invalid/overlapping audio at ${paragraph.id}`)
    previousEnd = audio.end
  }
  assert.equal(edition.paragraphs.length, baseline.paragraphCount, `${label}: reviewed range changed`)
  assert.equal(editionDigest(edition), baseline.editionSha256, `${label}: reviewed text/materials/metadata changed; source review required`)
  return ids
}

export function validateCoverage(paths, records) {
  assert.equal(new Set(paths).size, paths.length, 'Duplicate reading routes')
  assert.deepEqual([...paths].sort(), Object.keys(records).sort(), 'Catalogue and reviewed baselines differ; missing/new/unreviewed page')
}

export function validateEntrances(document, pagePath) {
  assert.equal((document.match(/id="site-book-links"/g) || []).length, 1, 'one shared dropdown')
  const library = pagePath.slice(0, pagePath.lastIndexOf('/'))
  const books = editions.filter(book => book.path.startsWith(library + '/'))
  const header = document.slice(document.indexOf('<header'), document.indexOf('</header>'))
  const footer = document.slice(document.indexOf('<footer'), document.indexOf('</footer>'))
  const menu = header.slice(header.indexOf('id="site-book-links"'))
  assert.ok(menu.includes('class="all-readings" href="' + library + '"'), 'missing all readings entry')
  const featured = featuredEditions(books).map(book => book.path)
  const hrefs = region => [...region.matchAll(/href="(\/global\/zh-(?:cn|tw)\/sutras\/[a-z0-9-]+)"/g)].map(m => m[1])
  assert.deepEqual(hrefs(header), [...featured, ...featured], 'missing header/footer entry or unexpected featured book')
  const allowed = new Set(editions.map(book => book.path))
  assert.ok(hrefs(footer).every(path => allowed.has(path)), 'missing header/footer entry or unpublished book')
  const home = document.includes('data-page="home"')
  const expected = home ? featured.slice(0, 5) : books.map(book => book.path)
  assert.deepEqual(hrefs(footer.slice(0, footer.indexOf('</div>'))), expected, 'missing header/footer entry or unpublished book')
  if (home) assert.ok(footer.includes('class="footer-more" href="' + library + '"'), 'missing more readings entry')
}

export async function checkReadings() {
  validateCoverage(editions.map(edition => edition.path), baselines.pages)
  for (const summary of editions) {
    const edition = await loadEdition(summary.path)
    const baseline = baselines.pages[summary.path]
    validateEdition(edition, baseline)
    assert.deepEqual(publicAssets(edition).sort(), Object.keys(baseline.assets).sort(), `${edition.path}: asset coverage changed`)
    for (const [asset, expected] of Object.entries(baseline.assets)) {
      if (isExternalAsset(asset)) {
        validateExternalAssetUrl(asset, expected, `${edition.path}: ${asset}`)
      } else {
        assert.equal(digest(await readFile(new URL('../public' + asset, import.meta.url))), expected, `${edition.path}: source/audio/App cover changed: ${asset}`)
      }
    }
  }
  return editions.length
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`Reading source/asset baselines: ${await checkReadings()} locale routes passed`)
}
