// Observation is scoped to a mounted button. The caller owns deduplication across buttons.
const minimumRatio = 0.5

function visibleArea(node) {
  const bounds = node.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return false
  let left = Math.max(0, bounds.left)
  let top = Math.max(0, bounds.top)
  let right = Math.min(window.innerWidth, bounds.right)
  let bottom = Math.min(window.innerHeight, bounds.bottom)
  // Include the dialog's scrollport, also when IntersectionObserver is unavailable.
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent)
    if (style.opacity === '0' || style.display === 'none') return false
    if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
      const rect = parent.getBoundingClientRect()
      if (style.overflowX !== 'visible') {
        left = Math.max(left, rect.left + parent.clientLeft)
        right = Math.min(right, rect.left + parent.clientLeft + parent.clientWidth)
      }
      if (style.overflowY !== 'visible') {
        top = Math.max(top, rect.top + parent.clientTop)
        bottom = Math.min(bottom, rect.top + parent.clientTop + parent.clientHeight)
      }
    }
    if (parent.matches('dialog, .download-fallback')) break
  }
  if (right <= left || bottom <= top) return false
  if ((right - left) * (bottom - top) < bounds.width * bounds.height * minimumRatio) return false
  // A background panel can intersect the viewport underneath a modal.
  return node.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))
}

export function observeDownloadOption(node, onVisible) {
  if (!node) return
  let stopped = false
  let frame
  let observer
  const stop = () => {
    stopped = true
    observer?.disconnect()
    cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', refresh)
    document.removeEventListener('toggle', refresh, true)
    document.removeEventListener('scroll', refresh, true)
    window.removeEventListener('resize', refresh)
  }
  function check() {
    if (stopped || !node.isConnected || document.visibilityState !== 'visible') return
    if (node.matches(':disabled, [aria-disabled="true"]') || node.closest('[inert], [aria-hidden="true"], details:not([open]), dialog:not([open])')) return
    const style = getComputedStyle(node)
    if (style.visibility !== 'visible' || style.opacity === '0' || style.pointerEvents === 'none') return
    if (!visibleArea(node)) return
    stop()
    onVisible()
  }
  function refresh() {
    if (stopped) return
    if (observer) {
      observer.unobserve(node)
      observer.observe(node)
    } else {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(check)
    }
  }
  if (typeof IntersectionObserver === 'function') {
    observer = new IntersectionObserver(entries => {
      const entry = entries.at(-1)
      if (entry?.isIntersecting && entry.intersectionRatio >= minimumRatio) check()
    }, { threshold: minimumRatio })
    observer.observe(node)
  } else {
    document.addEventListener('scroll', refresh, true)
    window.addEventListener('resize', refresh)
    refresh()
  }
  document.addEventListener('visibilitychange', refresh)
  document.addEventListener('toggle', refresh, true)
  return stop
}
