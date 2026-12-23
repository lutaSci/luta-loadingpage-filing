import { useEffect, useRef, useState } from 'react'
import { BookOpen } from 'lucide-react'
import { useSite } from './SiteContext.js'

const seenKey = 'luta.reading.plainHelp.v1'
let shownThisVisit = false

export function PlainHelp() {
  const { tx } = useSite()
  return <p>{tx('點選工具列的「白話」，可展開全文對照。若只想了解某一段，點選經句後，再選擇「',
    '点击工具栏的“白话”，可展开全文对照。若只想了解某一段，点击经句后，再选择“')}
    <span className="passage-long">本段</span>{tx('白話」。', '白话”。')}</p>
}

export function PlainIntro({ trigger, expanded }) {
  const { tx } = useSite()
  const [visible, setVisible] = useState(false)
  const panel = useRef(null)

  useEffect(() => {
    if (shownThisVisit || window.location.hash || !trigger.current) return
    try {
      if (localStorage.getItem(seenKey)) return
      localStorage.setItem(seenKey, '1')
    } catch { /* Private browsing can disable persistent storage. */ }
    shownThisVisit = true
    setVisible(true)
  }, [trigger])

  useEffect(() => {
    const node = panel.current
    const button = trigger.current
    if (!node || !button) return
    function place() {
      const bounds = button.getBoundingClientRect()
      const slot = button.closest('.reader-toolbar-slot').getBoundingClientRect()
      const center = bounds.left + bounds.width / 2 - slot.left
      const left = Math.max(0, Math.min(slot.width - node.offsetWidth, center - node.offsetWidth / 2))
      const origin = node.getBoundingClientRect().left - (parseFloat(node.style.marginLeft) || 0)
      node.style.marginLeft = left + slot.left - origin + 'px'
      node.style.setProperty('--pointer', center - left + 'px')
    }
    function close(event) {
      if (event.type === 'keydown' && event.key !== 'Escape') return
      if (node.contains(document.activeElement)) button.focus({ preventScroll: true })
      setVisible(false)
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(button.closest('.reader-toolbar-slot'))
    button.setAttribute('aria-describedby', 'plain-intro-text')
    button.addEventListener('click', close)
    document.addEventListener('keydown', close)
    return () => {
      observer.disconnect()
      button.removeAttribute('aria-describedby')
      button.removeEventListener('click', close)
      document.removeEventListener('keydown', close)
    }
  }, [trigger, visible, expanded])

  if (!visible || expanded) return null
  return (
    <aside className="plain-intro" ref={panel} aria-label={tx('白話對讀', '白话对读')}>
      <div>
        <strong><BookOpen size={16} />{tx('白話對讀', '白话对读')}</strong>
        <button type="button" onClick={() => {
          setVisible(false)
          trigger.current?.focus({ preventScroll: true })
        }}>知道了</button>
      </div>
      <p id="plain-intro-text">{tx('點選「白話」，即可對照經文與白話。', '点击“白话”，即可对照经文与白话。')}</p>
    </aside>
  )
}
