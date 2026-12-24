import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Bookmark, ChevronRight, Search, X } from 'lucide-react'
import { trackReaderUse } from '../lib/analytics.js'
import { ActionLink, Daylight } from './SiteFrame.jsx'
import { useReadings, useSite } from './SiteContext.js'
import { hasStoredProgress, readProgress, readingEntryTitle } from './editionShared.js'
import CatalogCover from './CatalogCover.jsx'
import LibraryTypeFilter from './LibraryTypeFilter.jsx'
import { catalogSearchIndex, libraryBookType, libraryResults, parentTitle } from './librarySearch.js'
import './reading.css'

function LibraryBook({ edition: sutra, onParent }) {
  const { loadEdition } = useReadings()
  const { tx } = useSite()
  const simplified = sutra.locale === 'zh-cn'
  const parent = parentTitle(sutra)
  const cover = simplified ? sutra.resources?.simplified : sutra.resources?.catalog
  const readLabel = sutra.isExcerpt ? tx('閱讀選段', '阅读选段') : tx('閱讀全文', '阅读全文')
  const bookPath = sutra.path
  const [paragraph, setParagraph] = useState(null)
  useEffect(() => {
    let active = true
    const refresh = async () => {
      if (!hasStoredProgress(sutra)) {
        setParagraph(null)
        return
      }
      const book = await loadEdition(sutra.path).catch(() => null)
      if (!active || !book) return
      const id = readProgress(book)
      const found = book.paragraphs.find(p => p.id === id)
      setParagraph(found ? { id, text: (simplified && book.resources.paragraphs[id]?.simplified?.join('')) || found.text } : null)
    }
    refresh()
    window.addEventListener('pageshow', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      active = false
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [sutra, simplified, loadEdition])
  return (
    <article className="library-window">
      <a
        className="library-photo"
        href={bookPath}
        aria-label={sutra.contentKind === 'chapter' || sutra.contentKind === 'sutra' || (sutra.motherTitle && sutra.contentKind !== 'dharani' && sutra.titleBrackets !== 'book')
          ? tx('閱讀', '阅读') + readingEntryTitle(sutra, sutra.title) : cover
          ? `${cover.category} · ${cover.shortName}｜${readLabel}`
          : `${tx('閱讀', '阅读')}《${sutra.title}》`}
      >
        <CatalogCover edition={sutra} simplified={simplified} />
      </a>
      <div className="library-info">
        <span className="site-chip">CBETA · {sutra.sourceParts?.map(part => part.id).join(' / ') || sutra.id}</span>
        <h2>{sutra.title}</h2>
        <p>
          {sutra.translator} · {sutra.volumeLabel}
        </p>
        {parent && (
          <p className="library-parent">
            出自<button type="button" onClick={() => onParent(parent)}
              aria-label={tx('搜尋', '搜索') + '《' + parent + '》'}>
              《{parent}》<Search size={14} />
            </button>
          </p>
        )}
        <p className="library-intro">{sutra.introduction}</p>
        {paragraph && (
          <p className="last-read">
            <Bookmark size={16} />{tx(' 上次讀到「', ' 上次读到「')}{paragraph.text.replace(/^[「」]/u, '').slice(0, 12)}…」
          </p>
        )}
        <div className="library-actions">
          <a
            className="site-action"
            href={paragraph ? bookPath + '#' + paragraph.id : bookPath}
            onClick={() => {
              if (paragraph) trackReaderUse('resume_selected', sutra.id)
            }}
          >
            {paragraph ? tx('繼續閱讀', '继续阅读') : readLabel}
            <ArrowRight size={16} />
          </a>
          {paragraph ? (
            <a href={bookPath + '#text'}>{tx('從頭閱讀', '从头阅读')}</a>
          ) : (
            <a href={bookPath + '#' + sutra.editionDetails}>{tx('版本與出處', '版本与出处')}<ChevronRight size={15} />
            </a>
          )}
        </div>
        {sutra.topics && (
          <nav className="library-topics" aria-label={tx('經句與出處', '经句与出处')}>
            {sutra.topics.map(([id, topic]) => (
              <a key={id} href={bookPath + '#' + id}>
                {topic}
              </a>
            ))}
          </nav>
        )}
        {paragraph && (
          <div className="library-local">
            <span>{tx('進度存在這個瀏覽器。', '进度存在这个浏览器。')}</span>
            <ActionLink className="text-link" intent="sync">{tx('換裝置閱讀', '换设备阅读')}</ActionLink>
          </div>
        )}
      </div>
    </article>
  )
}

export default function Library() {
  const { editions: bookEditions } = useReadings()
  const { tx, locale, libraryPath } = useSite()
  const [query, setQuery] = useState('')
  const [type, setType] = useState('')
  const searchInput = useRef(null)
  const attachSearch = useCallback(input => {
    searchInput.current = input
    // Readers can type into the prerendered field before React attaches onChange.
    if (input?.value) setQuery(input.value)
  }, [])
  const editions = bookEditions.filter(edition => edition.locale === locale)
  const searchIndex = catalogSearchIndex(bookEditions)
  useEffect(() => {
    if (window.location.hash === '#guides' && bookEditions.some(book => book.locale === locale && book.contentKind === 'guide')) {
      setType('guide')
    }
  }, [locale, bookEditions])
  const { results, counts } = libraryResults(editions, searchIndex, query, type)
  const types = [
    ['', '全部'], ['full', tx('全經', '全经')], ['chapter', tx('章品選讀', '章品选读')],
    ['dharani', '咒文'], ['term', '名相原典'], ['guide', tx('專題導覽', '专题导览')],
  ].filter(([id]) => !id || editions.some(book => libraryBookType(book) === id))
  const label = types.find(([id]) => id === type)?.[1]
  const word = query.trim()
  const search = value => {
    setQuery(value)
    searchInput.current.focus()
  }
  const other = types.filter(([id]) => id && counts[id])
  const otherName = other.length === 1 ? other[0][1] : tx('其他類型', '其他类型')
  return (
    <section className="library-page">
      <Daylight />
      <div className="library-heading">
        <h1>{tx('閱讀專區', '阅读专区')}</h1>
        <p>{tx('找一本經，或接著上次讀。', '找一本经，或接着上次读。')}</p>
      </div>
      <div className="library-filters" role="search" aria-label={tx('搜尋書目', '搜索书目')}>
        <div className="library-search-field">
          <Search className="search-icon" size={19} aria-hidden="true" />
          <input enterKeyHint="search" type="search" ref={attachSearch} value={query} onChange={event => setQuery(event.target.value)}
            aria-label={tx('搜尋經名、別名、章品、所出經典或專題', '搜索经名、别名、章品、出处或专题')}
            placeholder={tx('搜尋經名、別名、章品或專題', '搜索经名、别名、章品或专题')} />
          {query && (
            <button className="library-search-clear" type="button" aria-label={tx('清除搜尋詞', '清除搜索词')}
              onClick={() => {
                setQuery('')
                searchInput.current.focus()
              }}>
              <X size={18} strokeWidth={2.4} aria-hidden="true" />
            </button>
          )}
        </div>
        <LibraryTypeFilter types={types} counts={counts} value={type} onChange={setType} />
        <p className="library-count" role="status">
          {word && results.length > 0 && tx(
            `「${word}」在${type ? '「' + label + '」' : '全部類型'}中有 ${results.length} 筆結果`,
            `“${word}”在${type ? '“' + label + '”' : '全部类型'}中有 ${results.length} 条结果`)}
        </p>
      </div>
      {!results.length && (
        <div className="library-empty" role="status">
          <Search size={29} />
          {counts[''] ? (
            <>
              <h2>{tx(`「${label}」裡找不到「${word}」`, `“${label}”里找不到“${word}”`)}</h2>
              <p>{tx(`「${otherName}」有 ${counts['']} 筆符合的內容。`, `“${otherName}”有 ${counts['']} 条匹配的内容。`)}</p>
              <button type="button" className="site-action" onClick={() => {
                setType('')
                searchInput.current.focus()
              }}>{tx(`查看全部 ${counts['']} 筆結果`, `查看全部 ${counts['']} 条结果`)} <ArrowRight size={16} /></button>
            </>
          ) : (
            <>
              <h2>{tx(`找不到「${word}」`, `找不到“${word}”`)}</h2>
              <p>{tx('可以試試簡稱，例如輸入「法華經」找相關章品。', '可以试试简称，例如输入“法华经”找相关章品。')}</p>
              <button type="button" className="site-action" onClick={() => search('')}>{tx('清除搜尋詞', '清除搜索词')}</button>
            </>
          )}
          {type && word && <button type="button" className="library-reset" onClick={() => {
            setType('')
            search('')
          }}>{tx('清除所有條件', '清除所有条件')}</button>}
        </div>
      )}
      {results.map(edition => edition.contentKind === 'guide' ? (
        <article className="library-window" key={edition.path}>
          <a className="library-photo" href={edition.path} aria-label={edition.title}>
            {edition.books.map(slug => {
              const source = editions.find(book => book.path === libraryPath + '/' + slug)
              return source && <CatalogCover key={slug} edition={source} simplified={locale === 'zh-cn'} />
            })}
          </a>
          <div className="library-info">
            <span className="site-chip">{tx('專題導覽', '专题导览')}</span>
            <h2>{edition.title}</h2>
            <p className="library-intro">{edition.introduction}</p>
            <a className="site-action" href={edition.path}>{tx('閱讀導覽', '阅读导览')} <ArrowRight size={16} /></a>
          </div>
        </article>
      ) : <LibraryBook key={edition.path} edition={edition} onParent={search} />)}
      <section className="library-guide">
        <h2>{tx('下次怎麼接著讀？', '下次怎么接着读？')}</h2>
        <p>{tx('閱讀進度儲存在目前的瀏覽器。用同一台裝置和瀏覽器回到這裡，點「繼續閱讀」即可回到上次的段落。想把某句留給自己或分享給朋友，可以點選那一句，再從「⋯」複製經句連結。', '阅读进度保存在目前的浏览器。用同一台设备和浏览器回到这里，点「继续阅读」即可回到上次的段落。想把某句留给自己或分享给朋友，可以点击那一句，再从「⋯」复制经句链接。')}</p>
      </section>
      <script type="application/ld+json">
        {JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: tx('汝塔閱讀專區', '汝塔阅读专区'),
          inLanguage: locale === 'zh-cn' ? 'zh-CN' : 'zh-TW',
          url: 'https://lutaai.com' + libraryPath,
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: editions.map((edition, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              url: 'https://lutaai.com' + edition.path,
              name: edition.title,
            })),
          },
        })}
      </script>
    </section>
  )
}
