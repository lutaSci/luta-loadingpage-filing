import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogSearchIndex, featuredEditions, libraryBookType, libraryResults } from '../src/site/librarySearch.js'

const catalog = Array.from({ length: 91 }, (_, i) => ({
  path: '/global/zh-tw/sutras/' + (i === 87 ? 'diamond-sutra' : 'item-' + i),
  id: i === 87 ? 'T0235' : String(i), title: '經' + i, motherTitle: i % 4 === 0 ? '妙法蓮華經' : undefined,
}))
const index = catalogSearchIndex(catalog)

test('91 entries keep a short menu and the full searchable parent set', () => {
  const menu = featuredEditions(catalog)
  assert.equal(menu.length, 8)
  assert.equal(new Set(menu).size, 8)
  assert.ok(menu.includes(catalog[87]))
  const { results, counts } = libraryResults(catalog, index, '法华经', 'full')
  assert.equal(results.length, 0)
  assert.deepEqual([counts[''], counts.chapter, counts.full], [23, 23, 0])
  assert.equal(libraryResults(catalog, index, '法華經', '').results.length, 23)
  assert.equal(libraryResults(catalog, index, '', '').results.length, 91)
  assert.equal(libraryResults(catalog, index, '無此經', '').counts[''], 0)
  assert.deepEqual(featuredEditions(catalog.slice(0, 2)), catalog.slice(0, 2))
})
test('chapters and excerpts share a filter, guides and glossary entries remain distinct', () => {
  assert.equal(libraryBookType({ isExcerpt: true }), 'chapter')
  for (const kind of ['guide', 'term', 'dharani']) assert.equal(libraryBookType({ contentKind: kind }), kind)
})
