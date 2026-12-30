import test from 'node:test'
import assert from 'node:assert/strict'
import { exportHeart } from '../../scripts/website/export-heart.mjs'
import { matchesProgressKey } from '../../src/site/editionShared.js'
import { clientSnapshot } from '../../src/site/websiteSnapshot.js'

test('progress events match clears, current keys and page-specific legacy keys', () => {
  const book = { pageId: 'diamond-sutra' }
  assert.ok(matchesProgressKey(book, null))
  assert.ok(matchesProgressKey(book, 'luta.read.diamond-sutra'))
  assert.ok(matchesProgressKey(book, 'luta.read.diamond-sutra.zh-cn.1'))
  assert.equal(matchesProgressKey(book, 'luta.read.diamond-sutra-other'), false)
  assert.equal(matchesProgressKey(book, 'ph_test_key'), false)
  const old = { id: 'T0251', version: 1 }
  assert.ok(matchesProgressKey({ ...old, pageId: 'heart-sutra' }, 'luta.read.T0251.1'))
  assert.equal(matchesProgressKey(old, 'luta.read.T0251.1.zh-tw.1'), false)
})

test('each snapshot shares bilingual loads and retries failures without partial cache entries', async t => {
  const { entry, book } = exportHeart()
  const path = '/global/zh-tw/sutras'
  const tw = entry.path, cn = tw.replace('zh-tw', 'zh-cn')
  const doc = {
    getElementById: () => ({ textContent: JSON.stringify({ path, revision: 1, catalog: [entry] }) }),
    querySelector: selector => selector.includes('website-revision') ? { content: '1' } : null,
  }
  const view = clientSnapshot(doc, path, true)
  const response = (body, revision = '1') => Response.json(body, { headers: { 'X-Website-Revision': revision } })
  const fetchBook = t.mock.method(globalThis, 'fetch', async () => response(book))
  for (const fail of [
    async () => { throw Error('offline') },
    async () => new Response(null, { status: 503 }),
    async () => response(book, '2'),
    async () => response({ ...book, localized: { 'zh-cn': { path: 'invalid' } } }),
  ]) {
    fetchBook.mock.mockImplementationOnce(fail)
    assert.equal(await view.loadEdition(tw), null)
    assert.equal(view.loadedEdition(tw), undefined)
    assert.equal(view.loadedEdition(cn), undefined)
  }
  const pending = view.loadEdition(tw)
  assert.equal(view.loadEdition(tw), pending)
  const [traditional, simplified] = await Promise.all([pending, view.loadEdition(cn)])
  assert.equal(traditional.path, tw)
  assert.equal(simplified.path, cn)
  assert.equal(await view.loadEdition(tw), traditional)
  assert.equal(await view.loadEdition(cn), simplified)
  assert.equal(fetchBook.mock.callCount(), 5)
  assert.equal(clientSnapshot(doc, path, true).loadedEdition(tw), undefined)
})
