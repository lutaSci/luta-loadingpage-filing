// Match both scripts against the published catalog without loading any scripture text.
const normalize = value => (value || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '')

const parentAliases = new Map([
  ['妙法蓮華經', ['妙法莲华经', '法華經', '法华经']],
  ['大方廣佛華嚴經', ['大方广佛华严经', '華嚴經', '华严经']],
  ['大佛頂如來密因修證了義諸菩薩萬行首楞嚴經', ['大佛顶如来密因修证了义诸菩萨万行首楞严经', '楞嚴經', '楞严经']],
])

export function catalogSearchIndex(editions) {
  const index = new Map()
  for (const book of editions) {
    const slug = book.path.split('/').pop()
    const terms = index.get(slug) || new Set()
    for (const value of [book.title, book.alternateName, book.motherTitle, ...(parentAliases.get(book.motherTitle) || [])]) {
      if (value) terms.add(normalize(value))
    }
    index.set(slug, terms)
  }
  return index
}

export function libraryBookType(book) {
  if (book.contentKind === 'dharani' || book.resources?.catalog?.category === '咒') return 'dharani'
  if (book.isExcerpt) return 'selection'
  if (book.contentKind === 'sutra') return 'full'
  return book.motherTitle ? 'chapter' : 'full'
}

export function matchesLibraryBook(book, index, query, type) {
  if (type && libraryBookType(book) !== type) return false
  const term = normalize(query)
  if (!term) return true
  const values = index.get(book.path.split('/').pop())
  return Array.from(values).some(value => value.includes(term))
}
