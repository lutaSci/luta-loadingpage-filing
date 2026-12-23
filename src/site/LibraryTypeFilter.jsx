import { useSite } from './SiteContext.js'

export default function LibraryTypeFilter({ types, counts, value, onChange }) {
  const { tx } = useSite()
  const title = tx('內容類型', '内容类型')
  return (
    <div className="library-types" role="group" aria-label={title}>
      <span>{title}</span>
      {types.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={id === value}
          disabled={Boolean(id && id !== value && !counts[id])} onClick={() => onChange(id)}>
          {label} <span>{counts[id]}</span>
        </button>
      ))}
    </div>
  )
}
