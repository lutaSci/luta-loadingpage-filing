import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUpRight, Headphones, X } from 'lucide-react'
import { FOOTER_SOCIAL_CHANNELS } from '../content/footerSocialChannels.js'
import CatalogCover from './CatalogCover.jsx'
import { readingEntryTitle } from './editionShared.js'
import { LanguageLinks } from './SiteFrame.jsx'
import { useReadings, useSite } from './SiteContext.js'
import './home-entries.css'

function OpenBook() {
  return (
    <svg viewBox="0 0 36 32" className="reading-mark" aria-hidden="true" width="32" height="30"
      fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round">
      <path fill="#e0f2e9" d="M2 9c5-.6 11 .3 16 4 4.1-3.4 10.8-4.8 16-4v17c-5.6-.9-11.5.4-16 3-4.5-2.6-10-4-16-3z" />
      <path d="M18 29V13M6 5.4c4.4.2 7.7 1.6 11.9 4.5M30 5.4c-4.4.2-7.7 1.6-11.9 4.5" />
      <path className="gilt" d="M17.9 10c1.7-3.8 4.5-6.3 7.7-7.8" stroke="#c49648" strokeWidth="1.6" />
      <path className="leaf-shadow" stroke="none" fill="#006744" opacity="0" />
      <path className="leaf" strokeWidth="1.3" fill="#fffff6" opacity="0" />
    </svg>
  )
}

export function ReadingEntry() {
  const { tx, motion } = useSite()
  const entry = useRef(null)
  const timer = useRef(0)
  const frame = useRef(0)
  const turn = useCallback(() => {
    clearTimeout(timer.current)
    if (!motion || frame.current || !entry.current) return
    const link = entry.current
    const leaf = link.querySelector('.leaf')
    const shade = link.querySelector('.leaf-shadow')
    const start = performance.now()
    link.classList.add('turning')
    // The free corner rises ahead of the trailing edge as the page turns.
    function paint(now) {
      const q = Math.min(1, Math.max(0, (now - start) / 940))
      const angle = Math.PI * q * q * (3 - 2 * q)
      const rise = Math.sin(angle)
      const bend = Math.cos(angle)
      const x = 18 + 15 * bend
      const foot = 18 + 15 * Math.cos(angle - 0.29 * rise)
      const side = 18 + 9 * bend - 3.1 * rise
      leaf.setAttribute('d', `M18 13 Q${side} ${7 - 7 * rise} ${x} ${9 - 7 * rise}
        Q${x + rise} ${18 - 5 * rise} ${foot} ${26 - 6 * rise} Q${side + 2 * rise} ${25 - 6 * rise} 18 29Z`)
      leaf.setAttribute('fill', bend > 0 ? '#fffef6' : '#f1fbf3')
      leaf.setAttribute('opacity', Math.min(1, q * 9, (1 - q) * 8))
      shade.setAttribute('d', `M18 13 Q${18 + 9 * bend} 8 ${x} 9V26 Q${18 + 10 * bend} 25 18 29Z`)
      shade.setAttribute('opacity', rise * 0.18)
      frame.current = q < 1 ? requestAnimationFrame(paint) : 0
      if (q === 1) link.classList.remove('turning')
    }
    frame.current = requestAnimationFrame(paint)
  }, [motion])

  useEffect(() => {
    if (!motion) return
    const link = entry.current
    timer.current = setTimeout(turn, 1320)
    return () => {
      clearTimeout(timer.current)
      cancelAnimationFrame(frame.current)
      frame.current = 0
      link.classList.remove('turning')
      link.querySelectorAll('.leaf, .leaf-shadow').forEach(path => path.setAttribute('opacity', 0))
    }
  }, [motion, turn])

  return (
    <nav className="home-languages" aria-label={tx('開始讀經及切換語言', '开始读经及切换语言')}>
      <a href="#reading-directory" className="read-now" ref={entry} onFocus={turn} onPointerDown={turn}
        onPointerEnter={e => { if (e.pointerType === 'mouse') turn() }}>
        <OpenBook />
        <span>{tx('開始讀經', '开始读经')}</span>
        <ArrowDown className="entry-down" size={20} strokeWidth={1.8} />
      </a>
      <span className="mobile-language"><LanguageLinks /></span>
    </nav>
  )
}

// The public directory omits audio URLs. Resolve the two featured recordings
// from the same published revision as the reader, only after a tap.
const picks = [
  ['heart-sutra', '全文七段，朗讀約一分半。', '全文七段，朗读约一分半。', true],
  ['diamond-sutra', '逐段對照白話，或聽全文。', '逐段对照白话，或听全文。', true],
  ['great-compassion-dharani', '閱讀完整咒文，核對出處。', '阅读完整咒文，核对出处。'],
]

export function InlinePlayer({ path, title, close }) {
  const { loadEdition } = useReadings()
  const { tx } = useSite()
  const ref = useRef(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const player = ref.current
    let cancelled = false
    loadEdition(path).then(book => {
      if (cancelled) return
      const audio = book?.resources?.audio
      if (!audio?.src || !(audio.duration > 0)) return setError(true)
      player.src = audio.src
      // Browsers may require a second tap after an asynchronous lookup.
      player.play().catch(e => {
        if (!cancelled && e.name === 'NotSupportedError') setError(true)
      })
    }).catch(() => { if (!cancelled) setError(true) })
    return () => {
      cancelled = true
      player.pause()
    }
  }, [path, loadEdition])
  return (
    <div className="recording" role="group" aria-label={tx('聆聽', '聆听') + title}>
      {error ? (
        <a href={path + '#listen'}>{tx('前往原文頁聆聽', '前往原文页聆听')} <ArrowUpRight size={16} /></a>
      ) : (
        <audio controls playsInline ref={ref} preload="none" aria-label={title} onError={() => setError(true)} />
      )}
      <button type="button" onClick={close} aria-label={tx('關閉播放器', '关闭播放器')}><X size={17} /></button>
    </div>
  )
}

export function ReadingDirectory({ playing, setPlaying }) {
  const { tx, locale, libraryPath } = useSite()
  const { editions } = useReadings()
  return (
    <section id="reading-directory" className="home-directory" tabIndex={-1} aria-labelledby="directory-title">
      <div className="rowhead">
        <h2 id="directory-title">{tx('精選經咒', '精选经咒')}</h2>
        <a href={libraryPath}>{tx('全部經典', '全部经典')}<ArrowRight size={18} /></a>
      </div>
      <ul>
        {picks.map(([slug, tw, cn, recording]) => {
          const book = editions.find(item => item.path === libraryPath + '/' + slug)
          if (!book) return null
          const title = readingEntryTitle(book)
          const audio = book.resources?.audio
          const canListen = recording && (audio === undefined || (audio?.duration > 0 && audio.src))
          const selected = playing === slug
          return (
            <li key={slug} id={'book-' + slug}>
              <div className="volume">
                <CatalogCover loading="eager" edition={book} simplified={locale === 'zh-cn'} />
                <div className="detail">
                  <h3><a href={book.path}>{title}</a></h3>
                  <p>{tx(tw, cn)}</p>
                  <div className="reading-links">
                    <a href={book.path} aria-label={tx('閱讀原文', '阅读原文') + title}>
                      {tx('閱讀原文', '阅读原文')}<ArrowUpRight size={16} />
                    </a>
                    {canListen && (
                      <button type="button" className="listen" aria-expanded={selected}
                        aria-label={(selected ? tx('關閉聆聽', '关闭聆听') : tx('聆聽', '聆听')) + title}
                        onClick={() => setPlaying(selected ? null : slug)}>
                        <Headphones size={16} />{selected ? '收起' : tx('聆聽', '聆听')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {selected && canListen && <InlinePlayer path={book.path} title={title} close={() => setPlaying(null)} />}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const groups = ['facebook', 'whatsapp'].map(id => FOOTER_SOCIAL_CHANNELS.find(channel => channel.id === id))

export function Community() {
  const { tx } = useSite()
  return (
    <section className="join" id="community" aria-labelledby="join-label">
      <h2 id="join-label">{tx('加入讀經社群', '加入读经社群')}</h2>
      <div>
        {groups.map(({ id, name, group }) => (
          <a href={group} target="_blank" rel="noreferrer" key={id}>
            {name} {id === 'facebook' ? tx('社團', '社团') : tx('群組', '群组')}<ArrowUpRight size={17} />
          </a>
        ))}
      </div>
    </section>
  )
}
