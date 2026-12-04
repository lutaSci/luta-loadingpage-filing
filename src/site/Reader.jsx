import { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  ChevronDown,
  ExternalLink,
  Link as LinkIcon,
  List,
  MessageCircle,
  Minus,
  NotebookPen,
  Plus,
  X,
} from 'lucide-react'
import { trackReaderUse } from '../lib/analytics.js'
import { ActionLink, Daylight } from './SiteFrame.jsx'
import {
  libraryPath,
  readProgress,
  quoteId,
  readSize,
  textSource,
  writeProgress,
  writeSize,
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
      } else if (hash === 'text') {
        writeProgress(sutra, sutra.paragraphs[0].id)
        setCurrent(sutra.paragraphs[0].id)
        setPicked(null)
      }
      if (target) {
        const details = target.closest('details')
        if (details) details.open = true
        target.scrollIntoView({ block: 'start', behavior: 'instant' })
      }
      frame = requestAnimationFrame(() => {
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

function ScriptureParagraph({ paragraph, selected, choose }) {
  const [cursor, setCursor] = useState(0)
  const handleKey = (event, index) => {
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
          onFocus={() => setCursor(index)}
          onClick={() => choose(paragraph, index)}
          onKeyDown={(event) => handleKey(event, index)}
        >
          {phrase.text}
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

function ReaderTools({ outline, size, changeSize, active }) {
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

function PassageTools({ edition: sutra, picked, onClose }) {
  const [more, setMore] = useState(false)
  const [source, setSource] = useState(false)
  const [copyStatus, setCopyStatus] = useState('')
  const { p, i } = picked
  const phrase = p.phrases[i]
  const id = quoteId(p, i)
  const share = async () => {
    const url = new URL(sutra.path, location.origin)
    url.hash = id
    try {
      await navigator.clipboard.writeText(url.href)
      trackReaderUse('quote_link_copied', sutra.id)
      setCopyStatus('已複製經句連結')
    } catch {
      setCopyStatus(url.href)
    }
  }
  return (
    <div className="passage-actions">
      <div className="passage-row">
        <button
          onClick={() => {
            if (!source) trackReaderUse('source_opened', sutra.id)
            setSource(!source)
          }}
          aria-expanded={source}
        >
          <BookOpen size={15} />
          查看出處
        </button>
        <ActionLink className="passage-link" intent="ask" quote={phrase.text}>
          <MessageCircle size={15} />在 App 問塔寶
        </ActionLink>
        <button onClick={() => setMore(!more)} aria-expanded={more} aria-label="更多選句操作">
          ···
        </button>
        <button onClick={onClose} aria-label="取消選句">
          <X size={15} />
        </button>
      </div>
      {source && (
        <p className="passage-source">
          {sutra.translator} · {sutra.volumeLabel} · {sutra.id}{' '}
          <a href={textSource(phrase.line, sutra)} target="_blank" rel="noreferrer">
            CBETA {phrase.line}
            <ExternalLink size={13} />
          </a>
        </p>
      )}
      {more && (
        <div className="passage-row secondary">
          <button onClick={share}>
            <LinkIcon size={15} />
            複製經句連結
          </button>
          <ActionLink intent="notes" quote={phrase.text} className="passage-link">
            <NotebookPen size={15} />在 App 寫筆記
          </ActionLink>
        </div>
      )}
      {copyStatus && (
        <p className="status" role="status">
          {copyStatus}
        </p>
      )}
    </div>
  )
}

export default function Reader({ edition: sutra, children }) {
  const [size, setSize] = useState(1)
  const [picked, setPicked] = useState(null)
  const [current, setCurrent] = useState(sutra.paragraphs[0].id)
  const [section, setSection] = useState('text')
  useEffect(() => setSize(readSize()), [])
  useReadingPosition(sutra, setPicked, setCurrent)
  useEffect(() => {
    const sections = sutra.outline.map(([id]) => document.getElementById(id))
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
  }, [sutra])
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
          <h1>{sutra.title}</h1>
          <p>
            {sutra.translator} <span>·</span>{' '}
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
              <Contents outline={sutra.outline} active={section} />
            </div>
          </aside>
          <div className="reader-body">
            <div className="reader-toolbar">
              <span className="reader-caption">
                <BookOpen size={15} />
                經文
              </span>
              <ReaderTools
                outline={sutra.outline}
                active={section}
                size={size}
                changeSize={(s) => {
                  setSize(s)
                  writeSize(s)
                }}
              />
            </div>
            <div className="sutra-text" id="text" style={{ '--reader-scale': sizes[size] }}>
              {sutra.paragraphs.map((p) => (
                <div
                  id={p.id}
                  data-sutra-paragraph=""
                  data-current={current === p.id || undefined}
                  key={p.id}
                >
                  <ScriptureParagraph
                    paragraph={p}
                    selected={picked?.p.id === p.id ? picked.i : null}
                    choose={choose}
                  />
                  {picked?.p.id === p.id && (
                    <PassageTools
                      edition={sutra}
                      key={quoteId(p, picked.i)}
                      picked={picked}
                      onClose={() => {
                        document.getElementById(quoteId(p, picked.i))?.focus({ preventScroll: true })
                        setPicked(null)
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {children}
      <script type="application/ld+json">
        {JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'Book',
          name: sutra.title,
          alternateName: sutra.alternateName,
          inLanguage: 'zh-Hant',
          translator: { '@type': 'Person', name: sutra.translatorName },
          identifier: 'CBETA ' + sutra.teiId,
          url: 'https://lutaai.com' + sutra.path,
          isAccessibleForFree: true,
          isBasedOn: textSource(sutra.paragraphs[0].line, sutra),
        })}
      </script>
    </article>
  )
}
