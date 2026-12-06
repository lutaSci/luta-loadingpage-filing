import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  ChevronDown,
  ExternalLink,
  Headphones,
  Languages,
  List,
  Minus,
  Pause,
  Plus,
} from 'lucide-react'
import { trackReaderUse } from '../lib/analytics.js'
import { Daylight } from './SiteFrame.jsx'
import ReadingAudio from './ReadingAudio.jsx'
import PassageTools from './PassageTools.jsx'
import DailyWisdom from './DailyWisdom.jsx'
import { useBookCards } from './useBookCards.js'
import {
  bookSchema,
  libraryPath,
  readProgress,
  quoteId,
  readSize,
  readScript,
  textSource,
  writeProgress,
  writeSize,
  writeScript,
} from './edition.js'
import './reading.css'

const sizes = [0.88, 1, 1.12, 1.27, 1.44]

function positionInBook(sutra, id) {
  for (const p of sutra.paragraphs) {
    if (id === p.id) return { p }
    const i = p.phrases.findIndex((_, i) => quoteId(p, i) === id)
    if (i >= 0) return { p, i }
  }
  return null
}

function useReadingPosition(sutra, setPicked, setCurrent) {
  useEffect(() => {
    let frame = 0
    let saveEnabled = false
    function restore() {
      cancelAnimationFrame(frame)
      saveEnabled = false
      const hash = window.location.hash.slice(1)
      const id = hash || readProgress(sutra)
      const target = id && document.getElementById(id)
      const found = id && positionInBook(sutra, id)
      if (found) {
        if (!hash) trackReaderUse('local_restored', sutra.id)
        setCurrent(found.p.id)
        writeProgress(sutra, found.p.id)
        setPicked(found.i === undefined ? null : { p: found.p, i: found.i })
      } else {
        setPicked(null)
        if (hash === 'text') {
          writeProgress(sutra, sutra.paragraphs[0].id)
          setCurrent(sutra.paragraphs[0].id)
        }
      }
      if (target) {
        const details = target.closest('details')
        if (details) details.open = true
        target.scrollIntoView({ block: 'start', behavior: 'instant' })
      }
      frame = requestAnimationFrame(() => {
        frame = 0
        saveEnabled = true
      })
    }
    const sections = Array.from(document.querySelectorAll('[data-sutra-paragraph]'))
    const update = () => {
      frame = 0
      if (!saveEnabled || !sections.length) return
      const y = Math.min(innerHeight * 0.41, 320)
      const last = sections[sections.length - 1].getBoundingClientRect()
      if (sections[0].getBoundingClientRect().top > y || last.bottom < 0) return
      let id = sections[0].id
      for (const el of sections) {
        if (el.getBoundingClientRect().top > y) break
        id = el.id
      }
      writeProgress(sutra, id)
      setCurrent(id)
    }
    const schedule = () => {
      if (saveEnabled && !frame) frame = requestAnimationFrame(update)
    }
    const init = requestAnimationFrame(restore)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('hashchange', restore)
    const flush = () => {
      if (frame && saveEnabled) update()
    }
    window.addEventListener('pagehide', flush)
    return () => {
      cancelAnimationFrame(init)
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('hashchange', restore)
      window.removeEventListener('pagehide', flush)
    }
  }, [sutra, setPicked, setCurrent])
}

function ScriptureParagraph({ paragraph, selected, choose, simplified }) {
  const [cursor, setCursor] = useState(0)
  const handleKey = (event, index) => {
    if (event.key === 'Tab' && !event.shiftKey && selected === index) {
      event.preventDefault()
      document.querySelector('#passage-actions button')?.focus()
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      choose(paragraph, index)
      return
    }
    const next = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: paragraph.phrases.length - 1,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const bounded = Math.min(paragraph.phrases.length - 1, Math.max(0, next))
    document.getElementById(quoteId(paragraph, bounded))?.focus()
  }
  return (
    <p>
      {paragraph.phrases.map((phrase, index) => (
        <span
          key={phrase.line + '-' + index}
          id={quoteId(paragraph, index)}
          role="button"
          tabIndex={index === cursor ? 0 : -1}
          aria-pressed={selected === index}
          aria-controls={selected === index ? 'passage-actions' : undefined}
          onFocus={() => setCursor(index)}
          onClick={() => choose(paragraph, index)}
          onKeyDown={(event) => handleKey(event, index)}
        >
          {simplified?.[index] || phrase.text}
        </span>
      ))}
    </p>
  )
}

function Contents({ outline, active, onNavigate }) {
  return (
    <nav aria-label="本頁目錄" className="reader-links">
      {outline.map(([id, title]) => (
        <a
          key={id}
          href={'#' + id}
          aria-current={id === active ? 'location' : undefined}
          onClick={onNavigate}
        >
          {title}
        </a>
      ))}
    </nav>
  )
}

function ReaderToolbar({ children }) {
  const slotRef = useRef(null)
  useLayoutEffect(() => {
    const slot = slotRef.current
    const bar = slot.firstElementChild
    const page = slot.closest('.reader-page')
    const header = document.querySelector('.site-header')
    let top = 0
    let frame = 0

    function position() {
      frame = 0
      slot.toggleAttribute('data-docked', slot.getBoundingClientRect().top <= top)
    }
    function measure() {
      const bounds = slot.getBoundingClientRect()
      top = header.getBoundingClientRect().bottom + 8
      slot.style.setProperty('--toolbar-left', bounds.left + 'px')
      slot.style.setProperty('--toolbar-width', bounds.width + 'px')
      slot.style.setProperty('--toolbar-top', top + 'px')
      const height = bar.getBoundingClientRect().height
      slot.style.setProperty('--toolbar-height', height + 'px')
      page.style.setProperty('--reader-clearance', top + height + 12 + 'px')
      position()
    }
    function onScroll() {
      if (!frame) frame = requestAnimationFrame(position)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(header)
    observer.observe(slot)
    observer.observe(bar)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <div className="reader-toolbar-slot" ref={slotRef}>
      <div className="reader-toolbar" role="group" aria-label="閱讀工具">
        {children}
      </div>
    </div>
  )
}

function ReaderTools({ outline, size, changeSize, active, children }) {
  const [tool, setTool] = useState('')
  const el = useRef(null)
  useEffect(() => {
    if (!tool) return
    const escape = (e) => {
      if (e.key === 'Escape') {
        el.current?.querySelector('[aria-expanded="true"]')?.focus()
        setTool('')
      }
    }
    const dismiss = (e) => {
      if (!el.current?.contains(e.target)) setTool('')
    }
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', dismiss)
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', dismiss)
    }
  }, [tool])
  return (
    <div className="reader-tools" ref={el}>
      <button
        className="reader-toc-switch"
        aria-expanded={tool === 'contents'}
        onClick={() => setTool(tool === 'contents' ? '' : 'contents')}
      >
        <List size={16} />
        目錄
      </button>
      {children}
      <button aria-expanded={tool === 'size'} onClick={() => setTool(tool === 'size' ? '' : 'size')}>
        字級
        <ChevronDown size={14} />
      </button>
      {tool === 'contents' && (
        <div className="reader-popover">
          <Contents outline={outline} active={active} onNavigate={() => setTool('')} />
        </div>
      )}
      {tool === 'size' && (
        <div className="reader-popover size-popover">
          <button aria-label="縮小字級" disabled={size === 0} onClick={() => changeSize(size - 1)}>
            <Minus size={16} />
          </button>
          <output>{['小', '標準', '大', '特大', '最大'][size]}</output>
          <button
            aria-label="放大字級"
            disabled={size === sizes.length - 1}
            onClick={() => changeSize(size + 1)}
          >
            <Plus size={16} />
          </button>
        </div>
      )}
    </div>
  )
}

export default function Reader({ edition: sutra, Notes, initialCards }) {
  const [size, setSize] = useState(1)
  const [script, setScript] = useState('hant')
  const [showPlain, setShowPlain] = useState(false)
  const audio = useRef(null)
  const [listening, setListening] = useState(null)
  const [picked, setPicked] = useState(null)
  const [current, setCurrent] = useState(sutra.paragraphs[0].id)
  const [section, setSection] = useState('text')
  const { resources } = sutra
  const materials = resources?.paragraphs
  const canListen = Boolean(resources?.audio?.src && resources.audio.duration)
  const fullAudio = canListen && sutra.paragraphs.every((p) => materials?.[p.id]?.audio)
  const hasPlain = sutra.paragraphs.some((p) => materials?.[p.id]?.plain?.[script])
  const simplified = script === 'hans' && resources?.simplified
  const lang = simplified ? 'zh-Hans' : 'zh-Hant'
  const cardLocale = simplified ? 'zh-CN' : 'zh-TW'
  const cards = useBookCards(sutra.catalogUUID, cardLocale, initialCards)
  const hasCards = cards.items.length > 0
  const outline = useMemo(() => hasCards
    ? [sutra.outline[0], ['daily-wisdom', '今日慧語'], ...sutra.outline.slice(1)]
    : sutra.outline, [sutra, hasCards])
  useEffect(() => {
    setSize(readSize())
    if (resources?.simplified) setScript(readScript())
  }, [resources])
  useReadingPosition(sutra, setPicked, setCurrent)
  useEffect(() => {
    const sections = outline.map(([id]) => document.getElementById(id))
    let timer = 0
    const update = () => {
      timer = 0
      let active = 'text'
      for (const s of sections) if (s?.getBoundingClientRect().top < innerHeight * 0.45) active = s.id
      setSection(active)
    }
    const scroll = () => {
      if (!timer) timer = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', scroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', scroll)
      cancelAnimationFrame(timer)
    }
  }, [outline])
  const choose = (p, i) => {
    if (window.getSelection()?.toString()) return
    const selected = picked?.p.id === p.id && picked.i === i
    setPicked(selected ? null : { p, i })
    setCurrent(p.id)
    writeProgress(sutra, p.id)
  }
  return (
    <article className="reader-page">
      <div className="reader-lead">
        <Daylight />
        <div className="reader-heading">
          <a href={libraryPath} className="site-chip">
            閱讀專區
          </a>
          <h1 lang={lang}>{simplified?.title || sutra.title}</h1>
          <p>
            {simplified?.translator || sutra.translator} <span>·</span>{' '}
            <a href={textSource(sutra.titleLine, sutra)}>
              CBETA {sutra.id}
              <ExternalLink size={13} />
            </a>
          </p>
        </div>
        <div className="reader-window">
          <aside className="reader-aside">
            <div>
              <span>本頁目錄</span>
              <Contents outline={outline} active={section} />
            </div>
          </aside>
          <div className="reader-body">
            <ReaderToolbar>
              <span className="reader-caption">
                <BookOpen size={15} />
                經文
              </span>
              <ReaderTools
                outline={outline}
                active={section}
                size={size}
                changeSize={(s) => {
                  setSize(s)
                  writeSize(s)
                }}
              >
                {fullAudio && (
                  <button
                    id="listen"
                    aria-label={listening?.scope === 'all' ? '暫停全文' : '聽全文'}
                    aria-pressed={listening?.scope === 'all'}
                    onClick={() => audio.current.toggle('all')}
                  >
                    {listening?.scope === 'all' ? <Pause size={15} /> : <Headphones size={15} />}
                    {listening?.scope === 'all' ? '暫停' : '聽'}
                  </button>
                )}
                {hasPlain && (
                  <button
                    aria-pressed={showPlain}
                    onClick={() => {
                      if (!showPlain) trackReaderUse('plain_opened', sutra.id)
                      setShowPlain(!showPlain)
                    }}
                  >
                    白話
                  </button>
                )}
                {resources?.simplified && (
                  <button
                    aria-label={simplified ? '切換為繁體' : '切換為簡體'}
                    onClick={() => {
                      const next = simplified ? 'hant' : 'hans'
                      setScript(next)
                      writeScript(next)
                    }}
                  >
                    <Languages size={15} />
                    {simplified ? '繁體' : '簡體'}
                  </button>
                )}
              </ReaderTools>
            </ReaderToolbar>
            <div className="sutra-text" id="text" lang={lang} style={{ '--reader-scale': sizes[size] }}>
              {sutra.paragraphs.map((p) => (
                <div
                  id={p.id}
                  data-sutra-paragraph=""
                  data-current={current === p.id || undefined}
                  data-playing={listening?.paragraph === p.id || undefined}
                  key={p.id}
                >
                  <ScriptureParagraph
                    paragraph={p}
                    simplified={simplified && materials?.[p.id]?.simplified}
                    selected={picked?.p.id === p.id ? picked.i : null}
                    choose={choose}
                  />
                  {materials?.[p.id]?.plain?.[script] && (
                    <p className="plain-text" hidden={!showPlain}>
                      <small>{simplified ? '汝塔白话' : '汝塔白話'}</small>
                      {materials[p.id].plain[script]}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {picked && (
        <PassageTools
          key={quoteId(picked.p, picked.i)}
          edition={sutra}
          picked={picked}
          script={script}
          playing={listening?.scope === picked.p.id}
          play={
            canListen && materials?.[picked.p.id]?.audio ? () => audio.current.toggle(picked.p.id) : null
          }
          close={setPicked}
        />
      )}
      {canListen && (
        <ReadingAudio
          ref={audio}
          edition={sutra}
          onProgress={(next) => {
            setListening((prev) =>
              prev?.scope === next?.scope && prev?.paragraph === next?.paragraph ? prev : next
            )
          }}
        />
      )}
      <div className="book-notes">
        <DailyWisdom key={cardLocale} feed={cards} bookId={sutra.catalogUUID} title={sutra.title} locale={cardLocale} />
        {Notes && <Notes simplified={simplified} />}
      </div>
      <script type="application/ld+json">
        {JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: '閱讀專區',
              item: 'https://lutaai.com' + libraryPath,
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: sutra.title,
              item: 'https://lutaai.com' + sutra.path,
            },
          ],
        })}
      </script>
      <script type="application/ld+json">{JSON.stringify(bookSchema(sutra))}</script>
    </article>
  )
}
