import test from 'node:test'
import assert from 'node:assert/strict'
import { citationRanges, citationPlain } from '../src/site/citationRanges.js'
import { loadEdition } from '../src/site/edition.js'

for (const locale of ['zh-tw', 'zh-cn']) {
  test('Same-edition plain text, including a quote spanning two paragraphs ' + locale, async () => {
    const book = await loadEdition('/global/' + locale + '/sutras/amitabha-sutra')
    const ranges = citationRanges(book)
    const question = { ...book.questions[0], showPlain: true }
    const script = locale === 'zh-tw' ? 'hant' : 'hans'
    const ids = book.paragraphs.slice(13, 15).map(p => p.id)
    const plain = ids.map(id => book.resources.paragraphs[id].plain[script])
    assert.equal(citationPlain(book, question, ranges), plain.join('\n'))
    assert.equal(citationPlain(book, question, []), null)
    const incomplete = structuredClone(book)
    delete incomplete.resources.paragraphs[ids[1]].plain[script]
    assert.equal(citationPlain(incomplete, question, ranges), null)
    assert.equal(citationPlain(book, { ...question, showPlain: false }, ranges), null)
  })
  test('Diamond Sutra has three exact links with corresponding plain text ' + locale, async () => {
    const book = await loadEdition('/global/' + locale + '/sutras/diamond-sutra')
    const ranges = citationRanges(book)
    assert.equal(ranges.length, 3)
    assert.deepEqual(ranges.map(x => x.p.id), ['pT08p0749c2011', 'lgT08p0752b2801', 'pT08p0749a1201'])
    for (const q of book.questions) assert.ok(citationPlain(book, q, ranges))
    assert.match(book.questions[2].quote, /不住於相。$|不住于相。$/)
  })
}
