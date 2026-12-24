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
  Signal,
  SquarePlus,
  Wifi,
} from 'lucide-react'
import { quoteId } from './editionShared.js'
import { ActionLink } from './SiteFrame.jsx'
import { useSite } from './SiteContext.js'
import TimedTabs from './TimedTabs.jsx'
import CatalogCover from './CatalogCover.jsx'

export function TabaoWelcome() {
  const { tx } = useSite()
  return (
    <div className="tabao-welcome">
      <img src="/site-media/tabao.webp" alt={tx('身穿綠衣的塔寶', '身穿绿衣的塔宝')} width="98" height="98" />
      <div>
        <strong>{tx('塔寶', '塔宝')}</strong>
        <p>
          {tx(
            '塔寶在，陪您讀經解義、整理修學，也聽您說說心裡話。',
            '塔宝在，陪您读经解义、整理修学，也听您说说心里话。'
          )}
        </p>
      </div>
    </div>
  )
}

// Both clips visualize 324 recitations from the same App practice example.
function PracticeChart({ mode }) {
  const { motion } = useSite()
  const ref = useRef(null)
  const [still, setStill] = useState(false)
  const source = '/site-media/practice-324-' + mode

  useEffect(() => {
    const video = ref.current
    if (!video) return
    let observer
    const play = () => video.play().catch(() => setStill(true))
    const appear = video.closest('.demo-result').getAnimations()[0]
    // Wait for the reply and for the chart itself to enter the viewport.
    Promise.resolve(appear?.finished)
      .then(() => {
        if (!video.isConnected) return
        if (!window.IntersectionObserver) return play()
        observer = new IntersectionObserver(
          ([entry]) => {
            if (entry.intersectionRatio < 0.5) return
            observer.disconnect()
            play()
          },
          { threshold: 0.5 }
        )
        observer.observe(video)
      })
      .catch(() => {})
    return () => observer?.disconnect()
  }, [motion])

  return motion && !still ? (
    <video
      ref={ref}
      className="practice-chart"
      src={source + '.mp4'}
      muted
      playsInline
      preload="auto"
      aria-hidden="true"
      onError={() => setStill(true)}
    />
  ) : (
    <img className="practice-chart" src={source + '.webp'} width="744" height="360" alt="" />
  )
}

function PracticeWeek() {
  const { tx } = useSite()
  const days = ['一', '二', '三', '四', '五', '六', '日']
  return (
    <>
      <div className="week-summary">
        <strong>{tx('修學日曆', '修学日历')}</strong>
        <span>{tx('本週修學 3 日', '本周修学 3 日')}</span>
      </div>
      <div className="practice-week" aria-hidden="true">
        {days.map((day, i) => (
          <div key={day} className={[0, 2, 4].includes(i) ? 'recorded' : ''}>
            <small>{day}</small>
            {i + 1}
          </div>
        ))}
      </div>
    </>
  )
}

function PracticeStats({ petals, onSwitch }) {
  const { tx } = useSite()
  const mode = petals ? 'petals' : 'beads'
  const switchLabel = petals ? tx('切換為佛珠', '切换为佛珠') : tx('切換為花瓣', '切换为花瓣')
  return (
    <>
      <div className="practice-total">
        <strong>念佛 324 遍</strong>
        <button type="button" onClick={onSwitch} aria-label={switchLabel} title={switchLabel}>
          <img src={'/site-media/icon-' + mode + '.webp'} width="22" height="22" alt="" />
          {petals ? '花瓣' : tx('串聯', '串联')}
          <ArrowRightLeft size={13} aria-hidden="true" />
        </button>
      </div>
      <PracticeChart key={mode} mode={mode} />
      <small className="chart-legend">
        {petals
          ? tx('每片花瓣 10 遍，最後一片 4 遍', '每片花瓣 10 遍，最后一片 4 遍')
          : tx('每顆佛珠 10 遍，最後一顆 4 遍', '每颗佛珠 10 遍，最后一颗 4 遍')}
      </small>
    </>
  )
}

function BookResult() {
  const { tx, locale, bookPath, heart: sutra } = useSite()
  const title = tx(sutra.title, sutra.resources?.simplified?.title || sutra.title)
  return (
    <a
      className="demo-book"
      href={bookPath}
      aria-description={tx('線上閱讀全文', '在线阅读全文')}
    >
      <CatalogCover edition={sutra} simplified={locale === 'zh-cn'} />
      <div>
        <strong>{title}</strong>
        <small>{sutra.translatorName}</small>
        <small>{tx(sutra.resources?.catalog?.category, sutra.resources?.simplified?.category)}</small>
      </div>
      <ArrowRight size={17} aria-hidden="true" />
    </a>
  )
}

function conversations(tx, bookPath, sutra, stats) {
  const anchor = sutra.citationAnchor || (sutra.paragraphs ? quoteId(sutra.paragraphs[0], 1) : 'text')
  return [
    {
      name: tx('找經', '找经'),
      prompt: tx('幫我找《心經》，我想先讀再聽。', '帮我找《心经》，我想先读再听。'),
      reply: tx(
        '這是玄奘譯的《心經》。打開就能讀全文、聽朗讀，也可以逐段看白話。',
        '这是玄奘译的《心经》。打开就能读全文、听朗读，也可以逐段看白话。'
      ),
      result: <BookResult />,
      action: tx('在 App 聽經', '在 App 听经'),
      intent: 'listen',
      Icon: Headphones,
    },
    {
      name: tx('問經', '问经'),
      prompt: tx('「照見五蘊皆空」裡的五蘊是什麼？', '“照见五蕴皆空”里的五蕴是什么？'),
      reply: tx(
        '五蘊指色、受、想、行、識。《心經》先說色與空，接著說「受、想、行、識，亦復如是」。',
        '五蕴指色、受、想、行、识。《心经》先说色与空，接着说“受、想、行、识，亦复如是”。'
      ),
      result: (
        <a className="demo-citation" href={bookPath + '#' + anchor}>
          <p lang="zh-Hant">照見五蘊皆空，度一切苦厄。</p>
          <span>
            {tx('回到《心經》原文', '回到《心经》原文')} <ArrowRight size={16} />
          </span>
        </a>
      ),
      action: tx('在 App 問塔寶', '在 App 问塔宝'),
      intent: 'ask',
      quote: '照見五蘊皆空',
      Icon: MessageCircle,
    },
    {
      name: tx('筆記', '笔记'),
      prompt: tx('「心無罣礙」讓我想到，放不下時先停一停。', '“心无罣碍”让我想到，放不下时先停一停。'),
      reply: tx(
        '這句出自《心經》。可以連同今天的體會，寫在經句旁邊。',
        '这句出自《心经》。可以连同今天的体会，写在经句旁边。'
      ),
      result: (
        <>
          <span className="note-quote" lang="zh-Hant">
            心無罣礙
          </span>
          <p>
            {tx(
              '遇到放不下的事，先停一停，看看自己在擔心什麼。',
              '遇到放不下的事，先停一停，看看自己在担心什么。'
            )}
          </p>
        </>
      ),
      action: tx('在 App 寫筆記', '在 App 写笔记'),
      intent: 'notes',
      quote: '心無罣礙',
      Icon: NotebookPen,
    },
    {
      name: tx('計數', '计数'),
      shortcut: tx('念佛計數', '念佛计数'),
      prompt: tx('今天念了 108 遍阿彌陀佛，幫我記下來。', '今天念了 108 遍阿弥陀佛，帮我记下来。'),
      reply: tx(
        '確認後就能儲存。下次也可以選「現在開始計數」，邊念邊記。',
        '确认后就能保存。下次也可以选“现在开始计数”，边念边记。'
      ),
      result: (
        <>
          <small>{tx('本次新增 · 今天', '本次新增 · 今天')}</small>
          <div className="demo-tally">
            <strong>{tx('阿彌陀佛', '阿弥陀佛')}</strong>
            <span>
              <b>108</b> 遍
            </span>
          </div>
        </>
      ),
      action: tx('在 App 用塔寶計數', '在 App 用塔宝计数'),
      intent: 'count',
      Icon: SquarePlus,
    },
    {
      name: tx('計畫', '计划'),
      shortcut: tx('訂修學計畫', '订修学计划'),
      prompt: tx(
        '我想從明天起，每天讀一遍《心經》，先讀七天。',
        '我想从明天起，每天读一遍《心经》，先读七天。'
      ),
      reply: tx(
        '這樣安排可以嗎？日期和遍數都可以在儲存前調整。',
        '这样安排可以吗？日期和遍数都可以在保存前调整。'
      ),
      result: (
        <>
          <small>{tx('修學計畫', '修学计划')}</small>
          <strong>{tx('讀誦《心經》', '读诵《心经》')}</strong>
          <p>{tx('明天開始 · 每日 1 遍 · 共 7 天', '明天开始 · 每日 1 遍 · 共 7 天')}</p>
        </>
      ),
      action: tx('在 App 訂計畫', '在 App 订计划'),
      intent: 'plan',
      Icon: CalendarPlus,
    },
    {
      name: tx('日曆', '日历'),
      shortcut: tx('看修學日曆', '看修学日历'),
      prompt: tx('這週哪幾天有修學紀錄？', '这周哪几天有修学记录？'),
      reply: tx(
        '週一、週三和週五。打開日曆，點日期就能看當天的紀錄。',
        '周一、周三和周五。打开日历，点日期就能看当天的记录。'
      ),
      result: <PracticeWeek />,
      action: tx('在 App 查看修學日曆', '在 App 查看修学日历'),
      intent: 'calendar',
      Icon: CalendarDays,
    },
    {
      name: tx('統計', '统计'),
      shortcut: tx('看修學統計', '看修学统计'),
      prompt: tx('這週我念了幾遍佛號？', '这周我念了几遍佛号？'),
      reply: tx('您這週念了 324 遍阿彌陀佛。', '您这周念了 324 遍阿弥陀佛。'),
      result: stats,
      action: tx('在 App 查看修學統計', '在 App 查看修学统计'),
      intent: 'statistics',
      Icon: ChartNoAxesColumn,
    },
  ]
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

export default function ProductDemo() {
  const { tx, motion, bookPath, heart } = useSite()
  const [selected, setSelected] = useState(0)
  const [petals, setPetals] = useState(true)
  const view = useRef(null)
  const examples = conversations(tx, bookPath, heart, <PracticeStats petals={petals} onSwitch={() => setPetals(!petals)} />)
  const { name, prompt, reply, result, Icon, intent, quote, action } = examples[selected]
  let delay = 550
  const typed =
    motion &&
    Array.from(reply, (char, i) => {
      const glyph = (
        <span key={i} style={{ animationDelay: delay + 'ms' }}>
          {char}
        </span>
      )
      delay += /[。！？]/u.test(char) ? 175 : 57
      return glyph
    })
  return (
    <div className="demo-wrap auto-slides" data-nosnippet="">
      <div className="product-window">
        <PromptList examples={examples} selected={selected} choose={setSelected} />
        <div className="demo-dashboard" ref={view}>
          <div className="demo-status" aria-hidden="true">
            <strong>9:41</strong>
            <span />
            <Signal />
            <Wifi />
            <BatteryFull />
          </div>
          <TimedTabs
            toggleOnActive
            clockKey={petals}
            labels={examples.map((example) => example.name)}
            label={tx('塔寶對話示範', '塔宝对话示范')}
            selected={selected}
            onSelect={setSelected}
            panel="demo-reply"
            view={view}
            duration={10}
          />
          <div
            className="demo-panel"
            id="demo-reply"
            role="tabpanel"
            aria-labelledby={'demo-reply-' + selected}
          >
            <div className="demo-thread" key={name}>
              <p className="demo-question">{prompt}</p>
              <div className="demo-response" style={{ '--result-delay': delay + 'ms' }}>
                <div className="demo-speaker">
                  <span className="tabao-portrait" aria-hidden="true" />
                  <strong>{tx('塔寶', '塔宝')}</strong>
                  <small>{tx('對話示範', '对话示范')}</small>
                </div>
                <p className="demo-answer">{typed || reply}</p>
                <div className="demo-result">{result}</div>
                <ActionLink className="demo-action" intent={intent} quote={quote}>
                  <Icon size={17} />
                  {action}
                  <ArrowUpRight size={15} />
                </ActionLink>
              </div>
            </div>
          </div>
          <a className="demo-mobile-read" href={bookPath}>
            <BookOpen size={17} />
            {tx('線上閱讀《心經》', '在线阅读《心经》')}
            <ArrowRight size={16} />
          </a>
        </div>
      </div>
    </div>
  )
}
