import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { editions, loadEdition } from '../../src/site/edition.js'

test('the website snapshot is authoritative, including withdrawal of the built-in Heart Sutra', async () => {
  const { createSnapshot } = await import('../../src/site/websiteSnapshot.js')
  const view = createSnapshot({ revision: 1, catalog: [] })
  assert.deepEqual(view.editions, [])
  assert.equal(view.loadedEdition('/global/zh-tw/sutras/heart-sutra'), undefined)
})

test('the Heart Sutra converts losslessly with both scripts, two prefaces and the original paragraph IDs', async () => {
  const { exportHeart } = await import('../../scripts/website/export-heart.mjs')
  const { createSnapshot } = await import('../../src/site/websiteSnapshot.js')
  const { entry, book } = exportHeart()
  const view = createSnapshot({ revision: 2, catalog: [entry], book }, 'heart-sutra')
  assert.equal(view.editions.length, 2)
  assert.equal(entry.paragraphs, undefined)
  for (const item of editions.filter(e => e.id === 'T0251')) {
    const reading = view.loadedEdition(item.path)
    assert.deepEqual(reading.paragraphs, item.paragraphs)
    assert.deepEqual(reading.prefaces, item.prefaces)
    assert.deepEqual(reading.resources.simplified, item.resources.simplified)
    assert.deepEqual(reading.resources.paragraphs, item.resources.paragraphs)
    assert.deepEqual(reading.resources.audio, item.resources.audio)
    assert.deepEqual(reading.outline, item.outline)
    assert.deepEqual(reading.seo, item.seo)
  }
})

test('concurrent rendering never changes previously resolved catalogues or cross-links books', async () => {
  const { createSnapshot } = await import('../../src/site/websiteSnapshot.js')
  const data = id => JSON.parse(readFileSync(new URL('../../src/site/books/' + id + '.json', import.meta.url)))
  const entries = data('catalog')
  const views = await Promise.all(entries.map(async entry =>
    createSnapshot({ revision: entry.pageId, catalog: [entry], book: data(entry.pageId) }, entry.pageId)))
  for (const [i, view] of views.entries()) {
    assert.equal(view.editions.length, 2)
    for (const path of view.editions.map(e => e.path)) {
      const original = await loadEdition(path)
      assert.deepEqual(view.loadedEdition(path).paragraphs, original.paragraphs)
      assert.equal(view.loadedEdition(path).pageId, entries[i].pageId)
    }
  }
})
