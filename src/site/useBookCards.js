import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchEditionCards } from './reflectionArchive.js'

const empty = { items: [], nextCursor: null }

export function useBookCards(edition, locale, initial) {
  const key = (edition.pageId || edition.catalogUUID) + '/' + locale
  const [feed, setFeed] = useState(() => ({ ...(initial || empty), key }))
  const active = useRef(null)
  useEffect(() => {
    if (!edition.catalogUUID) return
    const session = { controller: new AbortController(), busy: true }
    active.current = session
    const { signal } = session.controller
    fetchEditionCards(edition, { locale, signal }).then((page) => {
      if (!signal.aborted) setFeed({ ...page, key })
    }).catch(() => {
      // A transient refresh failure can still leave the first published page readable.
      if (!signal.aborted) setFeed((prev) => prev.key === key ? { ...prev } : { ...empty, key })
    }).finally(() => { session.busy = false })
    return () => session.controller.abort()
  }, [edition, locale, key])

  const more = useCallback(async () => {
    const session = active.current
    const cursor = feed.nextCursor
    if (!cursor || feed.key !== key || !session || session.busy || session.controller.signal.aborted) return false
    session.busy = true
    const { signal } = session.controller
    setFeed((prev) => ({ ...prev, loading: true, error: false }))
    try {
      const page = await fetchEditionCards(edition, { locale, cursor, signal })
      if (signal.aborted) return false
      const seen = new Set(feed.items.map((card) => card.id))
      const additional = page.items.filter((card) => !seen.has(card.id) && seen.add(card.id))
      const nextCursor = page.nextCursor && page.nextCursor < cursor ? page.nextCursor : null
      setFeed({ ...feed, items: [...feed.items, ...additional], nextCursor, loading: false, error: false })
      return additional.length > 0
    } catch {
      if (!signal.aborted) setFeed((prev) => ({ ...prev, loading: false, error: true }))
      return false
    } finally {
      session.busy = false
    }
  }, [edition, locale, key, feed])
  return { ...(feed.key === key ? feed : empty), more }
}
