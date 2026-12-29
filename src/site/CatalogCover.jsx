import { useCallback, useState } from 'react'
import { BookOpen } from 'lucide-react'

const thumbs = import.meta.glob('./cover-thumbs/*.webp', { eager: true, query: '?url&no-inline', import: 'default' })

// Match immutable art, not the book ID. New or replaced covers keep their published URL.
function thumbnail(url) {
  const key = url === '/site-media/T0251-cover.png' ? 'T0251-cover'
    : url?.match(/^https:\/\/static\.lutaai\.co\/website-reading\/media\/([a-f0-9]{64})\.(?:jpg|png)$/)?.[1]
  return thumbs['./cover-thumbs/' + key + '.webp'] || url
}

function LoadingCover({ original, loading, shortName, simplified, compact, children, ...props }) {
  const src = thumbnail(original)
  const [status, setStatus] = useState('waiting')
  const [source, setSource] = useState(src)
  // Cached images can finish before React hydrates the server markup.
  const check = useCallback(image => {
    if (image?.complete) setStatus(image.naturalWidth ? 'ready' : 'failed')
  }, [])
  const failed = status === 'failed'
  return (
    <span {...props} data-cover-state={status} aria-hidden={!failed || compact}>
      {failed && compact ? <BookOpen className="cover-placeholder" /> : failed ? (
        <button type="button" className="cover-retry"
          aria-label={(simplified ? '重新加载' : '重新載入') + '《' + shortName + '》封面'}
          onClick={() => {
            setSource(source === src ? original : src)
            setStatus('waiting')
          }}>
          <BookOpen aria-hidden="true" />
          {simplified ? '重试' : '重試'}
        </button>
      ) : (
        <i className="cover-face">
          <img ref={check} src={source} alt={'《' + shortName + '》封面'} width="303" height="435"
            loading={loading} decoding="async" onLoad={() => setStatus('ready')} onError={() => setStatus('failed')} />
          {children}
        </i>
      )}
    </span>
  )
}

// The app draws the short title and category over the unlettered catalogue art.
export default function CatalogCover({ edition, simplified = false, loading, compact = false }) {
  const { catalog = edition.resources?.titleCover, simplified: hans } = edition.resources || {}
  if (!catalog) return null
  const { shortName, category } = simplified && hans ? hans : catalog
  const letters = Array.from(shortName)
  const props = { className: 'catalog-cover', 'data-cover-origin': catalog.coverOrigin, style: { '--category': catalog.color } }
  const text = (
    <>
      <span>{category}</span>
      <b style={{ '--cover-title-length': letters.length }}>
        {letters.map((char, i) => <span key={i}>{char}</span>)}
      </b>
    </>
  )
  if ((loading || compact) && catalog.cover) {
    return (
      <LoadingCover key={catalog.cover} {...props} original={catalog.cover} compact={compact}
        loading={loading} shortName={shortName} simplified={simplified}>
        {text}
      </LoadingCover>
    )
  }
  return (
    <span {...props} aria-hidden="true">
      {catalog.cover && <img src={catalog.cover} alt={'《' + shortName + '》封面'} width="303" height="435" />}
      {text}
    </span>
  )
}
