// Match both scripts against the published catalog without loading any scripture text.
const normalize = value => (value || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '')

const parentAliases = new Map([
  ['千手千眼觀世音菩薩廣大圓滿無礙大悲心陀羅尼經', ['千手千眼观世音菩萨广大圆满无碍大悲心陀罗尼经', '大悲心陀羅尼經', '大悲心陀罗尼经']],
  ['妙法蓮華經', ['妙法莲华经', '法華經', '法华经']],
  ['大方廣佛華嚴經', ['大方广佛华严经', '華嚴經', '华严经']],
  ['大佛頂如來密因修證了義諸菩薩萬行首楞嚴經', ['大佛顶如来密因修证了义诸菩萨万行首楞严经', '楞嚴經', '楞严经']],
])

export function parentTitle(book) {
  return (book.locale === 'zh-cn' && parentAliases.get(book.motherTitle)?.[0]) || book.motherTitle
}

export function catalogSearchIndex(editions) {
  const index = new Map()
  for (const book of editions) {
    const slug = book.path.split('/').pop()
    const terms = index.get(slug) || new Set()
    const questions = book.contentKind === 'guide' ? book.topics?.map(([, title]) => title) : []
    for (const value of [book.resources?.catalog?.shortName, book.resources?.simplified?.shortName,
      ...(questions || []), book.title, book.alternateName, book.motherTitle, book.id, ...(book.aliases || []), ...(parentAliases.get(book.motherTitle) || [])]) {
      if (value) terms.add(normalize(value))
    }
    index.set(slug, terms)
  }
  return index
}

export function libraryBookType(book) {
  if (book.contentKind === 'dharani' || book.resources?.catalog?.category === '咒') return 'dharani'
  if (['guide', 'term'].includes(book.contentKind)) return book.contentKind
  if (book.isExcerpt || book.contentKind === 'chapter') return 'chapter'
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

export function libraryResults(books, index, query, type) {
  const matches = books.filter(book => matchesLibraryBook(book, index, query, ''))
  const counts = { '': matches.length, full: 0, chapter: 0, dharani: 0, term: 0, guide: 0 }
  for (const book of matches) counts[libraryBookType(book)]++
  return { counts, results: type ? matches.filter(book => libraryBookType(book) === type) : matches }
}

// Select only from this build's locale catalogue. No future route is constructed here.
export function featuredEditions(books) {
  const preferred = ['T0251', 'T0235', 'T0412', 'T0450', 'T0366', 'T0360', 'T1060', 'T0368']
  const eligible = books.filter(book => !['term', 'guide'].includes(libraryBookType(book)))
  const featured = preferred.map(id => eligible.find(book => book.id === id && !book.isExcerpt)).filter(Boolean)
  return [...new Set([...featured, ...eligible])].slice(0, 8)
}
