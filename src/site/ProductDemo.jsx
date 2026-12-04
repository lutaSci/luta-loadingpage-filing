import { useEffect, useId, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  CalendarDays,
  Check,
  ChevronRight,
  CircleCheck,
  Clock3,
  Highlighter,
  MessageCircle,
  Pause,
  Play,
  Signal,
  StickyNote,
  Wifi,
  BatteryFull,
} from 'lucide-react'
import { bookPath, sutra } from './edition.js'
import { ActionLink } from './SiteFrame.jsx'
import { useSite } from './SiteContext.js'

const modes = ['read', 'notes', 'plan', 'ask']
const modeIcons = [BookOpen, StickyNote, CalendarDays, MessageCircle]

function Conversation({ choose }) {
  const { tx } = useSite()
  const [pick, setPick] = useState('')
  const lines = [
    ['read', tx('從第一句讀起', '从第一句读起')],
    ['ask', tx('帶一句經文問塔寶', '带一句经文问塔宝')],
    ['notes', tx('記下閱讀心得', '记下阅读心得')],
    ['plan', tx('安排下一次閱讀', '安排下一次阅读')],
  ]
  return (
    <div className="demo-conversation">
      <div className="demo-avatar">
        <span className="tabao-portrait" aria-hidden="true" />
      </div>
      <div className="demo-person">
        {tx('塔寶', '塔宝')}
        <span> · </span>
        {tx('一起讀《心經》', '一起读《心经》')}
        <ChevronRight size={12} />
      </div>
      <div className="demo-bubbles">
        <p>{tx('今天想讀一小段嗎？', '今天想读一小段吗？')}</p>
        <p>{tx('我們可以從玄奘譯的《心經》開始。', '我们可以从玄奘译的《心经》开始。')}</p>
        <div className="demo-choices">
          <strong>{tx('你想怎麼讀？', '你想怎么读？')}</strong>
          {lines.map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={pick === key}
              onClick={() => {
                setPick(key)
                choose(key)
              }}
            >
              {label}
              <span>{pick === key && <Check size={12} />}</span>
            </button>
          ))}
        </div>
      </div>
      <ActionLink className="demo-composer" intent="ask">
        <MessageCircle size={18} />
        {tx('在 App 問塔寶', '在 App 问塔宝')}
        <ArrowUpRight size={18} />
      </ActionLink>
    </div>
  )
}

function PanelHeading({ label, title }) {
  const { tx } = useSite()
  return (
    <div className="demo-panel-heading">
      <span>{label}</span>
      <h3>{title}</h3>
      <a
        className="demo-heading-link"
        href={bookPath}
        aria-label={tx('開啟《心經》全文', '打开《心经》全文')}
      >
        <BookOpen size={19} />
      </a>
    </div>
  )
}

function FirstReadingWidget() {
  const { tx } = useSite()
  const facts = [
    [BookOpen, tx('經名', '经名'), tx('心經', '心经')],
    [Bookmark, tx('譯者', '译者'), tx('唐玄奘', '唐玄奘')],
    [Highlighter, tx('底本', '底本'), tx('大正藏', '大正藏')],
    [StickyNote, tx('經號', '经号'), sutra.id],
  ]
  const excerpts = [
    [0, 0, tx('開篇', '开篇')],
    [1, 1, tx('色與空', '色与空')],
    [3, 2, tx('無罣礙', '无罣碍')],
  ]
  return (
    <>
      <div className="demo-module demo-facts">
        <div className="demo-module-label">
          <BookOpen />
          {tx('今天的讀本', '今天的读本')}
        </div>
        <dl>
          {facts.map((fact) => {
            const [Icon, label, value] = fact
            return (
              <div key={label}>
                <Icon />
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            )
          })}
        </dl>
      </div>
      <div className="demo-module demo-sampler">
        <h4>{tx('今天想讀哪一句？', '今天想读哪一句？')}</h4>
        <p>{tx('選一句，回到《心經》原文。', '选一句，回到《心经》原文。')}</p>
        <div className="sampler-cards">
          {excerpts.map(([para, line, label]) => {
            const paragraph = sutra.paragraphs[para]
            return (
              <a key={para} href={bookPath + '#' + paragraph.id + '-s' + (line + 1)}>
                <BookOpen size={12} />
                <small>{label}</small>
                <strong lang="zh-Hant">{paragraph.phrases[line].text}</strong>
              </a>
            )
          })}
        </div>
        <a className="site-action" href={bookPath}>
          {tx('線上閱讀全文', '在线阅读全文')}
        </a>
      </div>
    </>
  )
}

function ProductPanel({ mode }) {
  const { tx } = useSite()
  if (mode === 'read')
    return (
      <>
        <PanelHeading label={tx('經典閱讀', '经典阅读')} title={tx('今天讀《心經》', '今天读《心经》')} />
        <FirstReadingWidget />
        <div className="demo-module">
          <div className="demo-module-label">
            <BookOpen />
            {tx('般若波羅蜜多心經', '般若波罗蜜多心经')}
          </div>
          <p className="demo-verse" lang="zh-Hant">
            {sutra.paragraphs[0].text}
          </p>
          <a className="demo-row" href={bookPath}>
            {tx('線上閱讀全文', '在线阅读全文')}
            <ArrowRight size={15} />
          </a>
        </div>
        <div className="demo-module">
          <div className="demo-module-label">
            <Highlighter />
            {tx('讀到這一句', '读到这一句')}
          </div>
          <p lang="zh-Hant">色不異空，空不異色。</p>
          <a href={bookPath + '#verse-source'} className="demo-row">
            {tx('查看出處', '查看出处')}
            <ChevronRight size={16} />
          </a>
        </div>
      </>
    )
  if (mode === 'notes')
    return (
      <>
        <PanelHeading label={tx('閱讀手記', '阅读手记')} title={tx('留下一句經文', '留下一句经文')} />
        <div className="demo-module">
          <div className="demo-module-label">
            <Bookmark />
            {tx('《心經》摘句', '《心经》摘句')}
          </div>
          <p className="demo-verse" lang="zh-Hant">
            色即是空，空即是色。
          </p>
          <ActionLink className="demo-row" intent="notes" quote="色即是空，空即是色。">
            {tx('在 App 寫筆記', '在 App 写笔记')}
            <ArrowRight size={15} />
          </ActionLink>
        </div>
        <div className="demo-module">
          <div className="demo-module-label">
            <BookOpen />
            {tx('回到原段', '回到原段')}
          </div>
          <a className="demo-row" href={bookPath + '#' + sutra.paragraphs[1].id}>
            {tx('玄奘譯《心經》', '玄奘译《心经》')}
            <ChevronRight size={16} />
          </a>
        </div>
      </>
    )
  if (mode === 'plan')
    return (
      <>
        <PanelHeading label={tx('修學計畫', '修学计划')} title={tx('留一點時間讀經', '留一点时间读经')} />
        <div className="demo-module">
          <div className="demo-module-label">
            <CalendarDays />
            {tx('讀經安排', '读经安排')}
          </div>
          <p className="demo-line">
            <CircleCheck />
            {tx('今天・讀《心經》', '今天・读《心经》')}
          </p>
          <p className="demo-line">
            <Clock3 />
            {tx('明天・重讀摘句', '明天・重读摘句')}
          </p>
        </div>
        <div className="demo-module">
          <ActionLink className="demo-row" intent="plan">
            {tx('在 App 安排自己的計畫', '在 App 安排自己的计划')}
            <ArrowRight size={15} />
          </ActionLink>
        </div>
      </>
    )
  return (
    <>
      <PanelHeading label={tx('問塔寶', '问塔宝')} title={tx('想問哪一句？', '想问哪一句？')} />
      <div className="demo-module">
        <div className="demo-module-label">
          <MessageCircle />
          {tx('選取的經句', '选取的经句')}
        </div>
        <p className="demo-verse" lang="zh-Hant">
          色不異空，空不異色。
        </p>
        <ActionLink className="demo-row" intent="ask" quote="色不異空，空不異色。">
          {tx('在 App 問塔寶', '在 App 问塔宝')}
          <ArrowUpRight size={16} />
        </ActionLink>
      </div>
    </>
  )
}

export default function ProductDemo() {
  const { tx, motion } = useSite()
  const labels = [tx('閱讀', '阅读'), tx('筆記', '笔记'), tx('計畫', '计划'), tx('塔寶', '塔宝')]
  const [mode, setMode] = useState('read')
  const [playing, setPlaying] = useState(true)
  const [visible, setVisible] = useState(false)
  const [hover, setHover] = useState(false)
  const [focused, setFocused] = useState(false)
  const area = useRef(null)
  const tabs = useRef([])
  const id = useId()
  useEffect(() => {
    if (!window.IntersectionObserver) {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.15 })
    observer.observe(area.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!motion || !visible || !playing || hover || focused) return
    const timer = window.setInterval(() => {
      if (!document.hidden) setMode((s) => modes[(modes.indexOf(s) + 1) % modes.length])
    }, 5500)
    return () => clearInterval(timer)
  }, [motion, visible, playing, hover, focused])
  const choose = (next) => {
    setMode(next)
    setPlaying(false)
  }
  const renderTab = (m, i) => (
    <button
      key={m}
      id={id + m}
      ref={(el) => {
        tabs.current[i] = el
      }}
      type="button"
      role="tab"
      aria-selected={m === mode}
      aria-controls={id + 'panel'}
      tabIndex={m === mode ? 0 : -1}
      onClick={() => choose(m)}
      onKeyDown={(e) => {
        const delta = { ArrowRight: 1, ArrowLeft: -1, Home: -i, End: modes.length - 1 - i }[e.key]
        if (delta === undefined) return
        e.preventDefault()
        const index = (i + delta + modes.length) % modes.length
        choose(modes[index])
        tabs.current[index]?.focus()
      }}
    >
      {labels[i]}
    </button>
  )
  return (
    <div
      className="demo-wrap"
      ref={area}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setHover(true)
      }}
      onPointerLeave={() => setHover(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false)
      }}
    >
      <div className="product-window">
        <Conversation choose={choose} />
        <div className="demo-dashboard">
          <div className="demo-status" aria-hidden="true">
            <strong>9:41</strong>
            <span />
            <Signal />
            <Wifi />
            <BatteryFull />
          </div>
          <div className="demo-tab-bar" role="tablist" aria-label={tx('App 功能展示', 'App 功能展示')}>
            {modes.map(renderTab)}
          </div>
          <div
            className="demo-panel"
            key={mode}
            id={id + 'panel'}
            role="tabpanel"
            aria-labelledby={id + mode}
          >
            <ProductPanel mode={mode} />
          </div>
          <div className="demo-mobile-dock" aria-label={tx('功能捷徑', '功能快捷入口')}>
            {modes.map((m, i) => {
              const Icon = modeIcons[i]
              return (
                <button key={m} onClick={() => choose(m)} aria-pressed={mode === m}>
                  <Icon size={18} />
                  <span>{labels[i]}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
      {motion && (
        <button
          className="demo-play"
          type="button"
          aria-label={playing ? tx('暫停自動切換', '暂停自动切换') : tx('播放自動切換', '播放自动切换')}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </button>
      )}
    </div>
  )
}
