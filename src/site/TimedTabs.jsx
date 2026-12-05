import { useEffect, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { useSite } from './SiteContext.js'

// The fill animation is the clock. Pausing it also pauses the slide, at the same position.
export default function TimedTabs({
  labels,
  label,
  panel,
  view,
  selected,
  onSelect,
  duration,
  toggleOnActive = false,
  clockKey,
}) {
  const { motion, tx } = useSite()
  const [visible, setVisible] = useState(false)
  const [paused, setPaused] = useState(false)
  const toggleLabel = (paused ? tx('播放', '播放') : tx('暫停', '暂停')) + label

  useEffect(() => {
    if (!motion) return
    let onscreen = !window.IntersectionObserver
    const update = () => setVisible(onscreen && !document.hidden)
    const observer =
      window.IntersectionObserver &&
      new IntersectionObserver(
        ([entry]) => {
          onscreen = entry.intersectionRatio >= 0.25
          update()
        },
        { threshold: 0.25 }
      )
    observer?.observe(view.current)
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      observer?.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [motion, view])

  const moveFocus = (event, i) => {
    const next = {
      ArrowRight: (i + 1) % labels.length,
      ArrowLeft: (i - 1 + labels.length) % labels.length,
      Home: 0,
      End: labels.length - 1,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    onSelect(next)
    event.currentTarget.parentElement.children[next].focus()
  }

  return (
    <div className="timed-controls" data-running={visible && !paused} style={{ '--cycle': duration + 's' }}>
      <div className="timed-tabs" role="tablist" aria-label={label}>
        {labels.map((content, i) => (
          <button
            key={i}
            id={panel + '-' + i}
            type="button"
            role="tab"
            aria-controls={panel}
            aria-selected={i === selected}
            title={toggleOnActive && i === selected && motion ? toggleLabel : undefined}
            tabIndex={i === selected ? 0 : -1}
            onClick={() => {
              if (toggleOnActive && motion && i === selected) setPaused(!paused)
              else onSelect(i)
            }}
            onKeyDown={(event) => moveFocus(event, i)}
          >
            {i === selected && motion && (
              <span
                key={clockKey}
                className="tab-progress"
                aria-hidden="true"
                onAnimationEnd={() => onSelect((i + 1) % labels.length)}
              />
            )}
            {content}
          </button>
        ))}
      </div>
      {motion && !toggleOnActive && (
        <button
          className="cycle-toggle"
          type="button"
          aria-label={toggleLabel}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play size={14} /> : <Pause size={14} />}
        </button>
      )}
    </div>
  )
}
