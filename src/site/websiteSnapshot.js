import { libraryPages, libraryPath, readingPathFor } from './editionShared.js'

// One request, one published directory and (for a reader) one bilingual book.
// No module-level data, network requests or fallback to a bundled catalogue.
function expand(entry) {
  if (!/^[a-z0-9-]+$/.test(entry.pageId) || entry.path !== libraryPath + '/' + entry.pageId ||
      entry.locale !== 'zh-tw' || !entry.localized?.['zh-cn'] ||
      (entry.reviewStatus != null && entry.reviewStatus !== 'approved')) {
    throw Error('Unexpected public edition')
  }
  const cn = { ...entry, ...entry.localized['zh-cn'], locale: 'zh-cn', path: readingPathFor(entry.path, 'zh-cn') }
  if (cn.pageId !== entry.pageId || cn.version !== entry.version || cn.teiId !== entry.teiId ||
      cn.contentKind !== entry.contentKind || ![entry, cn].every(e => e.title && e.seo?.title && e.seo.description)) {
    throw Error('Inconsistent bilingual edition')
  }
  return [entry, cn]
}

function resolveEdition(summary, book) {
  if (summary.contentKind === 'guide') {
    const guide = book[summary.locale]
    if (!guide?.excerpts?.length) throw Error('Missing guide text')
    return { ...summary, guide }
  }
  if (!book.paragraphs?.length || !book.outline || !book.localized?.['zh-cn']) throw Error('Missing edition text')
  const edition = {
    ...summary, sourceNote: book.sourceNote, outline: book.outline, questions: book.questions, notes: book.notes,
    ...book.localized[summary.locale], paragraphs: book.paragraphs,
    resources: { ...summary.resources, audio: book.audio, audioPreface: book.audioPreface, paragraphs: book.materials },
  }
  if (edition.path !== summary.path || edition.pageId !== summary.pageId || edition.locale !== summary.locale) {
    throw Error('Changed reading identity')
  }
  if (summary.pageId === 'heart-sutra') {
    edition.prefaces = book.prefaces
    edition.resources.simplified = { ...summary.resources.simplified, prefaces: book.simplifiedPrefaces }
  }
  return edition
}

export function createSnapshot({ revision, catalog, book }, slug, loaded = new Map()) {
  if (!Array.isArray(catalog) || !['number', 'string'].includes(typeof revision) || !String(revision)) {
    throw Error('Invalid public directory')
  }
  const editions = catalog.flatMap(expand)
  const readingPages = { ...libraryPages }
  for (const entry of editions) {
    if (readingPages[entry.path]) throw Error('Duplicate route')
    readingPages[entry.path] = entry.seo
    if (slug && entry.pageId === slug) loaded.set(entry.path, resolveEdition(entry, book))
  }
  if (slug && loaded.size !== 2) throw Error('Missing public edition')
  return {
    editions,
    readingPages,
    revision,
    loadedEdition: path => loaded.get(path),
    loadEdition: path => Promise.resolve(loaded.get(path) || null),
  }
}

// Use exactly the snapshot that produced this HTML. Fetch a different book
// only after hydration, for a library bookmark or a homepage listening request.
export function clientSnapshot(doc, path, prerendered) {
  if (!prerendered) return createSnapshot({ revision: 0, catalog: [] })
  try {
    const data = JSON.parse(doc.getElementById('website-snapshot').textContent)
    const revision = name => doc.querySelector('meta[name="' + name + '"]')?.content
    if (data.path !== path || String(data.revision) !== revision('website-revision') ||
        data.contentRevision !== revision('reading-revision')) return null
    const slug = path.match(/\/sutras\/([a-z0-9-]+)$/)?.[1]
    if (Boolean(slug) !== Boolean(data.contentRevision)) return null
    const loaded = new Map()
    const snapshot = createSnapshot(data, slug, loaded)
    if (!slug) {
      const pending = new Map()
      async function loadBook(pageId, entries) {
        const result = await fetch('/reading-data/books/' + pageId + '.json', { cache: 'no-store' })
        if (!result.ok || result.headers.get('X-Website-Revision') !== String(snapshot.revision)) return
        const book = await result.json()
        // Validate both scripts before publishing either one.
        const editions = entries.map(entry => resolveEdition(entry, book))
        for (const edition of editions) loaded.set(edition.path, edition)
      }
      snapshot.loadEdition = pathname => {
        if (loaded.has(pathname)) return Promise.resolve(loaded.get(pathname))
        if (pending.has(pathname)) return pending.get(pathname)
        const entry = snapshot.editions.find(book => book.path === pathname)
        if (!entry) return Promise.resolve(null)
        const entries = snapshot.editions.filter(book => book.pageId === entry.pageId)
        const request = loadBook(entry.pageId, entries).catch(() => null).finally(() => {
          for (const item of entries) pending.delete(item.path)
        })
        for (const item of entries) {
          pending.set(item.path, request.then(() => loaded.get(item.path) || null))
        }
        return pending.get(pathname)
      }
    }
    return snapshot
  } catch {
    return null
  }
}
