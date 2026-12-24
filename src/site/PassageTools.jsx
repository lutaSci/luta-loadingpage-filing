import { useSite } from './SiteContext.js'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  BookOpen,
  ExternalLink,
  Headphones,
  Link,
  MessageCircle,
  MoreHorizontal,
  NotebookPen,
  Pause,
  X,
} from 'lucide-react'
import { trackReaderUse } from '../lib/analytics.js'
import { ActionLink } from './SiteFrame.jsx'
import { quoteId, textSource } from './editionShared.js'

// Inline phrases may wrap. Float above the first visible line, or below the last
// when the navigation or reading controls occupy the space above it.
function usePassageAnchor(id, endId, menu) {
  useLayoutEffect(() => {
    const el = menu.current
    const anchor = document.getElementById(id)
    const selection = document.createRange()
    selection.setStartBefore(anchor)
    selection.setEndAfter(document.getElementById(endId))
    const toolbar = anchor.closest('.reader-body').querySelector('.reader-toolbar')
    const viewport = window.visualViewport
    const position = () => {
      const gap = 10
      const left = (viewport?.offsetLeft || 0) + gap
      const right = left + (viewport?.width || document.documentElement.clientWidth) - gap * 2
      const start = viewport?.offsetTop || 0
      const top =
        Math.max(
          start,
          document.querySelector('.site-header').getBoundingClientRect().bottom,
          toolbar.getBoundingClientRect().bottom
        ) + gap
      const bottom =
        Math.min(
          start + (viewport?.height || innerHeight),
          document.querySelector('.reading-player')?.getBoundingClientRect().top ?? Infinity
        ) - gap
      const lines = Array.from(selection.getClientRects()).filter((r) => r.bottom > top && r.top < bottom)
      el.hidden = !lines.length
      if (!lines.length) return
      el.style.maxWidth = Math.min(510, right - left) + 'px'
      const above = lines[0].top - gap - top
      const below = bottom - lines.at(-1).bottom - gap
      const up = above >= el.scrollHeight + 2 || above > below
      const line = up ? lines[0] : lines.at(-1)
      el.style.maxHeight = Math.max(64, up ? above : below) + 'px'
      const x = (line.left + line.right - el.offsetWidth) / 2
      const y = up ? line.top - gap - el.offsetHeight : line.bottom + gap
      el.style.left = Math.max(left, Math.min(x, right - el.offsetWidth)) + 'px'
      el.style.top = Math.max(top, Math.min(y, bottom - el.offsetHeight)) + 'px'
    }
    position()
    let frame
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(position)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(el)
    observer.observe(anchor.parentElement)
    window.addEventListener('resize', schedule)
    window.addEventListener('scroll', schedule, { passive: true })
    viewport?.addEventListener('resize', schedule)
    viewport?.addEventListener('scroll', schedule)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule)
      viewport?.removeEventListener('resize', schedule)
      viewport?.removeEventListener('scroll', schedule)
    }
  }, [id, endId, menu])
}

export default function PassageTools({ edition, picked, close, script, play, playing }) {
  const { tx } = useSite()
  const [detail, setDetail] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const menu = useRef(null)
  const { p, i } = picked
  const id = quoteId(p, i)
  const phrase = p.phrases[i]
  const source = edition.sourceParts?.find(part => part.teiId === phrase.teiId) || edition
  const material = edition.resources?.paragraphs?.[p.id]
  const plain = material?.plain?.[script]
  const quote = picked.quote || (script === 'hans' && material?.simplified?.[i]) || phrase.text
  const lang = script === 'hans' ? 'zh-Hans' : 'zh-Hant'
  usePassageAnchor(id, picked.lastId || id, menu)

  useEffect(() => {
    function dismiss(e) {
      if (e.target.closest('.passage-actions, .sutra-text [role="button"], .script-switch, .site-modal')) return
      close(null)
    }
    function escape(e) {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      document.getElementById(id)?.focus({ preventScroll: true })
      close(null)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [close, id])

  const show = (target, action) => {
    if (detail !== target && action) trackReaderUse(action, edition.id)
    setDetail(detail === target ? '' : target)
    setCopyStatus('')
  }
  const share = async () => {
    const url = new URL(edition.path, location.origin)
    url.hash = picked.anchor || id
    try {
      await navigator.clipboard.writeText(url.href)
      trackReaderUse('quote_link_copied', edition.id)
      setCopyStatus(tx('已複製經句連結', '已复制经句链接'))
    } catch {
      setCopyStatus(url.href)
    }
  }
  const deselect = () => {
    document.getElementById(id)?.focus({ preventScroll: true })
    close(null)
  }
  return (
    <div
      className="passage-actions"
      ref={menu}
      id="passage-actions"
      role="group"
      aria-label={tx('經句操作', '经句操作')}
      onKeyDown={(e) => {
        if (e.key === 'Tab' && e.shiftKey && e.target === menu.current.querySelector('button')) {
          e.preventDefault()
          document.getElementById(id)?.focus()
        }
      }}
    >
      <div className="passage-row">
        <button
          aria-label={tx('查看出處', '查看出处')}
          onClick={() => show('source', 'source_opened')}
          aria-expanded={detail === 'source'}
        >
          <BookOpen size={15} />
          <span>
            <span className="passage-long">查看</span>{tx('出處', '出处')}</span>
        </button>
        {plain && (
          <button
            aria-label={tx('本段白話', '本段白话')}
            onClick={() => show('plain', 'plain_opened')}
            aria-expanded={detail === 'plain'}
          >
            <span>
              <span className="passage-long">本段</span>{tx('白話', '白话')}</span>
          </button>
        )}
        {play && (
          <button
            aria-label={playing ? tx('暫停本段', '暂停本段') : tx('聽這段', '听这段')}
            onClick={() => {
              play()
              deselect()
            }}
          >
            {playing ? <Pause size={15} /> : <Headphones size={15} />}
            {playing ? (
              tx('暫停', '暂停')
            ) : (
              <span>{tx('聽', '听')}<span className="passage-long">{tx('這段', '这段')}</span>
              </span>
            )}
          </button>
        )}
        <ActionLink className="passage-link" intent="ask" quote={quote} quoteLang={lang}>
          <MessageCircle size={15} />{tx('在 App 問塔寶', '在 App 问塔宝')}</ActionLink>
        <button onClick={() => show('more')} aria-expanded={detail === 'more'} aria-label={tx('更多選句操作', '更多选句操作')}>
          <MoreHorizontal size={17} />
        </button>
        <button onClick={deselect} aria-label={tx('取消選句', '取消选句')}>
          <X size={16} />
        </button>
      </div>
      {detail === 'plain' && (
        <div className="passage-plain">
          <small>{tx('本段白話 · 汝塔', '本段白话 · 汝塔')}</small>
          <p lang={lang}>{plain}</p>
        </div>
      )}
      {detail === 'source' && (
        <p className="passage-source">
          {source.translator} · {source.volumeLabel} · {source.id}{' '}
          <a href={textSource(phrase.line, source)} target="_blank" rel="noreferrer">
            CBETA {phrase.line} <ExternalLink size={13} />
          </a>
        </p>
      )}
      {detail === 'more' && (
        <>
          <div className="passage-row secondary">
            <button onClick={share}>
              <Link size={15} />{tx('複製經句連結', '复制经句链接')}</button>
            <ActionLink intent="notes" quote={quote} quoteLang={lang} className="passage-link">
              <NotebookPen size={15} />{tx('在 App 寫筆記', '在 App 写笔记')}</ActionLink>
          </div>
          {copyStatus && (
            <p className="status" role="status">
              {copyStatus}
            </p>
          )}
        </>
      )}
    </div>
  )
}
