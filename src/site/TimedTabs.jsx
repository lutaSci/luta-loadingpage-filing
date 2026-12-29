import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSite } from './SiteContext.js'

// The fill animation is the clock. Pausing it also pauses the slide, at the same position.
export default function TimedTabs({
  labels,
  label,
  panel,
  view,
  selected,
  onSelect,
  paused,
  onAdvance,
  onPause,
}) {
  const { motion } = useSite()
  const [visible, setVisible] = useState(false)
  const glass = useRef(null)
  const previous = useRef(null)

  // Use the actual tab bounds. Across rows and on wrap, avoid sweeping over unrelated labels.
  useLayoutEffect(() => {
    const next = glass.current
    const last = previous.current
    previous.current = next
    if (!motion || !last || last === next) return
    const from = last.getBoundingClientRect()
    const to = next.getBoundingClientRect()
    const dx = from.left - to.left
    const adjacent = from.top === to.top && Math.abs(dx) < 2 * Math.max(from.width, to.width)
    const start = adjacent
      ? { transform: `translateX(${dx}px) scaleX(${from.width / to.width})` }
      : { transform: 'scale(.93)', opacity: 0 }
    const animation = next.animate([start, { transform: 'none', opacity: 1 }], {
      duration: adjacent ? 430 : 260,
      easing: 'cubic-bezier(.22,.8,.25,1)',
    })
    return () => animation.cancel()
  }, [selected, motion])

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
    <div className="pager" role="tablist" aria-label={label} data-running={motion && visible && !paused}>
      {labels.map((content, i) => (
        <button
          key={i}
          id={panel + '-' + i}
          type="button"
          role="tab"
          aria-controls={panel}
          aria-selected={i === selected}
          tabIndex={i === selected ? 0 : -1}
          onClick={() => onSelect(i)}
          onFocus={event => { if (event.target.matches(':focus-visible')) onPause() }}
          onKeyDown={event => moveFocus(event, i)}
        >
          {content}
          <i ref={i === selected ? glass : null} aria-hidden="true">
            {i === selected && motion && <em onAnimationEnd={onAdvance} />}
          </i>
        </button>
      ))}
    </div>
  )
}
