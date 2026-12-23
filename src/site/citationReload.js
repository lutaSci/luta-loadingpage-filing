// WebKit may restore the offset of the old question after the initial fragment jump.
// Keep a reloaded quote in view only during startup, never after the reader interacts.
export function keepReloadedQuoteVisible() {
  const hash = window.location.hash
  if (!hash || performance.getEntriesByType('navigation')[0]?.type !== 'reload') return
  const anchor = document.getElementById(hash.slice(1))
  if (!anchor?.matches('.citation-anchor, .guide-excerpt')) return
  const guide = anchor.matches('.guide-excerpt')
  const target = guide ? anchor : anchor.nextElementSibling
  if (!target) return

  let frame
  const controller = new AbortController()
  const { signal } = controller
  function align() {
    const first = guide ? anchor.querySelector('mark') : target.querySelector('[data-cited]') || target
    const rect = first?.getClientRects()[0]
    const bar = document.querySelector(guide ? 'header' : '.reader-toolbar')
    const top = Math.max(0, bar?.getBoundingClientRect().bottom || 0)
    if (rect && (rect.top < top - 1 || rect.bottom > window.innerHeight + 1)) {
      target.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  }
  function schedule() {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(align)
  }
  const timer = setTimeout(stop, 4000)
  function stop() {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    controller.abort()
  }
  for (const type of ['pointerdown', 'keydown', 'touchstart', 'wheel', 'hashchange', 'pagehide']) {
    window.addEventListener(type, stop, { capture: true, passive: true, signal })
  }
  window.addEventListener('scroll', schedule, { passive: true, signal })
  window.addEventListener('pageshow', schedule, { signal })
  schedule()
  return stop
}
