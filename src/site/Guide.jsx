import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Languages } from 'lucide-react'
import { keepReloadedQuoteVisible } from './citationReload.js'
import { useReadings, useSite } from './SiteContext.js'
import { ActionLink, Daylight } from './SiteFrame.jsx'
import CatalogCover from './CatalogCover.jsx'
import { readingPathFor, textSource } from './editionShared.js'
import { guideTarget } from './guide.js'
import { saveLanguagePreference } from '../lib/languagePreference.js'
import './guide.css'

export default function Guide({ edition }) {
  const { editions } = useReadings()
  const { locale, libraryPath, tx } = useSite()
  const { hash } = useLocation()
  const alternate = locale === 'zh-tw' ? 'zh-cn' : 'zh-tw'
  const { guide } = edition
  useEffect(keepReloadedQuoteVisible, [])
  const related = guide.related && guideTarget(guide.related, locale, editions)
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash, locale])
  return (
    <section className="reading-guide">
      <Daylight />
      <div className="reader-heading">
        <a className="site-chip" href={libraryPath + '#guides'}>
          <ArrowLeft size={14} /> {tx('專題導覽', '专题导览')}
        </a>
        <h1>{edition.title}</h1>
        <p>{edition.introduction}</p>
        <Link className="script-switch" to={{ pathname: readingPathFor(edition.path, alternate), hash }}
          replace preventScrollReset onClick={() => saveLanguagePreference(alternate === 'zh-tw' ? 'zhTW' : 'zh')}>
          <Languages size={16} /> {tx('簡體', '繁体')}
        </Link>
      </div>
      <div className="guide-grid">
        {guide.excerpts.map(item => {
          const book = guideTarget(item, locale, editions)
          return (
            <article key={item.id}>
              <a className="guide-art" href={'#' + item.id} aria-label={item.title}>
                {book ? <CatalogCover edition={book} simplified={locale === 'zh-cn'} /> : item.title}
              </a>
              <div>
                <small>CBETA · {item.teiId}</small>
                <h2>{item.title}</h2>
                <p>{item.translator} · {item.extent}</p>
                <span className="site-chip">{book && item.features ? item.features : tx('原文摘錄', '原文摘录')}</span>
                <p>{item.heading}</p>
                <a href={'#' + item.id}>{tx('看摘錄', '看摘录')}</a>
                {book ? <a className="site-action" href={item.anchor ? book.path + '#' + item.anchor : book.path}>{tx('讀原文', '读原文')} <ArrowRight size={14} /></a>
                  : <small>{tx('本頁僅附原文摘錄', '本页仅附原文摘录')}</small>}
              </div>
            </article>
          )
        })}
      </div>
      <section id="text">
        <h2>{tx('經文選讀', '经文选读')}</h2>
        {guide.excerpts.map(item => (
          <article id={item.id} key={item.id} className="guide-excerpt">
            <span className="site-chip">{tx('大藏經原文', '大藏经原文')}</span>
            <h3>{item.heading}</h3>
            <blockquote><mark>{item.quote}</mark></blockquote>
            <a href={textSource(item.line, item)}>《{item.title}》 · CBETA {item.teiId} · {item.line}</a>
          </article>
        ))}
      </section>
      {guide.practiceNote && <aside><h2>{tx('課誦通行本說明', '课诵通行本说明')}</h2><p>{guide.practiceNote}</p></aside>}
      <section id="verse-source">
        {guide.questions.map(q => (
          <div key={q.id} id={q.id}>
            <h3>{q.title}</h3>
            {q.answer && <p>{q.answer}</p>}
            <a href={'#' + q.target}>{tx('回到經句', '回到经句')} <ArrowRight size={15} /></a>
          </div>
        ))}
      </section>
      {related && <p><a href={related.path}>{guide.related.label} <ArrowRight size={14} /></a></p>}
      <p className="book-credit">{guide.sourceNote}</p>
      <ActionLink chooseStore className="site-action">{tx('下載汝塔 App', '下载汝塔 App')}</ActionLink>
    </section>
  )
}
