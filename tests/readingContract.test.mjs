import assert from 'node:assert/strict'
import test from 'node:test'
import { editions, loadEdition, readProgress, writeProgress } from '../src/site/edition.js'
import { baselines, checkReadings, validateCoverage, validateEdition } from '../scripts/reading-contract.mjs'

test('every registered reading page matches its reviewed source and App assets', checkReadings)

test('a new or omitted catalogue page cannot silently escape checks', () => {
  const paths = editions.map(edition => edition.path)
  assert.throws(() => validateCoverage([...paths, '/global/zh-tw/sutras/unreviewed'], baselines.pages), /baselines differ/)
  assert.throws(() => validateCoverage(paths.slice(1), baselines.pages), /baselines differ/)
})

test('known missing materials and rewritten vernacular are rejected', async () => {
  const edition = await loadEdition('/global/zh-tw/sutras/diamond-sutra')
  const baseline = baselines.pages[edition.path]
  for (const [mutate, message] of [
    [copy => { copy.resources.audio = null }, /audio missing/],
    [copy => { delete copy.resources.paragraphs[copy.paragraphs[0].id].plain }, /plain text missing/],
    [copy => { copy.resources.paragraphs[copy.paragraphs[0].id].plain.hans += 'AI改写' }, /reviewed text/],
    [copy => { copy.resources.catalog.cover = '/wrong-cover.png' }, /reviewed text/],
    [copy => { copy.paragraphs[1].id = copy.paragraphs[0].id }, /duplicate/],
    [copy => { copy.resources.paragraphs[copy.paragraphs[0].id].audio.end = 99999 }, /invalid/],
  ]) {
    const copy = structuredClone(edition)
    mutate(copy)
    assert.throws(() => validateEdition(copy, baseline), message)
  }
})

test('reading progress survives script/description versions and stays isolated per page', async t => {
  const storage = {}
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => storage[key] ?? null,
    setItem: (key, value) => { storage[key] = value },
  } })
  t.after(() => descriptor ? Object.defineProperty(globalThis, 'localStorage', descriptor) : delete globalThis.localStorage)
  for (const summary of editions.filter(edition => edition.locale === 'zh-tw' && edition.pageId)) {
    const edition = await loadEdition(summary.path)
    if (edition.contentKind === 'guide') {
      assert.ok(edition.guide.excerpts.length)
      writeProgress(edition, 'no-reader-paragraph')
      assert.equal(readProgress(edition), null)
      assert.equal(storage['luta.read.' + edition.pageId], undefined)
      continue
    }
    const id = edition.paragraphs[Math.floor(edition.paragraphs.length / 2)].id
    writeProgress(edition, id)
    assert.equal(readProgress({ ...edition, locale: 'zh-cn', version: 'description-only-change' }), id)
    assert.equal(readProgress({ ...edition, pageId: 'different-chapter' }), null)
  }
})
