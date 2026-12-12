import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { useSite } from './SiteContext.js'
import useMenu from './useMenu.js'

export default function LibraryTypeFilter({ value, onChange }) {
  const { tx } = useSite()
  const options = [
    ['', tx('全部類型', '全部类型')], ['full', '全文'], ['chapter', '章品'],
    ['selection', tx('選讀', '选读')], ['dharani', '咒文'],
  ]
  const { open, setOpen, container, trigger } = useMenu()
  const listId = useId()
  const list = useRef(null)
  const selected = options.findIndex(([key]) => key === value)
  const [active, setActive] = useState(selected)
  const [above, setAbove] = useState(false)
  const label = tx('收錄類型', '收录类型')

  // Measure the actual rows, including enlarged text, before picking a side.
  function show() {
    const panel = list.current
    const bounds = trigger.current.getBoundingClientRect()
    panel.hidden = false
    const below = document.documentElement.clientHeight - bounds.bottom
    setAbove(below < panel.offsetHeight + 8 && bounds.top > below)
    panel.hidden = true
    setActive(selected)
    setOpen(true)
    trigger.current.focus({ preventScroll: true })
  }

  function choose(index) {
    onChange(options[index][0])
    setOpen(false)
    trigger.current.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!open) return
    const panel = list.current
    const item = panel.children[active]
    if (item.offsetTop < panel.scrollTop) panel.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > panel.scrollTop + panel.clientHeight) {
      panel.scrollTop = item.offsetTop + item.offsetHeight - panel.clientHeight
    }
  }, [open, active])

  function onKeyDown(event) {
    const { key } = event
    if (key === 'Tab') {
      if (open) { onChange(options[active][0]); setOpen(false) }
      return
    }
    if (open && (key === 'Enter' || key === ' ')) {
      event.preventDefault()
      choose(active)
      return
    }
    const last = options.length - 1
    switch (key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault()
        if (!open) show()
        else setActive(Math.max(0, Math.min(last, active + (key === 'ArrowDown' ? 1 : -1))))
        break
      case 'Home':
      case 'End':
        event.preventDefault()
        if (!open) show()
        setActive(key === 'Home' ? 0 : last)
        break
      default:
        if (key.length === 1 && key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey) {
          const match = options.findIndex(([, text]) => text.startsWith(key))
          if (match >= 0) {
            event.preventDefault()
            if (!open) show()
            setActive(match)
          }
        }
    }
  }

  return (
    <div className="library-type" ref={container} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
    }}>
      <button className="library-type-trigger" type="button" ref={trigger} role="combobox"
        aria-label={label + '，' + options[selected][1]} aria-expanded={open} aria-controls={listId}
        aria-activedescendant={open ? listId + '-' + active : undefined}
        onKeyDown={onKeyDown} onClick={() => open ? setOpen(false) : show()}>
        {options[selected][1]}<ChevronDown size={16} aria-hidden="true" />
      </button>
      <ul ref={list} id={listId} role="listbox" aria-label={label} hidden={!open}
        className="library-type-list" data-above={above || undefined}>
        {options.map(([key, text], i) => (
          <li key={key} id={listId + '-' + i} role="option" aria-selected={value === key}
            data-active={i === active || undefined}
            onMouseDown={event => event.preventDefault()}
            onPointerMove={event => { if (event.pointerType === 'mouse') setActive(i) }}
            onClick={() => choose(i)}>
            {text}{value === key && <Check size={16} strokeWidth={2} aria-hidden="true" />}
          </li>
        ))}
      </ul>
    </div>
  )
}
