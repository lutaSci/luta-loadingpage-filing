import assert from 'node:assert/strict'
import test from 'node:test'
import { editions } from '../src/site/edition.js'
import { catalogSearchIndex, libraryBookType, matchesLibraryBook } from '../src/site/librarySearch.js'

const index = catalogSearchIndex(editions)
const published = editions.filter(book => book.locale === 'zh-cn')
const results = (query, type = '') => published.filter(book => matchesLibraryBook(book, index, query, type))

test('an alias or parent title in either script finds the same localized chapter', () => {
  const chapter = published.find(book => book.pageId === 'lotus-universal-gate')
  for (const query of ['普門品', '普门品', '《法華經》', '法华经', '妙法莲华经']) {
    assert.ok(results(query, 'chapter').includes(chapter))
  }
  assert.deepEqual(results('普門品', 'dharani'), [])
})

test('clearing restores the published catalog, including older entries without an explicit kind', () => {
  assert.deepEqual(results(''), published)
  assert.deepEqual(results('此書目不存在'), [])
  assert.equal(libraryBookType(published.find(book => book.pageId === 'rebirth-dharani')), 'dharani')
  assert.equal(libraryBookType(published.find(book => book.id === 'T0251')), 'full')
  assert.equal(libraryBookType({ isExcerpt: true, motherTitle: '母經' }), 'chapter')
})

test('guide questions and cover names match across scripts without loading book text', () => {
  const guide = { path: '/zh-tw/guide', contentKind: 'guide', topics: [['ask-1', '早課十小咒都出自同一部經嗎？']] }
  const cn = { ...guide, path: '/zh-cn/guide', topics: [['ask-1', '早课十小咒都出自同一部经吗？']] }
  const book = { path: '/zh-cn/book', resources: { catalog: { shortName: '藥師經' } } }
  const index = catalogSearchIndex([guide, cn, book])
  assert.ok(matchesLibraryBook(cn, index, '早課十小咒', 'guide'))
  assert.ok(matchesLibraryBook(guide, index, '早课十小咒', ''))
  assert.ok(matchesLibraryBook(book, index, '藥師經', 'full'))
  assert.equal(matchesLibraryBook(guide, index, '早课十小咒', 'full'), false)
})
