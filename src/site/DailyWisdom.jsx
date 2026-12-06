import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { fetchBookCards } from './reflectionArchive.js'

function CardDialog({ card, bookId, title, locale, onClose }) {
  const dialog = useRef(null)
  const [detail, setDetail] = useState(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => { if (element.open) element.close() }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    fetchBookCards(bookId, { cardId: card.id, locale, signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setDetail(result)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [bookId, card.id, locale, attempt])
  return (
    <dialog className="site-modal wisdom-dialog" ref={dialog} aria-labelledby="wisdom-dialog-title"
      onClose={(event) => { if (!event.currentTarget.open) onClose() }}
      onClick={(event) => { if (event.target === dialog.current) {
        const bounds = dialog.current.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.current.close()
      } }}>
      <button type="button" className="site-close" aria-label="關閉" onClick={() => dialog.current.close()}><X size={18} /></button>
      <time dateTime={card.date}>{card.date.replaceAll('-', '.')}</time>
      <h2 id="wisdom-dialog-title">今日慧語</h2>
      <p>《{title}》</p>
      {detail ? <>
        <div className="wisdom-field"><h3>經文</h3><blockquote>{detail.quote}</blockquote></div>
        <div className="wisdom-field"><h3>白話</h3><p>{detail.plain}</p></div>
        {detail.reflection && <div className="wisdom-field"><h3>觀照</h3><p>{detail.reflection}</p></div>}
      </> : failed ? <p role="status">這張卡片暫時無法載入。 <button type="button" onClick={() => {
        setFailed(false); setAttempt((n) => n + 1)
      }}>再試一次</button></p> : <p role="status">正在載入全文…</p>}
    </dialog>
  )
}

export default function DailyWisdom({ feed, bookId, title, locale }) {
  const rail = useRef(null)
  const [position, setPosition] = useState({ start: true, end: false })
  const [selected, select] = useState(null)
  function measure() {
    const el = rail.current
    if (!el) return
    const start = el.scrollLeft <= 6
    const remaining = el.scrollWidth - el.clientWidth - el.scrollLeft
    const end = remaining <= 6
    setPosition((prev) => prev.start === start && prev.end === end ? prev : { start, end })
  }
  useEffect(() => {
    if (!rail.current) return
    const observer = new ResizeObserver(measure)
    observer.observe(rail.current)
    measure()
    return () => observer.disconnect()
  }, [feed.items.length])
  const { nextCursor, loading, error, more } = feed
  useEffect(() => {
    const lastCard = rail.current?.lastElementChild
    if (!lastCard || !nextCursor || loading || error) return
    // Three cards can fit across a desktop. Preload another batch when the
    // last card is visible, even before the rail has any horizontal overflow.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= 0.5) void more()
    }, { threshold: 0.5 })
    observer.observe(lastCard)
    return () => observer.disconnect()
  }, [nextCursor, loading, error, more])
  if (!feed.items.length) return null
  function step(direction) {
    const el = rail.current
    if (!el) return
    const first = el.children[0]
    const width = (el.children[1]?.offsetLeft ?? first.offsetLeft + first.offsetWidth) - first.offsetLeft
    el.scrollBy({ left: width * direction, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }
  async function next() {
    if (position.end && feed.nextCursor) {
      if (await feed.more()) requestAnimationFrame(() => step(1))
    } else step(1)
  }
  return (
    <section id="daily-wisdom" aria-labelledby="wisdom-heading">
      <div className="wisdom-heading"><h2 id="wisdom-heading">今日慧語</h2>
        {Number.isInteger(feed.total) && <span className="wisdom-count">{feed.total} 則</span>}
        {(feed.items.length > 1 || feed.nextCursor) && <div className="wisdom-arrows">
          <button type="button" aria-label="上一張慧語" disabled={position.start} onClick={() => step(-1)}><ChevronLeft size={18} /></button>
          <button type="button" aria-label="下一張慧語" disabled={position.end && (!feed.nextCursor || feed.loading)} onClick={next}><ChevronRight size={18} /></button>
        </div>}
      </div>
      <ul ref={rail} className="wisdom-rail" onScroll={measure}>
        {feed.items.map((card) => <li key={card.id}><button type="button" className="wisdom-card" aria-haspopup="dialog" onClick={() => select(card)}>
          <time dateTime={card.date}>{card.date.replaceAll('-', '.')}</time>
          <strong>{card.quote}</strong><span>{card.plain}</span>
          <span className="wisdom-open">展開慧語 <ArrowRight size={15} /></span>
        </button></li>)}
      </ul>
      {feed.loading && <p role="status">正在載入更多慧語…</p>}
      {feed.error && <p role="status">其他慧語暫時無法載入。 <button type="button" onClick={feed.more}>再試一次</button></p>}
      {selected && <CardDialog card={selected} bookId={bookId} title={title} locale={locale} onClose={() => select(null)} />}
    </section>
  )
}
