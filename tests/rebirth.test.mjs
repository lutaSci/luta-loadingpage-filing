import test from 'node:test'
import assert from 'node:assert/strict'
import { loadEdition } from '../src/site/edition.js'
import { validateEdition, editionDigest, publicAssets, baselines } from '../scripts/reading-contract.mjs'

test('T0368 retains its own source; a simulated approved text-only decision is scoped and cannot borrow materials', async () => {
  const book = await loadEdition('/global/zh-tw/sutras/rebirth-dharani')
  assert.equal(book.paragraphs[0].text, '南無阿彌多婆夜哆他伽哆夜哆地夜他阿彌利都婆毘阿彌利哆悉眈婆毘阿彌利哆毘迦蘭諦阿彌利哆毘迦蘭哆伽彌膩伽伽那枳多迦隷莎婆訶')
  assert.equal(book.sourceSha256, '3657dc9f1269c49922c01f2a5f5908a40b559c4058f4d55c4ac85be0cd585adf')
  assert.deepEqual(publicAssets(book), ['/reading-media/rebirth-dharani-cover-r1.jpg', '/reading-sources/T12n0368.xml'])
  assert.throws(() => validateEdition(book), /no reviewed baseline/)
  const simulated = { paragraphCount: 1, editionSha256: editionDigest(book), deferredMaterials: ['audio', 'plain'], coverOrigin: 'generated', coverDecision: 'TEST ONLY: user-requested new cover', materialDecision: 'TEST ONLY: text-first candidate behavior; not a publication approval' }
  validateEdition(book, simulated)
  assert.throws(() => validateEdition(book, { ...simulated, materialDecision: '' }), /scoped review decision/)
  for (const mutate of [
    e => { e.resources.audio = { src: '/T0366.mp3', duration: 16 } },
    e => { e.resources.paragraphs[e.paragraphs[0].id].plain = { hant: 'borrowed', hans: 'borrowed' } },
  ]) {
    const changed = structuredClone(book); mutate(changed)
    assert.throws(() => validateEdition(changed, { ...simulated, editionSha256: editionDigest(changed) }), /deferred/)
  }
  assert.throws(() => validateEdition(book, { ...simulated, coverDecision: '' }), /scoped review decision/)
  const wrongCover = structuredClone(book)
  wrongCover.resources.catalog = { cover: '/T0366.png' }
  assert.throws(() => validateEdition(wrongCover, { ...simulated, editionSha256: editionDigest(wrongCover) }), /provenance/)
  for (const [path, baseline] of Object.entries(baselines.pages)) validateEdition(await loadEdition(path), baseline)
})
