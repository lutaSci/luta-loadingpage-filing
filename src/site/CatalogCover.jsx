// The app draws the short title and category over the unlettered catalogue art.
export default function CatalogCover({ edition, simplified = false }) {
  const { catalog = edition.resources?.titleCover, simplified: hans } = edition.resources || {}
  if (!catalog) return null
  const { shortName, category } = simplified && hans ? hans : catalog
  const letters = Array.from(shortName)
  return (
    <span className="catalog-cover" data-cover-origin={catalog.coverOrigin} style={{ '--category': catalog.color }} aria-hidden="true">
      {catalog.cover && <img src={catalog.cover} alt={'《' + shortName + '》封面'} width="303" height="435" />}
      <span>{category}</span>
      <b style={{ '--cover-title-length': letters.length }}>
        {letters.map((char, i) => <span key={i}>{char}</span>)}
      </b>
    </span>
  )
}
