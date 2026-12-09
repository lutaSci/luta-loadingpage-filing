import { config } from '../config/index.js'

const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i
const dayPattern = /^\d{4}-\d{2}-\d{2}$/

function isCursor(value) {
  if (typeof value !== 'string') return false
  const [day, id, ...rest] = value.split('~')
  return dayPattern.test(day) && !rest.length && (id === undefined || uuidPattern.test(id))
}

function isCard(card) {
  return card && uuidPattern.test(card.id) && dayPattern.test(card.date)
    && typeof card.quote === 'string' && card.quote.trim() && typeof card.plain === 'string' && card.plain.trim()
}

export async function fetchBookCards(bookId, { locale = 'zh-TW', cursor, cardId, signal } = {}) {
  const path = '/api/v2/reflection/books/' + encodeURIComponent(bookId) + '/cards'
  const url = new URL(path + (cardId ? '/' + encodeURIComponent(cardId) : ''), config.api.base)
  url.searchParams.set('includeLegacy', 'true')
  if (cursor) url.searchParams.set('cursor', cursor)
  const result = await fetch(url, { signal, credentials: 'omit', headers: { 'Accept-Language': locale } })
  if (!result.ok) throw new Error('Card request failed: ' + result.status)
  const { code, data } = await result.json()
  if (code !== 0 || data?.bookId !== bookId) throw new Error('Unexpected book')
  if (cardId) {
    const hasObservation = data.reflection === null || (typeof data.reflection === 'string' && data.reflection.trim())
    if (data.id !== cardId || !isCard(data) || !hasObservation) throw new Error('Incomplete card')
  } else if (!Array.isArray(data.items) || !data.items.every(isCard)
    || !(data.nextCursor === null || isCursor(data.nextCursor))) {
    throw new Error('Invalid archive page')
  }
  return data
}

const variants = { 爲: '為', 衆: '眾', '𤦲': '璩', 呪: '咒', 遶: '繞' }
const normalizeQuote = text => text.normalize('NFKC').replace(/[爲衆𤦲呪遶]/gu, char => variants[char]).replace(/[^\p{L}\p{N}]/gu, '')
const omission = /…|\.{3}/u
const chapterTexts = new WeakMap()

export async function fetchEditionCards(edition, options = {}) {
  const bookId = edition.catalogUUID
  if (!edition.motherTitle) return fetchBookCards(bookId, options)

  // The API serves the whole parent book. Only show a complete, identifiable quote from this chapter.
  if (!chapterTexts.has(edition)) {
    const text = edition.paragraphs.map(p => edition.locale === 'zh-cn'
      ? edition.resources.paragraphs[p.id].simplified.join('') : p.text).join('')
    chapterTexts.set(edition, normalizeQuote(text))
  }
  const chapter = chapterTexts.get(edition)
  const matches = card => {
    const quote = normalizeQuote(card.quote)
    return card.bookId === bookId && !omission.test(card.quote) && quote.length >= 12 && chapter.includes(quote)
  }
  if (options.cardId) {
    const detail = await fetchBookCards(bookId, options)
    if (!matches(detail)) throw new Error('Card quote outside chapter')
    return detail
  }

  let cursor = options.cursor
  const visited = new Set()
  do {
    visited.add(cursor)
    const batch = await fetchBookCards(bookId, { ...options, cursor })
    const candidates = batch.items.filter(card => {
      const prefix = normalizeQuote(card.quote.split(omission, 1)[0])
      return !prefix || chapter.includes(prefix)
    })
    const details = await Promise.all(candidates.map(card => fetchBookCards(bookId, {
      locale: options.locale, signal: options.signal, cardId: card.id,
    })))
    const items = details.filter(matches)
    cursor = batch.nextCursor
    if (cursor && visited.has(cursor)) throw new Error('Repeated archive cursor')
    if (items.length || !cursor) return { bookId, items, nextCursor: cursor }
  } while (cursor)
}

export function embeddedBookCards(bookId, locale) {
  if (!bookId || typeof document === 'undefined') return null
  const json = document.getElementById('book-card-summaries')?.textContent
  if (!json) return null
  try {
    const page = JSON.parse(json)
    return page.bookId === bookId && page.locale === locale && Array.isArray(page.items) ? page : null
  } catch {
    return null
  }
}
