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
