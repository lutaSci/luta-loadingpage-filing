import { useEffect, useState } from 'react'
import { ArrowRight, Bookmark, ChevronRight } from 'lucide-react'
import { trackReaderUse } from '../lib/analytics.js'
import { ActionLink, Daylight } from './SiteFrame.jsx'
import { editions, libraryPath, readProgress } from './edition.js'
import CatalogCover from './CatalogCover.jsx'
import './reading.css'

function LibraryBook({ edition: sutra }) {
  const bookPath = sutra.path
  const [resume, setResume] = useState(null)
  useEffect(() => {
    const refresh = () => setResume(readProgress(sutra))
    refresh()
    window.addEventListener('pageshow', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [sutra])
  const paragraph = sutra.paragraphs.find((p) => p.id === resume)
  return (
    <article className="library-window">
      <a
        className="library-photo"
        href={bookPath}
        aria-label={sutra.resources?.catalog
          ? `${sutra.resources.catalog.category} · ${sutra.resources.catalog.shortName}｜閱讀全文`
          : `閱讀《${sutra.title}》`}
      >
        <CatalogCover edition={sutra} />
      </a>
      <div className="library-info">
        <span className="site-chip">CBETA · {sutra.id}</span>
        <h2>{sutra.title}</h2>
        <p>
          {sutra.translator} · {sutra.volumeLabel}
        </p>
        <p className="library-intro">{sutra.introduction}</p>
        {paragraph && (
          <p className="last-read">
            <Bookmark size={16} /> 上次讀到「{paragraph.text.replace(/^[「」]/u, '').slice(0, 12)}…」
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
            {paragraph ? '繼續閱讀' : '閱讀全文'}
            <ArrowRight size={16} />
          </a>
          {paragraph ? (
            <a href={bookPath + '#text'}>從頭閱讀</a>
          ) : (
            <a href={bookPath + '#' + sutra.editionDetails}>
              版本與出處
              <ChevronRight size={15} />
            </a>
          )}
        </div>
        {sutra.topics && (
          <nav className="library-topics" aria-label="經句與出處">
            {sutra.topics.map(([id, topic]) => (
              <a key={id} href={bookPath + '#' + id}>
                {topic}
              </a>
            ))}
          </nav>
        )}
        {paragraph && (
          <div className="library-local">
            <span>進度存在這個瀏覽器。</span>
            <ActionLink className="text-link" intent="sync">
              換裝置閱讀
            </ActionLink>
          </div>
        )}
      </div>
    </article>
  )
}

export default function Library() {
  return (
    <section className="library-page">
      <Daylight />
      <div className="library-heading">
        <h1>閱讀專區</h1>
        <p>找一本經，或接著上次讀。</p>
      </div>
      {editions.map((edition) => (
        <LibraryBook key={edition.path} edition={edition} />
      ))}
      <section className="library-guide">
        <h2>下次怎麼接著讀？</h2>
        <p>
          閱讀進度保存在目前的瀏覽器。用同一台裝置和瀏覽器回到這裡，點「繼續閱讀」即可回到上次的段落。想把某句留給自己或分享給朋友，可以點選那一句，再從「⋯」複製經句連結。
        </p>
      </section>
      <script type="application/ld+json">
        {JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: '汝塔閱讀專區',
          inLanguage: 'zh-TW',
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
