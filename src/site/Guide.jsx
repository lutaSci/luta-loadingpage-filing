import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowDown, ArrowLeft, ArrowRight, Languages } from 'lucide-react'
import { keepReloadedQuoteVisible } from './citationReload.js'
import { useReadings, useSite } from './SiteContext.js'
import { ActionLink, Daylight } from './SiteFrame.jsx'
import CatalogCover from './CatalogCover.jsx'
import { readingPathFor, textSource } from './editionShared.js'
import { guideSummaries } from './guideSummary.js'
import { guideTarget } from './guide.js'
import { saveLanguagePreference } from '../lib/languagePreference.js'
import './guide.css'

function liturgyCovers(tx) {
  const mantra = (file, shortName) => coverEdition(file, shortName, '咒', '#618877')
  const sutra = shortName => coverEdition('seo2-cover-51-r1.jpg', shortName, tx('經', '经'), '#D68B4E')
  return {
    'T20n1080:0188c10': mantra('seo2-cover-42-r1.jpg', tx('如意寶輪王咒', '如意宝轮王咒')),
    'T19n0963:0337c29': mantra('seo2-cover-22-r1.jpg', tx('消災吉祥神咒', '消灾吉祥神咒')),
    'T46n1956:1009c23': mantra('mountains.svg', tx('功德寶山神咒', '功德宝山神咒')),
    'T20n1077:0185a16': mantra('seo2-cover-20-r1.jpg', tx('準提神咒', '准提神咒')),
    'T19n0937:0085b18': mantra('seo2-cover-43-r1.jpg', tx('無量壽王咒', '无量寿王咒')),
    'T14n0451:0414b29': mantra('T0451-r2-cover.png', tx('藥師七佛經', '药师七佛经')),
    'T46n1956:1011a27': mantra('dew.svg', '甘露咒'),
    'T21n1339:0656b13': mantra('seo2-cover-45-r1.jpg', tx('七佛滅罪真言', '七佛灭罪真言')),
    'T16n0665:0439c05': mantra('T0665-m244-cover.png', tx('大吉祥天女咒', '大吉祥天女咒')),
    'T20n1161:0663c08': sutra(tx('觀藥王藥上經', '观药王药上经')),
    'T12n0325:0038c21': sutra(tx('決定毗尼經', '决定毗尼经')),
  }
}

function coverEdition(file, shortName, category, color) {
  return { resources: { catalog: { cover: '/site-media/liturgy/' + file, shortName, category, color } } }
}

function guideTip(pageId, tx) {
  switch (pageId) {
    case 'dedication-verses-guide':
      return tx(
        <>核對時，記下課誦本的<strong>書名、版本和頁碼</strong>。點回原段，連讀前後幾句，分別標明原典出處和課誦本版本。</>,
        <>核对时，记下课诵本的<strong>书名、版本和页码</strong>。点回原段，连读前后几句，分别标明原典出处和课诵本版本。</>
      )
    case 'daily-liturgy-sutras-dharanis-guide':
      return tx(
        <>想把功課排進日常，可先寫下什麼時候讀、讀哪一部、每次讀到哪裡。<span className="example">例如「<strong>早餐後，讀《心經》第一段</strong>，再用自己的話說說讀到什麼」。</span></>,
        <>想把功课安排到每天的生活里，可以先写下什么时候读、读哪一部、每次读到哪里。<span className="example">例如“<strong>早餐后，读《心经》第一段</strong>，再用自己的话说说读到了什么”。</span></>
      )
    case 'beginner-sutra-reading-guide':
      return tx(
        <>今天只留<strong>五分鐘</strong>，也可以<strong>先試讀《心經》開頭兩段</strong>，對照白話，試著說出「五蘊」指什麼。若名相一下子太多，先弄懂一個詞就好。</>,
        <>今天只留<strong>五分钟</strong>，也可以<strong>先试读《心经》开头两段</strong>，对照白话，试着说出“五蕴”指什么。如果一下子遇到太多名词，先弄懂一个词就好。</>
      )
    default:
      return null
  }
}

function VerseComparison({ excerpts, title }) {
  const { locale, tx } = useSite()
  const { editions } = useReadings()
  return (
    <section id="text" className="verse-comparison">
      <h2>{title}</h2>
      {excerpts.map(item => {
        const book = guideTarget(item, locale, editions)
        const firstLine = item.quote.match(/^[^，]+，[^，]+，/)?.[0]
        return (
          <article id={item.id} key={item.id} className="guide-excerpt">
            <h3>{item.heading}</h3>
            <blockquote><mark>{firstLine ? <>{firstLine}<br />{item.quote.slice(firstLine.length)}</> : item.quote}</mark></blockquote>
            <div className="verse-details">
              {book && <CatalogCover edition={book} simplified={locale === 'zh-cn'} />}
              <p>《{item.title}》{book?.volumeLabel}</p>
              <p>{item.translator} · {item.extent}</p>
              {book && item.features && <small>{item.features}</small>}
            </div>
            <div>
              <a href={textSource(item.line, item)}>CBETA {item.teiId} · {item.line}</a>
              {book ? <a href={item.anchor ? book.path + '#' + item.anchor : book.path}>
                {tx('讀原文', '读原文')} <ArrowRight size={14} />
              </a> : <small>{tx('本頁僅附原文摘錄', '本页仅附原文摘录')}</small>}
            </div>
          </article>
        )
      })}
    </section>
  )
}

export default function Guide({ edition }) {
  const { editions } = useReadings()
  const { locale, libraryPath, tx } = useSite()
  const { hash } = useLocation()
  const alternate = locale === 'zh-tw' ? 'zh-cn' : 'zh-tw'
  const { guide } = edition
  const summary = guideSummaries(tx)[edition.pageId]
  const comparison = edition.pageId === 'dedication-verses-guide' && guide.excerpts.length === 2
  const sectionTitle = comparison ? tx('原偈對照', '原偈对照') : summary?.top ?? tx('經文選讀', '经文选读')
  const [origin, setOrigin] = useState(null)
  const list = origin?.path === edition.path ? origin : null
  const returnHash = list?.query.trim()
    ? '#library?' + new URLSearchParams({ q: list.query, type: list.type })
    : !list || list.type ? '#guides' : ''
  useEffect(() => {
    try {
      const from = JSON.parse(sessionStorage.getItem('luta.guideReturn'))
      sessionStorage.removeItem('luta.guideReturn')
      if (from?.href === window.location.href && from.path === edition.path &&
          performance.getEntriesByType('navigation')[0]?.type === 'navigate' &&
          (!from.key || from.key === window.navigation?.activation?.from?.key)) {
        setOrigin(from)
      }
    } catch { /* Direct visits and restricted storage use the guide list. */ }
  }, [edition.path])
  function rememberScroll(event) {
    if (!list || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    try {
      sessionStorage.setItem('luta.libraryScroll', JSON.stringify({
        href: event.currentTarget.href, key: window.navigation?.activation && window.navigation.currentEntry?.key,
        query: list.query, type: list.type, y: list.y,
      }))
    } catch { /* The return link still carries the filter in its fragment. */ }
  }
  const covers = edition.pageId === 'daily-liturgy-sutras-dharanis-guide' ? liturgyCovers(tx) : undefined
  const tip = import.meta.env.VITE_SEO_PREVIEW === '1' && guideTip(edition.pageId, tx)
  useEffect(keepReloadedQuoteVisible, [])
  const related = guide.related && guideTarget(guide.related, locale, editions)
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash, locale])
  return (
    <section className="reading-guide">
      <Daylight />
      <div className="reader-heading">
        <div className="guide-tools">
          <a className="site-chip" href={libraryPath + returnHash} onClick={rememberScroll}>
            <ArrowLeft size={14} /> {returnHash === '#guides' ? tx('專題導覽', '专题导览') : tx('閱讀專區', '阅读专区')}
          </a>
          {summary && <div className="guide-scale">{summary.scope}</div>}
          <Link className="script-switch" to={{ pathname: readingPathFor(edition.path, alternate), hash }}
            replace preventScrollReset onClick={() => saveLanguagePreference(alternate === 'zh-tw' ? 'zhTW' : 'zh')}>
            <Languages size={16} /> {tx('簡體', '繁体')}
          </Link>
        </div>
        <h1>{edition.title}</h1>
        <p>{edition.introduction}</p>
        <a className="guide-jump" href="#text">{sectionTitle} <ArrowDown size={15} /></a>
      </div>
      <section id="verse-source">
        {guide.questions.map(q => (
          <div key={q.id} id={q.id}>
            <h3>{q.title}</h3>
            {q.answer && <p>{q.answer}</p>}
            {tip && q.id === 'ask-2' && <div id="reading-tip" className="reading-note"><p>{tip}</p></div>}
            <a className={tip && (q.id === 'ask-1' || q.id === 'ask-2') ? 'guide-return' : undefined} href={'#' + q.target}>{tx('回到經句', '回到经句')} <ArrowRight size={15} /></a>
          </div>
        ))}
      </section>
      {guide.practiceNote && <aside><h2>{tx('課誦通行本說明', '课诵通行本说明')}</h2><p>{guide.practiceNote}</p></aside>}
      {comparison
        ? <VerseComparison title={sectionTitle} excerpts={guide.excerpts} />
        : (
          <section id="text" className="guide-grid">
            <h2>{sectionTitle}</h2>
            {guide.excerpts.map(item => {
              const book = guideTarget(item, locale, editions)
              const cover = (book?.resources?.catalog ?? book?.resources?.titleCover)?.cover
                ? book : covers?.[item.teiId + ':' + item.line]
              return (
                <article className="guide-excerpt" id={item.id} key={item.id}>
                  <a className="guide-art" href={'#' + item.id} aria-label={item.title}>
                    {cover
                      ? <CatalogCover edition={cover} simplified={locale === 'zh-cn'} />
                      : <span className="excerpt-cover" aria-hidden="true">
                        <span>{tx('摘錄', '摘录')}</span>
                        <b>{item.title}</b>
                      </span>}
                  </a>
                  <div>
                    <small>{item.heading}</small>
                    <h3>{item.title}</h3>
                    <p>{[item.translator, item.extent, book && item.features].filter(Boolean).join(' · ')}</p>
                    <blockquote><mark>{item.quote}</mark></blockquote>
                    <a href={textSource(item.line, item)}>CBETA {item.teiId} · {item.line}</a>
                    {book ? <a className="guide-original" href={item.anchor ? book.path + '#' + item.anchor : book.path}>
                      {tx('讀原文', '读原文')} <ArrowRight size={14} />
                    </a> : <small>{tx('本頁僅附原文摘錄', '本页仅附原文摘录')}</small>}
                  </div>
                </article>
              )
            })}
          </section>
        )}
      <a className="guide-return" href="#verse-source">↑ {tx('返回問答', '返回问答')}</a>
      {related && <p><a href={related.path}>{guide.related.label} <ArrowRight size={14} /></a></p>}
      <p className="book-credit">{guide.sourceNote}</p>
      <ActionLink chooseStore className="site-action">{tx('下載汝塔 App', '下载汝塔 App')}</ActionLink>
    </section>
  )
}
