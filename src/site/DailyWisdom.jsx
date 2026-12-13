import { useSite } from './SiteContext.js'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { fetchEditionCards } from './reflectionArchive.js'

function CardDialog({ card, edition, locale, onClose }) {
  const { tx } = useSite()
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
    fetchEditionCards(edition, { cardId: card.id, locale, signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setDetail(result)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [edition, card.id, locale, attempt])
  return (
    <dialog className="site-modal wisdom-dialog" ref={dialog} aria-labelledby="wisdom-dialog-title"
      onClose={(event) => { if (!event.currentTarget.open) onClose() }}
      onClick={(event) => { if (event.target === dialog.current) {
        const bounds = dialog.current.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.current.close()
      } }}>
      <button type="button" className="site-close" aria-label={tx('關閉', '关闭')} onClick={() => dialog.current.close()}><X size={18} /></button>
      <time dateTime={card.date}>{card.date.replaceAll('-', '.')}</time>
      <h2 id="wisdom-dialog-title">{tx('今日慧語', '今日慧语')}</h2>
      <p>{edition.motherTitle && edition.contentKind !== 'dharani' ? '〈' + edition.title + '〉' : '《' + edition.title + '》'}</p>
      {detail ? <>
        <div className="wisdom-field"><h3>{tx('經文', '经文')}</h3><blockquote>{detail.quote}</blockquote>
          {detail.presentation?.fields?.quote?.source && <a className="text-link" href={detail.presentation.fields.quote.source}>{tx('核對 CBETA 引文', '核对 CBETA 引文')}</a>}
          {detail.presentation?.fields?.quote?.method === 'script_transcription' && <small>{tx('引文依原卡字形轉寫', '引文依原卡字形转写')}</small>}
        </div>
        <div className="wisdom-field"><h3>{tx('白話', '白话')}</h3><p>{detail.plain}</p></div>
        {detail.reflection && <div className="wisdom-field"><h3>{tx('觀照', '观照')}</h3><p>{detail.reflection}</p></div>}
      </> : failed ? <p role="status">{tx('這張卡片暫時無法載入。 ', '这张卡片暂时无法加载。 ')}<button type="button" onClick={() => {
        setFailed(false); setAttempt((n) => n + 1)
      }}>{tx('再試一次', '再试一次')}</button></p> : <p role="status">{tx('正在載入全文…', '正在加载全文…')}</p>}
    </dialog>
  )
}

export default function DailyWisdom({ feed, edition, locale }) {
  const { tx } = useSite()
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
      <div className="wisdom-heading"><h2 id="wisdom-heading">{tx('今日慧語', '今日慧语')}</h2>
        {Number.isInteger(feed.total) && <span className="wisdom-count">{feed.total}{tx(' 則', ' 则')}</span>}
        {(feed.items.length > 1 || feed.nextCursor) && <div className="wisdom-arrows">
          <button type="button" aria-label={tx('上一張慧語', '上一张慧语')} disabled={position.start} onClick={() => step(-1)}><ChevronLeft size={18} /></button>
          <button type="button" aria-label={tx('下一張慧語', '下一张慧语')} disabled={position.end && (!feed.nextCursor || feed.loading)} onClick={next}><ChevronRight size={18} /></button>
        </div>}
      </div>
      <ul ref={rail} className="wisdom-rail" onScroll={measure}>
        {feed.items.map((card) => <li key={card.id}><button type="button" className="wisdom-card" aria-haspopup="dialog" onClick={() => select(card)}>
          <time dateTime={card.date}>{card.date.replaceAll('-', '.')}</time>
          <strong>{card.quote}</strong><span>{card.plain}</span>
          <span className="wisdom-open">{tx('展開慧語 ', '展开慧语 ')}<ArrowRight size={15} /></span>
        </button></li>)}
      </ul>
      {feed.loading && <p role="status">{tx('正在載入更多慧語…', '正在加载更多慧语…')}</p>}
      {feed.error && <p role="status">{tx('其他慧語暫時無法載入。 ', '其他慧语暂时无法加载。 ')}<button type="button" onClick={feed.more}>{tx('再試一次', '再试一次')}</button></p>}
      {selected && <CardDialog card={selected} edition={edition} locale={locale} onClose={() => select(null)} />}
    </section>
  )
}
