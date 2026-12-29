import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowRightLeft,
  ArrowUpRight,
  BatteryFull,
  BookOpen,
  CalendarDays,
  CalendarPlus,
  ChartNoAxesColumn,
  Headphones,
  MessageCircle,
  NotebookPen,
  Pause,
  Play,
  RotateCcw,
  Signal,
  SquarePlus,
  Wifi,
} from 'lucide-react'
import { quoteId } from './editionShared.js'
import { ActionLink } from './SiteFrame.jsx'
import { useSite } from './SiteContext.js'
import CatalogCover from './CatalogCover.jsx'
import './heart-week.css'

export function TabaoWelcome({ wrapGreeting = false }) {
  const { tx } = useSite()
  const greeting = tx(
    '塔寶在，陪您讀經解義、整理修學，也聽您說說心裡話。',
    '塔宝在，陪您读经解义、整理修学，也听您说说心里话。'
  )
  const pause = greeting.indexOf('、') + 1
  return (
    <div className="tabao-welcome">
      <img src="/site-media/tabao.webp" alt={tx('身穿綠衣的塔寶', '身穿绿衣的塔宝')} width="98" height="98" />
      <div>
        <strong>{tx('塔寶', '塔宝')}</strong>
        <p>
          {wrapGreeting ? (
            <>
              {greeting.slice(0, pause)}
              <span>{greeting.slice(pause)}</span>
            </>
          ) : (
            greeting
          )}
        </p>
      </div>
    </div>
  )
}

function BookResult() {
  const { tx, locale, bookPath, heart: sutra } = useSite()
  const title = tx(sutra.title, sutra.resources?.simplified?.title || sutra.title)
  return (
    <a className="demo-book" href={bookPath} aria-description={tx('線上閱讀全文', '在线阅读全文')}>
      <CatalogCover compact edition={sutra} simplified={locale === 'zh-cn'} />
      <div>
        <strong>{title}</strong>
        <small>{sutra.translatorName}</small>
        <small>{tx(sutra.resources?.catalog?.category, sutra.resources?.simplified?.category)}</small>
      </div>
      <ArrowRight size={17} aria-hidden="true" />
    </a>
  )
}

function PromptList({ examples, selected, choose }) {
  const { tx } = useSite()
  return (
    <div className="demo-conversation">
      <TabaoWelcome />
      <div className="demo-prompts" role="group" aria-label={tx('選擇塔寶對話', '选择塔宝对话')}>
        {examples.map((example, i) => (
          <button
            className={example.shortcut ? 'quick-task' : 'suggested-question'}
            key={example.name}
            type="button"
            aria-controls="demo-reply"
            aria-pressed={i === selected}
            onClick={() => choose(i)}
          >
            {example.shortcut ? (
              <>
                <example.Icon size={18} />
                {example.shortcut}
              </>
            ) : (
              <>
                {example.prompt}
                <ArrowRight size={17} />
              </>
            )}
          </button>
        ))}
      </div>
      <ActionLink intent="ask" className="demo-composer">
        <MessageCircle size={18} />
        {tx('在 App 問塔寶', '在 App 问塔宝')}
        <ArrowUpRight size={17} />
      </ActionLink>
    </div>
  )
}

// A sample week of practice. The trial recitations the evening before are excluded.
const week = [7, 7, 0, 7, 0, 7, 7]
const days = week.filter(Boolean).length
const total = week.reduce((a, b) => a + b)

// A home snapshot may contain just the catalogue summary, without paragraphs.
// This CBETA phrase corresponds to the first 揭帝 in the public T0251 edition.
function mantraHref(bookPath, heart) {
  const mantra = heart.paragraphs?.find((p) => p.line === '0848c21')
  return bookPath + '#' + (mantra ? quoteId(mantra, 0) : 'pT08p0848c2101-s1')
}

function PracticeWeek() {
  const { tx } = useSite()
  return (
    <>
      <div className="week-summary">
        <strong>{tx('修學日曆', '修学日历')}</strong>
        <span>
          {tx('本週', '本周')} {days} {tx('天有紀錄', '天有记录')}
        </span>
      </div>
      <div className="practice-week">
        {week.map((n, i) => (
          <div key={i} className={n ? 'recorded' : ''} style={{ '--i': i }}>
            <small>
              {tx('週', '周')}
              {'一二三四五六日'[i]}
            </small>
            <span>{n ? n + ' 遍' : '–'}</span>
          </div>
        ))}
      </div>
    </>
  )
}

function Counter({ n }) {
  return (
    <b className="figure" aria-label={String(n)}>
      <span aria-hidden="true" style={{ '--count': n }}>
        {Array.from({ length: n + 1 }, (_, i) => (
          <i key={i}>{i}</i>
        ))}
      </span>
    </b>
  )
}

function PracticeChart({ petals }) {
  return (
    <svg className="bloom" viewBox="0 0 266 114" aria-hidden="true">
      <defs>
        <radialGradient id="week-jade" cx=".32" cy=".23" r=".8">
          <stop stopColor="#edf9eb" />
          <stop offset=".32" stopColor="#92d0af" />
          <stop offset=".77" stopColor="#489979" />
          <stop offset="1" stopColor="#286d54" />
        </radialGradient>
        <linearGradient id="week-petal" x1=".25" y1=".94" x2=".74" y2="0">
          <stop stopColor="#32835d" />
          <stop offset=".46" stopColor="#80b798" />
          <stop offset="1" stopColor="#e3f2df" />
        </linearGradient>
        <radialGradient id="week-light">
          <stop stopColor="#d9eee1" stopOpacity=".7" />
          <stop offset="1" stopColor="#d9eee1" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="133" cy="58" rx="122" ry="52" fill="url(#week-light)" />
      {petals ? (
        [14, 12, 9].map((n, k) => (
          <g key={k} transform={'translate(133 57) scale(' + [1, 0.727, 0.465][k] + ')'}>
            {Array.from({ length: n }, (_, i) => (
              <g key={i} transform={'rotate(' + ((360 * i) / n + k * 15) + ')'}>
                <path
                  className="unit"
                  style={{ '--i': [0, 14, 26][k] + i }}
                  d="M0 -2 Q -20 -26 0 -54 Q 20 -26 0 -2"
                  fill="url(#week-petal)"
                  stroke="#f3faf4"
                  strokeWidth="1"
                  fillOpacity=".87"
                />
              </g>
            ))}
          </g>
        ))
      ) : (
        <>
          <ellipse cx="133" cy="57" rx="103" ry="43" fill="none" stroke="#d5e5d9" strokeWidth="1.3" />
          {Array.from({ length: total }, (_, i) => {
            const a = (2 * Math.PI * i) / total - Math.PI / 2
            return (
              <g
                key={i}
                transform={'translate(' + (133 + 103 * Math.cos(a)) + ' ' + (57 + 43 * Math.sin(a)) + ')'}
              >
                <circle
                  className="unit"
                  style={{ '--i': i }}
                  r="6.45"
                  fill="url(#week-jade)"
                  stroke="#f3f8f3"
                  strokeWidth=".6"
                />
              </g>
            )
          })}
        </>
      )}
    </svg>
  )
}

function PracticeStats() {
  const { tx } = useSite()
  const [petals, setPetals] = useState(true)
  const origin = petals ? 'petals' : 'beads'
  return (
    <>
      <div className="practice-total">
        <strong>
          持咒 <Counter n={total} /> 遍
        </strong>
        <button
          type="button"
          onClick={() => setPetals(!petals)}
          aria-label={petals ? tx('切換為串珠', '切换为串珠') : tx('切換為花瓣', '切换为花瓣')}
        >
          <img src={'/site-media/icon-' + origin + '.webp'} width="22" height="22" alt="" />
          {petals ? '花瓣' : '串珠'}
          <ArrowRightLeft size={13} />
        </button>
      </div>
      <PracticeChart key={origin} petals={petals} />
      <small className="chart-legend">
        {tx('心經心咒', '心经心咒')} · {days} 天 × 每天 7 遍
      </small>
    </>
  )
}

function conversations(tx, link) {
  const mantraStart = '揭帝　揭帝'
  const chant = tx('心經心咒', '心经心咒')
  return [
    {
      duration: 4100,
      name: tx('找經', '找经'),
      prompt: tx('幫我找《心經》，我想讀一讀。', '帮我找《心经》，我想读一读。'),
      reply: tx(
        '這是玄奘譯的《心經》。您可以一邊讀，一邊聽朗讀。',
        '这是玄奘译的《心经》。您可以一边读，一边听朗读。'
      ),
      result: <BookResult />,
      action: tx('在 App 聽經', '在 App 听经'),
      intent: 'listen',
      Icon: Headphones,
    },
    {
      duration: 5800,
      name: tx('問經', '问经'),
      prompt: tx('《心經》最後的咒語從哪裡開始？', '《心经》最后的咒语从哪里开始？'),
      reply: tx('在「即說咒曰」之後，從第一個「揭帝」開始。', '在“即说咒曰”之后，从第一个“揭帝”开始。'),
      result: (
        <a className="demo-citation" href={link} target="_blank" rel="noreferrer">
          <small>{tx('即說咒曰：', '即说咒曰：')}</small>
          <p>
            「<mark>{mantraStart}</mark>
            {tx('　般羅揭帝', '　般罗揭帝')}
            <br />
            {tx('般羅僧揭帝　菩提　莎婆訶」', '般罗僧揭帝　菩提　莎婆诃」')}
          </p>
          <span>
            {tx('回到《心經》原文', '回到《心经》原文')}
            <ArrowRight size={16} />
          </span>
        </a>
      ),
      action: tx('在 App 問塔寶', '在 App 问塔宝'),
      intent: 'ask',
      quote: mantraStart,
      Icon: MessageCircle,
    },
    {
      duration: 4800,
      name: tx('筆記', '笔记'),
      prompt: tx('我想記下來，提醒自己慢一點念。', '我想记下来，提醒自己慢一点念。'),
      reply: tx('可以在這句經文旁，給自己留一句話。', '可以在这句经文旁，给自己留一句话。'),
      result: (
        <>
          <span className="note-quote">{mantraStart}</span>
          <p className="ink">{tx('慢一點，聽清自己念的每一個字。', '慢一点，听清自己念的每一个字。')}</p>
        </>
      ),
      action: tx('在 App 寫筆記', '在 App 写笔记'),
      intent: 'notes',
      quote: mantraStart,
      Icon: NotebookPen,
    },
    {
      duration: 4400,
      name: tx('計數', '计数'),
      shortcut: tx('持咒計數', '持咒计数'),
      prompt: tx('心咒念了 7 遍，幫我記一下。', '心咒念了 7 遍，帮我记一下。'),
      reply: tx('今天念了 7 遍，請您核對後再儲存。', '今天念了 7 遍，请您核对后再保存。'),
      result: (
        <>
          <small>{tx('今天 · 待確認', '今天 · 待确认')}</small>
          <div className="demo-tally">
            <strong>{chant}</strong>
            <span>
              <Counter n={7} /> 遍
            </span>
          </div>
          <div className="row-beads" aria-hidden="true">
            {Array.from({ length: 7 }, (_, i) => (
              <i key={i} style={{ '--i': i }} />
            ))}
          </div>
        </>
      ),
      action: tx('在 App 用塔寶計數', '在 App 用塔宝计数'),
      intent: 'count',
      Icon: SquarePlus,
    },
    {
      duration: 4900,
      name: tx('計畫', '计划'),
      shortcut: tx('訂修學計畫', '订修学计划'),
      prompt: tx('從明天起，每天念 7 遍，先試一週。', '从明天起，每天念 7 遍，先试一周。'),
      reply: tx('明天是週一，先排到週日。請您確認後再儲存。', '明天是周一，先排到周日。请您确认后再保存。'),
      result: (
        <>
          <small>{tx('修學計畫 · 待確認', '修学计划 · 待确认')}</small>
          <strong>{chant}</strong>
          <p className="plan">
            {[tx('週一開始', '周一开始'), '每天 7 遍', '共 7 天'].map((s, i) => (
              <span key={i} style={{ '--i': i }}>
                {s}
              </span>
            ))}
          </p>
        </>
      ),
      action: tx('在 App 訂計畫', '在 App 订计划'),
      intent: 'plan',
      Icon: CalendarPlus,
    },
    {
      duration: 5100,
      name: tx('日曆', '日历'),
      shortcut: tx('看修學日曆', '看修学日历'),
      prompt: tx('這一週，我有哪幾天念了心咒？', '这一周，我有哪几天念了心咒？'),
      reply: tx('週一、週二、週四和週末兩天，都有持咒紀錄。', '周一、周二、周四和周末两天，都有持咒记录。'),
      result: <PracticeWeek />,
      action: tx('在 App 查看修學日曆', '在 App 查看修学日历'),
      intent: 'calendar',
      Icon: CalendarDays,
    },
    {
      duration: 5900,
      name: tx('統計', '统计'),
      shortcut: tx('看修學統計', '看修学统计'),
      prompt: tx('那這週一共念了多少遍？', '那这周一共念了多少遍？'),
      reply: tx(
        '這週一共念了 35 遍。下次讀《心經》，也記得慢一點，聽清每個字。',
        '这周一共念了 35 遍。下次读《心经》，也记得慢一点，听清每个字。'
      ),
      result: <PracticeStats />,
      action: tx('在 App 查看修學統計', '在 App 查看修学统计'),
      intent: 'statistics',
      Icon: ChartNoAxesColumn,
    },
  ]
}

function Turn({ entry, step, manual, phone, control }) {
  const { tx, motion } = useSite()
  const { prompt, reply, result, quote } = entry
  const { Icon, action, intent } =
    phone && step === 6
      ? { Icon: MessageCircle, intent: 'ask', action: tx('在 App 問塔寶', '在 App 问塔宝') }
      : entry
  let delay = manual ? 220 : step === 5 ? 1020 : 520
  const typed =
    motion &&
    Array.from(reply, (c, i) => {
      const time = delay
      delay += manual ? 16 : /[。？]/u.test(c) ? 115 : 37
      return (
        <span aria-hidden="true" key={i} style={{ animationDelay: time + 'ms' }}>
          {c}
        </span>
      )
    })
  return (
    <div className="demo-thread" style={{ '--result-delay': delay + 'ms' }}>
      {step === 5 && <div className="later">{tx('一週後', '一周后')}</div>}
      <p className="demo-question">{prompt}</p>
      <div className="demo-response">
        <div className="demo-speaker">
          <span className="tabao-portrait" aria-hidden="true" />
          <strong>{tx('塔寶', '塔宝')}</strong>
          <small>{tx('對話示範', '对话示范')}</small>
          {control}
        </div>
        <p className="demo-answer" aria-label={motion ? reply : undefined}>
          {typed || reply}
        </p>
        <div className="demo-result">{result}</div>
        <ActionLink className="demo-action" intent={intent} quote={quote}>
          <Icon size={17} />
          {action}
          <ArrowUpRight size={15} />
        </ActionLink>
      </div>
    </div>
  )
}

function StoryTabs({ items, active, choose, advance, running }) {
  const { tx } = useSite()
  const count = items.length
  function move(event, i) {
    const next = {
      ArrowRight: (i + 1) % count,
      ArrowLeft: (i + count - 1) % count,
      Home: 0,
      End: count - 1,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    choose(next)
    event.currentTarget.parentElement.children[next].focus()
  }
  return (
    <div className="timed-controls" data-running="true">
      <div className="timed-tabs" role="tablist" aria-label={tx('塔寶功能', '塔宝功能')}>
        {items.map(({ name }, i) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-controls="demo-reply"
            aria-selected={i === active}
            id={'demo-reply-' + i}
            tabIndex={i === active ? 0 : -1}
            onClick={() => choose(i)}
            onKeyDown={(e) => move(e, i)}
          >
            {name}
            {active === i && running && (
              <span className="tab-progress" aria-hidden="true" onAnimationEnd={advance} />
            )}
          </button>
        ))}
      </div>
    </div>
  )
}

function useStoryVisibility(view, motion) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    let onscreen = !window.IntersectionObserver
    // Let the existing homepage entrance reveal the demo before its first reply starts.
    let entered = !motion || performance.now() >= 980
    const sync = () => setVisible(entered && onscreen && !document.hidden)
    const timer =
      !entered &&
      setTimeout(() => {
        entered = true
        sync()
      }, 980 - performance.now())
    const observer =
      window.IntersectionObserver &&
      new IntersectionObserver(
        ([entry]) => {
          onscreen = entry.intersectionRatio >= 0.28
          sync()
        },
        { threshold: 0.28 }
      )
    observer?.observe(view.current)
    document.addEventListener('visibilitychange', sync)
    sync()
    return () => {
      if (timer) clearTimeout(timer)
      observer?.disconnect()
      document.removeEventListener('visibilitychange', sync)
    }
  }, [view, motion])
  return visible
}

export default function ProductDemo() {
  const { locale, tx, motion, bookPath, heart } = useSite()
  const [phone, setPhone] = useState(false)
  const [stage, setStage] = useState(0)
  const [mode, setMode] = useState('auto')
  const view = useRef(null)
  const visible = useStoryVisibility(view, motion)
  const link = mantraHref(bookPath, heart)
  const items = conversations(tx, link)
  const last = stage === items.length - 1
  const manual = mode === 'manual' || (mode === 'auto' && !motion)
  const paused = mode === 'paused'
  const finished = mode === 'done' || (manual && last)

  useEffect(() => {
    const small = window.matchMedia('(max-width:1023px)')
    const sync = () => setPhone(small.matches)
    small.addEventListener('change', sync)
    sync()
    return () => small.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (!motion) setMode('auto')
  }, [motion])

  function choose(i) {
    setStage(i)
    setMode('manual')
  }
  function toggle() {
    if (finished) setStage(0)
    setMode(finished || manual || paused ? 'playing' : 'paused')
  }
  function advance() {
    if (last) setMode('done')
    else setStage(stage + 1)
  }
  const label = finished
    ? '重播演示'
    : paused || manual
      ? tx('繼續演示', '继续演示')
      : tx('暫停演示', '暂停演示')
  const Control = finished ? RotateCcw : paused || manual ? Play : Pause
  const control = (
    <button className="tale-toggle" type="button" onClick={toggle}>
      <Control size={14} />
      {label}
    </button>
  )
  const pause = () => {
    if (!manual && !finished) setMode('paused')
  }
  return (
    <div
      className={
        'demo-wrap heart-week' +
        (manual ? ' manual' : '') +
        (finished ? ' done' : '') +
        (!visible || paused ? ' hold' : '')
      }
      data-nosnippet=""
      data-stage={stage}
      style={{ '--cycle': items[stage].duration + 'ms' }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') pause()
      }}
      onClick={(e) => {
        if (e.target.closest('a')) pause()
      }}
      onFocus={(e) => {
        if (e.target.matches('a:focus-visible')) pause()
      }}
    >
      <div className="product-window">
        <PromptList examples={items} selected={stage} choose={choose} />
        <div className="demo-dashboard">
          <div className="demo-status" aria-hidden="true">
            <strong>9:41</strong>
            <span />
            <Signal />
            <Wifi />
            <BatteryFull />
          </div>
          <StoryTabs
            active={stage}
            choose={choose}
            items={items}
            running={!manual && !finished}
            advance={advance}
          />
          <div
            ref={view}
            id="demo-reply"
            className="demo-panel"
            role="tabpanel"
            aria-labelledby={'demo-reply-' + stage}
            aria-live={manual ? 'polite' : 'off'}
          >
            <div key={locale + stage + manual} className="moment">
              <Turn entry={items[stage]} step={stage} manual={manual} phone={phone} control={control} />
            </div>
          </div>
          <a className="demo-mobile-read" href={stage === 1 || stage === 2 ? link : bookPath}>
            <BookOpen size={17} />
            {tx('線上閱讀《心經》', '在线阅读《心经》')}
            <ArrowRight size={16} />
          </a>
        </div>
      </div>
    </div>
  )
}
