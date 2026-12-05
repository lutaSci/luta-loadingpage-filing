// The app draws the short title and category over the unlettered catalogue art.
export default function CatalogCover({ edition, simplified = false }) {
  const { catalog, simplified: hans } = edition.resources || {}
  if (!catalog) return null
  const { shortName, category } = simplified && hans ? hans : catalog
  return (
    <span className="catalog-cover" style={{ '--category': catalog.color }} aria-hidden="true">
      <img src={catalog.cover} alt={'《' + shortName + '》封面'} width="303" height="435" />
      <span>{category}</span>
      <b>
        {Array.from(shortName)
          .slice(0, 4)
          .map((char, i) => (
            <span key={i}>{char}</span>
          ))}
      </b>
    </span>
  )
}
