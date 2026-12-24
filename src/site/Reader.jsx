import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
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
import { saveLanguagePreference } from '../lib/languagePreference.js'
import { keepReloadedQuoteVisible } from './citationReload.js'
import { useSite } from './SiteContext.js'
import { Daylight } from './SiteFrame.jsx'
import ReadingAudio from './ReadingAudio.jsx'
import PassageTools from './PassageTools.jsx'
import DailyWisdom from './DailyWisdom.jsx'
import { useBookCards } from './useBookCards.js'
import {
  readingPathFor,
  readProgress,
  quoteId,
  readSize,
  textSource,
  writeProgress,
  writeSize,
} from './editionShared.js'
import { PlainIntro } from './PlainReading.jsx'
import { citationRanges, citesEditionTitle } from './citationRanges.js'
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

function useReadingPosition({ sutra, citations }, setPicked, setCurrent, scriptScrollY) {
  useEffect(() => {
    let frame = 0
    let saveEnabled = false
    function restore() {
      cancelAnimationFrame(frame)
      saveEnabled = false
      const hash = window.location.hash.slice(1)
      const id = hash || readProgress(sutra)
      const citation = citations.find(item => item.anchor === id)
      const target = id && document.getElementById(citation ? quoteId(citation.p, citation.i) : id)
      const found = citation || (id && positionInBook(sutra, id))
      if (found) {
        if (!hash) trackReaderUse('local_restored', sutra.id)
        setCurrent(found.p.id)
        writeProgress(sutra, found.p.id)
        setPicked(found.i === undefined ? null : found)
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
      // Reflow compensation keeps the same line on screen. It is not reading progress.
      const compensated = scriptScrollY.current
      scriptScrollY.current = null
      if (compensated !== null && Math.abs(window.scrollY - compensated) < 1) return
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
  }, [sutra, citations, setPicked, setCurrent, scriptScrollY])
}

function ScriptureParagraph({ paragraph, selected, pieces, citations, choose, simplified }) {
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
    <p className={paragraph.kind === 'verse' ? 'verse-text' : undefined}>
      {paragraph.phrases.map((phrase, index) => {
        const id = quoteId(paragraph, index)
        const text = simplified?.[index] || phrase.text
        const piece = pieces?.get(id)
        const partial = piece && (piece.from > 0 || piece.to < text.length)
        return (
          <Fragment key={phrase.line + '-' + index}>
            {citations.filter(citation => citation.i === index).map(citation => (
              <span className="citation-anchor" id={citation.anchor} key={citation.anchor} aria-hidden="true" />
            ))}
            <span
              id={id}
              role="button"
              tabIndex={index === cursor ? 0 : -1}
              aria-pressed={selected === index}
              data-cited={(piece && !partial) || undefined}
              data-partial={partial || undefined}
              aria-controls={selected === index ? 'passage-actions' : undefined}
              onFocus={() => setCursor(index)}
              onClick={() => choose(paragraph, index)}
              onKeyDown={(event) => handleKey(event, index)}
            >
              {partial ? <>{text.slice(0, piece.from)}<span data-cited="true">{text.slice(piece.from, piece.to)}</span>{text.slice(piece.to)}</> : text}
              {phrase.lineBreakAfter && <br />}
            </span>
          </Fragment>
        )
      })}
    </p>
  )
}

function Contents({ outline, active, onNavigate }) {
  const { tx } = useSite()
  return (
    <nav aria-label={tx('本頁目錄', '本页目录')} className="reader-links">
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
  const { tx } = useSite()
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
      <div className="reader-toolbar" role="group" aria-label={tx('閱讀工具', '阅读工具')}>
        {children}
      </div>
    </div>
  )
}

function ReaderTools({ outline, size, changeSize, active, children }) {
  const { tx } = useSite()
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
        <List size={16} />{tx('目錄', '目录')}</button>
      {children}
      <button aria-expanded={tool === 'size'} onClick={() => setTool(tool === 'size' ? '' : 'size')}>{tx('字級', '字号')}<ChevronDown size={14} />
      </button>
      {tool === 'contents' && (
        <div className="reader-popover">
          <Contents outline={outline} active={active} onNavigate={() => setTool('')} />
        </div>
      )}
      {tool === 'size' && (
        <div className="reader-popover size-popover">
          <button aria-label={tx('縮小字級', '缩小字号')} disabled={size === 0} onClick={() => changeSize(size - 1)}>
            <Minus size={16} />
          </button>
          <output>{['小', tx('標準', '标准'), '大', '特大', '最大'][size]}</output>
          <button
            aria-label={tx('放大字級', '放大字号')}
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

// Pin the visible line while different character widths reflow the paragraphs above it.
function visibleReadingAnchor() {
  const body = document.querySelector('.reader-body').getBoundingClientRect()
  const toolbarBottom = document.querySelector('.reader-toolbar').getBoundingClientRect().bottom
  const y = Math.min(innerHeight - 1, Math.max(innerHeight * 0.4, toolbarBottom + 20))
  const x = Math.min(innerWidth - 1, body.left + body.width * 0.35)
  const target = document.elementFromPoint(x, y)?.closest('.sutra-text [id], .book-notes [id]')
  return target ? { target, top: target.getBoundingClientRect().top } : null
}

export default function Reader({ edition: sutra, Notes, initialCards }) {
  const [size, setSize] = useState(1)
  const { tx, locale, libraryPath } = useSite()
  const script = locale === 'zh-cn' ? 'hans' : 'hant'
  const alternate = locale === 'zh-cn' ? 'zh-tw' : 'zh-cn'
  const visibleBeforeSwitch = useRef(null)
  const scriptScrollY = useRef(null)
  useLayoutEffect(() => {
    const anchor = visibleBeforeSwitch.current
    visibleBeforeSwitch.current = null
    if (anchor?.target.isConnected) {
      const shift = anchor.target.getBoundingClientRect().top - anchor.top
      if (Math.abs(shift) > 0.5) {
        window.scrollBy({ top: shift, behavior: 'instant' })
        scriptScrollY.current = window.scrollY
      }
    }
  }, [locale])
  const plainButton = useRef(null)
  const [showPlain, setShowPlain] = useState(false)
  const audio = useRef(null)
  const [listening, setListening] = useState(null)
  const [picked, setPicked] = useState(null)
  const [current, setCurrent] = useState(sutra.paragraphs[0].id)
  const citations = useMemo(() => citationRanges(sutra), [sutra])
  const selection = citations.find(item => item.anchor === picked?.anchor) || picked
  const readingPositionEdition = useRef({ sutra, citations })
  const [section, setSection] = useState('text')
  const { resources } = sutra
  const materials = resources?.paragraphs
  const canListen = Boolean(resources?.audio?.src && resources.audio.duration)
  const annotatedRecording = resources?.audio?.format === 'annotated-full'
  const fullAudio = canListen && (annotatedRecording || sutra.paragraphs.every((p) => materials?.[p.id]?.audio))
  const listenLabel = annotatedRecording ? tx('聽含註朗讀', '听含注朗读') : tx('聽全文', '听全文')
  const hasPlain = sutra.paragraphs.some((p) => materials?.[p.id]?.plain?.[script])
  const simplified = script === 'hans' && resources?.simplified
  const title = simplified?.title || sutra.title
  const citedTitle = sutra.questions?.some(question => citesEditionTitle(sutra, question))
  const lang = simplified ? 'zh-Hans' : 'zh-Hant'
  const cardLocale = simplified ? 'zh-CN' : 'zh-TW'
  const cards = useBookCards(sutra, cardLocale, initialCards)
  const hasCards = cards.items.length > 0
  const outline = useMemo(() => hasCards
    ? sutra.outline.flatMap(entry => entry[0] === 'verse-source'
      ? [['daily-wisdom', tx('今日慧語', '今日慧语')], entry] : [entry])
    : sutra.outline, [sutra, hasCards, tx])
  // Apply the saved font size before the first animation frame restores an anchor.
  useLayoutEffect(() => {
    setSize(readSize())
  }, [])
  useReadingPosition(readingPositionEdition.current, setPicked, setCurrent, scriptScrollY)
  useEffect(keepReloadedQuoteVisible, [])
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
    const selected = picked?.p.id === p.id && picked.i === i && !picked.anchor
    setPicked(selected ? null : { p, i })
    setCurrent(p.id)
    writeProgress(sutra, p.id)
  }
  const inText = section === 'text' || sutra.paragraphs.some(p => p.id === section)
  const readingAnchor = picked ? picked.anchor || quoteId(picked.p, picked.i) : inText ? current : section
  return (
    <article className="reader-page">
      <div className="reader-lead">
        <Daylight />
        <div className="reader-heading">
          <a href={libraryPath} className="site-chip">{tx('閱讀專區', '阅读专区')}</a>
          <h1 id={citedTitle ? 'edition-title' : undefined} lang={lang}>{citedTitle ? <span>{title}</span> : title}</h1>
          {sutra.scopeLabel && <p className="reader-scope">{sutra.scopeLabel}</p>}
          <p>
            {simplified?.translator || sutra.translator} <span>·</span>{' '}
            {sutra.sourceParts ? sutra.sourceParts.map(part => (
              <a key={part.teiId} href={textSource(part.start, part)}>CBETA {part.id} </a>
            )) : <a href={textSource(sutra.titleLine, sutra)}>
              CBETA {sutra.id}
              <ExternalLink size={13} />
            </a>}
          </p>
        </div>
        <div className="reader-window">
          <aside className="reader-aside">
            <div>
              <span>{tx('本頁目錄', '本页目录')}</span>
              <Contents outline={outline} active={section} />
            </div>
          </aside>
          <div className="reader-body">
            <ReaderToolbar>
              <span className="reader-caption">
                <BookOpen size={15} />{tx('經文', '经文')}</span>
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
                    aria-label={listening?.scope === 'all' ? tx('暫停全文', '暂停全文') : listenLabel}
                    aria-pressed={listening?.scope === 'all'}
                    onClick={() => audio.current.toggle('all')}
                  >
                    {listening?.scope === 'all' ? <Pause size={15} /> : <Headphones size={15} />}
                    {listening?.scope === 'all' ? tx('暫停', '暂停') : annotatedRecording ? listenLabel : tx('聽', '听')}
                  </button>
                )}
                {hasPlain && (
                  <button
                    ref={plainButton}
                    aria-pressed={showPlain}
                    onClick={() => {
                      if (!showPlain) trackReaderUse('plain_opened', sutra.id)
                      setShowPlain(!showPlain)
                    }}
                  >{tx('白話', '白话')}</button>
                )}
                {resources?.simplified && (
                  <Link
                    className="script-switch"
                    to={{ pathname: readingPathFor(sutra.path, alternate), hash: '#' + readingAnchor }}
                    replace
                    preventScrollReset
                    aria-label={tx('切換為簡體', '切换为繁体')}
                    onClick={(event) => {
                      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
                      visibleBeforeSwitch.current = visibleReadingAnchor()
                      saveLanguagePreference(alternate === 'zh-tw' ? 'zhTW' : 'zh')
                    }}
                  >
                    <Languages size={15} />
                    {tx('簡體', '繁体')}
                  </Link>
                )}
              </ReaderTools>
            </ReaderToolbar>
            {hasPlain && <PlainIntro trigger={plainButton} expanded={showPlain} />}
            <div className="sutra-text" id="text" lang={lang} style={{ '--reader-scale': sizes[size] }}>
              {sutra.paragraphs.map((p) => (
                <div
                  id={p.id}
                  data-sutra-paragraph=""
                  data-current={current === p.id || undefined}
                  data-playing={listening?.paragraph === p.id || undefined}
                  key={p.id}
                >
                  {p.chapterHeading && <h2 className="chapter-heading">{p.chapterHeading[simplified ? 'hans' : 'hant']}</h2>}
                  <ScriptureParagraph
                    paragraph={p}
                    simplified={simplified && materials?.[p.id]?.simplified}
                    selected={selection?.p.id === p.id ? selection.i : null}
                    pieces={selection?.pieces}
                    citations={citations.filter(citation => citation.p.id === p.id)}
                    choose={choose}
                  />
                  {materials?.[p.id]?.plain?.[script] && (
                    <p className="plain-text" hidden={!showPlain}>
                      <small>{tx('汝塔白話', '汝塔白话')}</small>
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
          key={picked.anchor || quoteId(picked.p, picked.i)}
          edition={sutra}
          picked={selection}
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
        <DailyWisdom key={cardLocale} feed={cards} edition={sutra} locale={cardLocale} />
        {Notes && <Notes simplified={simplified} edition={sutra} citations={citations} onReturn={(range, target) => setPicked(range || positionInBook(sutra, target))} />}
      </div>
      <script type="application/ld+json">
        {JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: tx('閱讀專區', '阅读专区'),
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
    </article>
  )
}
