import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { FOOTER_SOCIAL_CHANNELS } from '../content/footerSocialChannels.js'
import { MARKETING_ORIGIN } from '../lib/marketingSeo.js'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bookmark,
  CalendarDays,
  Check,
  Feather,
  BookMarked,
  Pause,
  Play,
  SquarePlus,
  Sun,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Moon,
  Sunset,
  Sunrise,
  TrainFront,
  BookOpenText,
  Headphones,
  MessageCircle,
  NotebookPen,
} from 'lucide-react'
import { ActionLink, ArrowLink, Daylight, SectionTitle } from './SiteFrame.jsx'
import { Community, InlinePlayer, ReadingDirectory, ReadingEntry } from './HomeEntries.jsx'
import { hasStoredProgress } from './editionShared.js'
import { useSite } from './SiteContext.js'
import ProductDemo, { TabaoWelcome } from './ProductDemo.jsx'
import TimedTabs from './TimedTabs.jsx'
import './home.css'
import './reading-daily.css'

const scenes = {
  worktable: ['清晨，讀者在茶杯旁用手機讀經', '清晨，读者在茶杯旁用手机读经'],
  'train-listening': ['通勤者坐在列車窗邊，手持手機，戴著耳機聽《心經》', '通勤者坐在列车窗边，手持手机，戴着耳机听《心经》'],
  evening: ['讀者在檯燈下寫筆記，讀過的書放在手邊', '读者在台灯下写笔记，读过的书放在手边'],
  'by-window': ['讀者面向手機，輕點螢幕向塔寶提問', '读者面向手机，轻点屏幕向塔宝提问'],
  'turning-page': ['讀者攤開經書，一手輕輕翻起書頁', '读者摊开经书，一手轻轻翻起书页'],
  'quiet-room': ['在家持咒時，修學者用手指撥動念珠計數', '在家持咒时，修学者用手指拨动念珠计数'],
}

function SceneArt({
  name,
  sizes = '(max-width: 760px) min(430px, 92vw), min(355px, 30vw)',
  ...props
}) {
  const { tx } = useSite()
  const [traditional, simplified] = scenes[name]
  const asset = '/site-media/reading-scenes/p1-20261206/' + name
  const full = asset + '-840.png'
  const small = asset + '-420.png'
  return (
    <img
      src={full}
      srcSet={small + ' 420w, ' + full + ' 840w'}
      sizes={sizes}
      alt={tx(traditional, simplified)}
      width="840"
      height="840"
      loading="lazy"
      decoding="async"
      {...props}
    />
  )
}

function followReading(section) {
  const find = selector => section.querySelector(selector)
  const stage = find('.scroll-stage')
  const first = find('.first')
  const book = find('.dictionary-detail')
  const verse = find('.dictionary-verse')
  const entry = find('.dictionary-entry')
  const intro = find('.scroll-stage > p')
  const glyphs = [...intro.querySelectorAll('i,svg')]
  const heading = intro.querySelectorAll('b i').length
  const second = find('.second')
  const welcome = find('.tabao-welcome')
  const ask = find('.suggested-question')
  const narrow = matchMedia('(max-width: 760px)')
  const clamp = x => Math.min(1, Math.max(0, x))
  const ease = x => x * x * (3 - 2 * x)
  const move = (node, x, y) => { node.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)' }
  let frame = 0
  section.dataset.motion = 'on'

  function update() {
    frame = 0
    const h = window.innerHeight
    // Zero is where the stage sticks. Measure the lead-in and reveal in viewport heights.
    const s = -section.getBoundingClientRect().top / h
    const height = stage.offsetHeight
    const bodyHeight = book.offsetHeight - verse.offsetHeight
    const phone = narrow.matches
    const progress = (a, b) => ease(clamp((s - a) / (b - a)))
    const distance = phone ? 0 : Math.min(134, (section.clientWidth - first.offsetWidth) / 2 - 44)
    const across = progress(-.34, .075)
    const tuck = (phone ? 60 : 72) * (1 - progress(-.305, -.018))
    const drawer = progress(-.485, -.347)

    // Keep scrolling naturally if the three elements cannot fit below the header.
    section.classList.toggle('flowing', height > h + 1)
    move(first, distance * across, (phone ? 7 : 13) - across * (phone ? 9 : 17) - tuck)
    verse.style.setProperty('--inked', 100 * progress(-.57, -.443) + '%')
    book.style.clipPath = 'inset(0 0 ' + (1 - drawer) * bodyHeight + 'px 0 round ' + (phone ? 21 : 26) + 'px)'
    entry.style.opacity = progress(-.49, -.365)
    move(entry, 0, -10 * (1 - drawer))

    const titleBase = .25 * progress(-.316, -.265)
    const textBase = .21 * progress(-.138, -.023)
    const tip = clamp((s + .299) / .493) * (glyphs.length + 5)
    glyphs.forEach((node, i) => {
      const base = i < heading ? titleBase : textBase
      node.style.opacity = base + (1 - base) * ease(clamp((tip - i) / 5))
    })
    move(intro, 0, 18 * (1 - progress(-.34, .12)) - 6 * progress(.12, .295) - tuck)

    const show = progress(.127, .224)
    const portrait = progress(.131, .206)
    const prompt = progress(.193, .266)
    second.style.opacity = show
    move(second, phone ? 0 : -distance - 24 * (1 - show), (phone ? 36 : 54) * (1 - show) - 7 * progress(.16, .32))
    welcome.style.opacity = portrait
    move(welcome, 0, 9 * (1 - portrait))
    ask.style.opacity = prompt
    move(ask, 0, 11 * (1 - prompt))
    entry.style.pointerEvents = drawer < .9 ? 'none' : ''
    ask.style.pointerEvents = prompt < .5 ? 'none' : ''
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update)
  }
  const observer = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      schedule()
      window.addEventListener('scroll', schedule, { passive: true })
    } else window.removeEventListener('scroll', schedule)
  }, { rootMargin: '50% 0px' })
  observer.observe(section)
  const resize = new ResizeObserver(schedule)
  resize.observe(stage)
  window.addEventListener('resize', schedule)
  update()
  return () => {
    observer.disconnect()
    resize.disconnect()
    window.removeEventListener('resize', schedule)
    window.removeEventListener('scroll', schedule)
    cancelAnimationFrame(frame)
    section.classList.remove('flowing')
    delete section.dataset.motion
    for (const node of [first, book, verse, entry, intro, ...glyphs, second, welcome, ask]) {
      node.removeAttribute('style')
    }
  }
}

function ScrollStory() {
  const { tx, motion, locale } = useSite()
  const container = useRef(null)
  const question = [tx('讀到「照見五蘊皆空」，', '读到“照见五蕴皆空”，'), tx('想知道五蘊是什麼？', '想知道五蕴是什么？')]
  const parts = [
    { text: tx('選取經文', '选中经文') },
    { text: tx('查詞典', '查词典'), tone: 'sepia', Icon: BookMarked },
    { text: '，也可以' },
    { text: tx('問塔寶', '问塔宝'), tone: 'mint', Icon: MessageCircle },
    { text: '，' },
    { text: tx('這一句和自己的生活有什麼關係。', '这一句和自己的生活有什么关系。'), tone: 'tail' },
  ]
  const title = question.join('') + parts.map(part => part.text).join('')
  const letters = text => [...text].map((ch, i) => <i key={i}>{ch}</i>)
  useLayoutEffect(() => {
    if (motion && window.IntersectionObserver && window.ResizeObserver) return followReading(container.current)
  }, [motion, locale])
  return (
    <section className="scroll-story" ref={container}>
      <div className="scroll-stage">
        <div className="scroll-photo first">
          <div className="dictionary-detail">
            <p className="dictionary-verse" lang="zh-Hant">
              照見<mark>五蘊</mark>皆空，度一切苦厄。
            </p>
            <div className="dictionary-entry">
              <div>
                <strong>{tx('五蘊', '五蕴')}</strong>
                <ActionLink
                  className="dictionary-ask"
                  intent="ask"
                  quote="照見五蘊皆空"
                  aria-label={tx('在 App 問塔寶「五蘊」', '在 App 问塔宝“五蕴”')}
                >
                  <span className="tabao-outline" aria-hidden="true" />
                  {tx('問塔寶', '问塔宝')}
                </ActionLink>
              </div>
              <p lang="zh-Hant"><span>【術語】色受想行識之五法，</span><span>皆積集為性者，故云五蘊。</span></p>
              <small lang="zh-Hant">《丁福保佛學大辭典》</small>
            </div>
          </div>
        </div>
        <p>
          <span className="sr-only">{title}</span>
          <b aria-hidden="true">{question.map((line, i) => <span key={i}>{letters(line)}</span>)}</b>
          {parts.map(({ text, tone, Icon }, part) => (
            <span className={tone} key={part} aria-hidden="true">
              {Icon && <Icon />}
              {letters(text)}
            </span>
          ))}
        </p>
        <div className="scroll-photo second">
          <div className="tabao-detail">
            <TabaoWelcome wrapGreeting />
            <ActionLink
              intent="ask"
              quote="照見五蘊皆空"
              className="suggested-question"
              aria-description={tx('在 App 問塔寶', '在 App 问塔宝')}
            >
              {tx('怎麼從生活中理解「五蘊」？', '怎么从生活中理解“五蕴”？')}
              <ArrowUpRight size={16} />
            </ActionLink>
          </div>
        </div>
      </div>
    </section>
  )
}

function railSlot(index, position, count) {
  return ((((index - position + count * 1.5) % count) + count) % count) - count / 2
}

function SceneHint({ item, active }) {
  const { tx } = useSite()
  const { art, Hint, hint, example, intent, verse } = item
  const classes = ['slip', active && 'on', art === 'turning-page' && 'right contrast', (intent === 'count' || verse) && 'right']
  const className = classes.filter(Boolean).join(' ')
  const sample = (
    <>
      <span>
        {Hint ? <Hint size={17} aria-hidden="true" /> : <img src="/site-media/tabao.webp" alt="" width="23" height="23" />}
        {hint}
      </span>
      <b>
        {art === 'train-listening' && (
          <i className="meter" aria-hidden="true">
            {[5, 9, 15, 10, 17, 8, 12, 6].map((height, i) => (
              <u key={i} style={{ height, animationDelay: -i * 0.3 + 's' }} />
            ))}
          </i>
        )}
        {intent === 'count' ? (
          <><i className="daily-count">108</i> 遍</>
        ) : example}
        {art === 'turning-page' && (
          <><ArrowRight size={15} aria-hidden="true" /><i className="word">{tx('心沒有罣礙', '心没有挂碍')}</i></>
        )}
        {art === 'evening' && <i className="mark" aria-hidden="true" />}
      </b>
    </>
  )
  return (
    <>
      {verse && (
        <div className={active ? 'slip source-verse on' : 'slip source-verse'} aria-hidden={!active}>
          <span><BookOpen size={17} aria-hidden="true" />{tx('經文', '经文')}</span>
          <b>{verse}</b>
        </div>
      )}
      {intent && intent !== 'notes' && active ? (
        <ActionLink intent={intent} className={className}>{sample}</ActionLink>
      ) : (
        <div className={className} aria-hidden={!active}>{sample}</div>
      )}
    </>
  )
}

function watchReadingProgress(refresh) {
  window.addEventListener('pageshow', refresh)
  window.addEventListener('storage', refresh)
  return () => {
    window.removeEventListener('pageshow', refresh)
    window.removeEventListener('storage', refresh)
  }
}

function ReadingDaily({ playing, setPlaying }) {
  const { tx, motion, libraryPath, bookPath, heart, hydrating } = useSite()
  const initialHash = useRef(useLocation().hash)
  const resume = useSyncExternalStore(watchReadingProgress, () => !!heart && hasStoredProgress(heart), () => false)
  const slides = [
    {
      art: 'worktable', Icon: Sunrise, label: tx('清晨 · 晨讀', '清晨 · 晨读'), side: tx('晨讀', '晨读'),
      title: tx('接著昨天那一段，慢慢讀。', '接着昨天那一段，慢慢读。'),
      body: tx('汝塔記得您上次讀到的地方。', '汝塔记得您上次读到的地方。'),
      Hint: Bookmark, hint: tx('上次讀到', '上次读到'),
      example: resume ? tx('《心經》', '《心经》') : tx('照見五蘊皆空', '照见五蕴皆空'),
      action: resume ? tx('繼續讀《心經》', '继续读《心经》') : tx('讀《心經》這一段', '读《心经》这一段'),
      // An explicit fragment overrides saved progress. Leave restoration to the reader until storage is known.
      href: !bookPath || hydrating || resume ? bookPath : bookPath + '#' + (heart.paragraphs?.[0]?.id || 'pT08p0848c0601'),
      colors: { '--a': '#ffedca', '--b': '#d8f4e6' },
    },
    {
      art: 'turning-page', Icon: BookOpen, label: tx('靜心 · 讀經', '静心 · 读经'), side: tx('讀經', '读经'),
      title: tx('一字一句，讀懂經典。', '一字一句，读懂经典。'),
      body: tx('對照原文與白話，按自己的步調慢慢讀。', '对照原文与白话，按自己的节奏慢慢读。'),
      Hint: BookOpenText, hint: tx('白話對照', '白话对照'), example: tx('心無罣礙', '心无罣碍'),
      action: tx('對照讀《心經》', '对照读《心经》'), href: bookPath,
      colors: { '--a': '#f6efcc', '--b': '#dcefe3' },
    },
    {
      art: 'train-listening', Icon: TrainFront, label: tx('通勤 · 聽經', '通勤 · 听经'), side: tx('聽經', '听经'),
      title: tx('在路上，聽一段《心經》。', '在路上，听一段《心经》。'),
      body: tx('通勤時不方便看手機，也能聽經。', '通勤时不方便看手机，也能听经。'),
      Hint: Headphones, hint: tx('聽經', '听经'), example: tx('《心經》', '《心经》'),
      action: tx('試聽《心經》', '试听《心经》'),
      colors: { '--a': '#e2f2fa', '--b': '#e1f7eb' },
    },
    {
      art: 'by-window', Icon: MessageCircle, label: tx('有疑問 · 問塔寶', '有疑问 · 问塔宝'), side: tx('問塔寶', '问塔宝'),
      title: tx('讀不懂的地方，隨時問。', '读不懂的地方，随时问。'),
      body: tx('選取一句經文，帶著上下文問塔寶。', '选中一句经文，带着上下文问塔宝。'),
      intent: 'ask', hint: tx('問塔寶', '问塔宝'), example: tx('「五蘊」是什麼？', '“五蕴”是什么？'),
      action: tx('在 App 問塔寶', '在 App 问塔宝'),
      verse: tx('照見五蘊皆空', '照见五蕴皆空'),
      colors: { '--a': '#e1f7e6', '--b': '#fef0d6' },
    },
    {
      art: 'quiet-room', Icon: Sunset, label: tx('晚課 · 持咒', '晚课 · 持咒'), side: '持咒',
      title: tx('專心持咒，安心記錄。', '专心持咒，安心记录。'),
      body: tx('持咒後，請塔寶記下今天的遍數。', '持咒后，请塔宝记下今天的遍数。'),
      intent: 'count', Hint: CircleDot, hint: '今日持咒',
      action: tx('在 App 記錄遍數', '在 App 记录遍数'),
      colors: { '--a': '#ffe7d1', '--b': '#edeafc' },
    },
    {
      art: 'evening', Icon: Moon, label: tx('睡前 · 筆記', '睡前 · 笔记'), side: tx('筆記', '笔记'),
      title: tx('留住今天觸動您的那一句。', '留住今天触动您的那一句。'),
      body: tx('記下讀經時的體會，下次翻開依然找得到。', '记下读经时的体会，下次翻开依然找得到。'),
      Hint: NotebookPen, hint: tx('我的筆記', '我的笔记'), example: tx('放不下時，先停一停。', '放不下时，先停一停。'),
      action: tx('在 App 寫筆記', '在 App 写笔记'), intent: 'notes',
      verse: tx('心無罣礙', '心无罣碍'),
      colors: { '--a': '#fff0d8', '--b': '#e5e7fb' },
    },
  ]
  const rail = useRef(null)
  const position = useRef(0)
  const frame = useRef()
  const drag = useRef(null)
  const [selected, setSelected] = useState(0)
  const [paused, setPaused] = useState(false)
  const count = slides.length
  const current = slides[selected]
  const ActionIcon = current.Hint || MessageCircle
  const label = tx('閱讀日常', '阅读日常')

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  // The preceding scroll story gains its sticky height after hydration.
  useLayoutEffect(() => {
    const hash = initialHash.current
    if (hydrating || (hash !== '#remember' && hash !== '#scenes')) return
    if (!motion && !matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = requestAnimationFrame(() => {
      initialHash.current = ''
      document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
    })
    return () => cancelAnimationFrame(id)
  }, [hydrating, motion])

  // Keep the fractional position on the rail so the rest of the page stays still during a drag.
  function paint(value) {
    position.current = value
    Array.from(rail.current.children).forEach((node, i) => {
      const slot = railSlot(i, value, count)
      node.style.setProperty('--slot', slot)
      node.style.setProperty('--distance', Math.abs(slot))
    })
  }
  function go(index, manual = true) {
    if (manual) setPaused(true)
    cancelAnimationFrame(frame.current)
    const from = position.current
    const delta = railSlot(index, from, count)
    const target = (index % count + count) % count
    if (target !== selected && playing === 'daily') setPlaying(null)
    setSelected(target)
    if (!motion || Math.abs(delta) < 0.001) return paint(target)
    const start = performance.now()
    const duration = Math.min(1060, 650 + Math.abs(delta) * 115)
    const step = now => {
      const t = Math.max(0, (now - start) / duration)
      if (t >= 1) return paint(target)
      paint(from + delta * (1 - (1 - t) ** 4 * (1 + 4 * t)))
      frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }
  function startDrag(e) {
    if (!e.isPrimary || e.button !== 0) return
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: e.timeStamp }
  }
  function slide(e) {
    const d = drag.current
    if (d?.id !== e.pointerId) return
    const dx = d.x - e.clientX
    if (!d.moved) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(d.y - e.clientY)) return
      e.currentTarget.setPointerCapture(e.pointerId)
      cancelAnimationFrame(frame.current)
      setPaused(true)
      d.moved = true
      d.origin = position.current
      const width = rail.current.clientWidth
      d.step = width <= 760 ? Math.min(width * 0.39, 221) : Math.min(width * 0.32, 447)
    }
    paint(d.origin + dx / d.step)
  }
  function release(e) {
    const d = drag.current
    if (d?.id !== e.pointerId) return
    drag.current = null
    if (!d.moved) return
    const delta = position.current - d.origin
    const fast = Math.abs(delta * d.step) > (e.timeStamp - d.start) * 0.35
    const offset = Math.round(delta) || (Math.abs(delta) > 0.18 || fast ? Math.sign(delta) : 0)
    go(Math.round(d.origin) + offset)
  }

  return (
    <section id="remember" aria-labelledby="daily-title">
      <article id="scenes" aria-label={label} aria-roledescription={tx('輪播', '轮播')}>
        <div className="eyebrow"><BookOpen size={18} aria-hidden="true" />{label}</div>
        <h2 id="daily-title">{tx('讓經典走進日常。', '让经典走进日常。')}</h2>
        <p className="intro">{tx('每天留一點時間，讀經，也讀懂自己。', '每天留一点时间，读经，也读懂自己。')}</p>
        <div className="daily-controls">
          <TimedTabs
            label={label}
            panel="scene-panel"
            view={rail}
            labels={slides.map(item => <><item.Icon size={18} aria-hidden="true" /><span>{item.label}</span></>)}
            selected={selected}
            paused={paused}
            onSelect={go}
            onPause={() => setPaused(true)}
            onAdvance={() => go(selected + 1, false)}
          />
          {motion && (
            <button type="button" className="daily-toggle" aria-controls="scene-panel" onClick={() => setPaused(!paused)}>
              {paused ? <Play size={14} /> : <Pause size={14} />}
              {paused ? tx('自動輪播', '自动轮播') : tx('暫停輪播', '暂停轮播')}
            </button>
          )}
        </div>
        <div
          className="panel"
          role="tabpanel"
          id="scene-panel"
          aria-labelledby={'scene-panel-' + selected}
          onFocus={event => { if (event.target.matches(':focus-visible')) setPaused(true) }}
        >
          <div className="stage">
            {slides.map(({ art, colors }, i) => (
              <div key={art} className={selected === i ? 'glow on' : 'glow'} style={colors} />
            ))}
            <div
              className="daily-rail"
              ref={rail}
              onPointerDown={startDrag}
              onPointerMove={slide}
              onPointerUp={release}
              onPointerCancel={release}
              onLostPointerCapture={release}
            >
              {slides.map((item, i) => {
                const { art, Icon, label, side } = item
                const slot = railSlot(i, 0, count)
                const near = Math.abs(railSlot(i, selected, count)) === 1
                return (
                  <button
                    type="button"
                    key={art}
                    className={near ? 'scene near' : 'scene'}
                    aria-label={near ? label : undefined}
                    aria-hidden={!near && selected !== i}
                    disabled={!near}
                    style={{ '--slot': slot, '--distance': Math.abs(slot) }}
                    onClick={() => go(i)}
                  >
                    <SceneArt name={art} sizes="(max-width: 760px) 54vw, min(32vw, 436px)" draggable={false} />
                    <span className="side-name" aria-hidden="true"><Icon size={16} />{side}</span>
                  </button>
                )
              })}
            </div>
            <div className="samples">
              {slides.map((item, i) => <SceneHint key={item.art} item={item} active={i === selected} />)}
            </div>
            <button type="button" className="circle back" aria-label={tx('上一個場景', '上一个场景')} onClick={() => go(selected - 1)}>
              <ChevronLeft size={21} />
            </button>
            <button type="button" className="circle next" aria-label={tx('下一個場景', '下一个场景')} onClick={() => go(selected + 1)}>
              <ChevronRight size={21} />
            </button>
          </div>
          <div className="copy" aria-live={paused || !motion ? 'polite' : 'off'}>
            <div key={current.art}>
              <h3>{current.title}</h3>
              <p>{current.body}</p>
            </div>
          </div>
        </div>
        <div className="actions" onFocus={() => setPaused(true)} onPointerDown={() => setPaused(true)}>
          {current.intent ? (
            <ActionLink intent={current.intent} className="daily-action">
              <ActionIcon size={18} aria-hidden="true" />{current.action}<ArrowUpRight size={18} aria-hidden="true" />
            </ActionLink>
          ) : !bookPath ? (
            <a className="daily-action" href={libraryPath}>{tx('線上閱讀經典', '在线阅读经典')}</a>
          ) : current.href ? (
            <a className="daily-action" href={current.href}>
              <ActionIcon size={18} aria-hidden="true" />{current.action}
            </a>
          ) : playing === 'daily' ? (
            <InlinePlayer path={bookPath} title={current.example} close={() => setPlaying(null)} />
          ) : (
            <button type="button" className="daily-action" onClick={() => setPlaying('daily')}>
              <Headphones size={18} aria-hidden="true" />{current.action}<small>1:36</small>
            </button>
          )}
        </div>
      </article>
    </section>
  )
}

function ReadingFeature() {
  const { tx, libraryPath } = useSite()
  return (
    <section className="site-section reading-entry" id="try-reading" aria-labelledby="reading-entry-title">
      <div className="reading-entry-panel">
        <div className="reading-entry-copy">
          <h2 id="reading-entry-title">
            {tx('從一句經文，', '从一句经文，')}<br />
            {tx('開始今天的修學。', '开始今天的修学。')}
          </h2>
          <p>
            {tx('隨時讀經、聽經，', '随时读经、听经，')}<br />
            {tx('遇到不懂的地方，也可以問問塔寶。', '遇到不懂的地方，也可以问问塔宝。')}
          </p>
          <div className="reading-actions">
            <ActionLink>
              {tx('下載汝塔 App', '下载汝塔 App')}<ArrowRight size={19} aria-hidden="true" />
            </ActionLink>
            <a className="secondary" href={libraryPath}>
              {tx('線上閱讀經典', '在线阅读经典')}<ArrowRight size={17} strokeWidth={1.8} aria-hidden="true" />
            </a>
          </div>
        </div>
        <SceneArt name="turning-page" sizes="(max-width: 760px) min(88vw, 380px), min(49vw, 620px)" />
      </div>
    </section>
  )
}

function FeatureSample({ index }) {
  const { tx } = useSite()
  const samples = [
    <>
      <BookOpen />
      <span>{tx('觀自在菩薩', '观自在菩萨')}</span>
      <small>CBETA T0251</small>
    </>,
    <>
      <span className="tabao-portrait" />
      <span>{tx('色不異空，空不異色。', '色不异空，空不异色。')}</span>
      <MessageCircle />
    </>,
    <>
      <Feather />
      <span>{tx('今天讀到的一句', '今天读到的一句')}</span>
    </>,
    <>
      <Sun />
      <span>{tx('晨讀 · 心經', '晨读 · 心经')}</span>
      <Check />
    </>,
    <>
      <SquarePlus />
      <span>{tx('阿彌陀佛 · 108 遍', '阿弥陀佛 · 108 遍')}</span>
    </>,
    <>
      <Headphones />
      <span className="audio-bars">
        {[9, 17, 11, 26, 19, 32, 14, 23, 12].map((height, i) => (
          <i key={i} style={{ height }} />
        ))}
      </span>
    </>,
  ]
  return (
    <div aria-hidden="true" className="feature-sample">
      {samples[index]}
    </div>
  )
}

function CountInstructions({ open }) {
  const { tx } = useSite()
  return (
    <div id="count-copy" hidden={!open}>
      <strong>{tx('持咒與念佛，怎麼用塔寶計數？', '持咒和念佛，怎样用塔宝计数？')}</strong>
      <div>
        <h4>{tx('開始與接續', '开始与接续')}</h4>
        <p>{tx(
          <>在塔寶選「<strong>現在開始計數</strong>」，用「點按」，每念完一遍點一下。多按了就選「減一遍」。<strong>中途回來</strong>，先核對暫存，確認是同一筆再接著念。</>,
          <>在塔宝选“<strong>现在开始计数</strong>”，用“点按”，每念完一遍点一下。多按了就选“撤回一遍”。<strong>中途回来</strong>，先核对暂存，确认是同一笔再接着念。</>
        )}</p>
      </div>
      <div>
        <h4>{tx('念完後補記', '念完后补记')}</h4>
        <p>{tx(
          <><strong>已經念完</strong>，先查當日紀錄。若還沒記，選「記下已念的遍數」，說出或輸入功課和遍數。若塔寶問起已有的紀錄，同一次就不用新增。若是另一次，請告訴塔寶。看到確認卡後，核對卡片上的日期、功課和遍數，再點「記下這一項」。若提示智慧珠不足，依畫面提示處理後回到原卡片。</>,
          <><strong>已经念完</strong>，先查当天的记录。若还没记，选“记下已念的遍数”，说出或输入功课和遍数。如果塔宝问起已有的记录，同一次就不用新增。如果是另一次，请告诉塔宝。看到确认卡后，核对卡片上的日期、功课和遍数，再点“记下这一项”。若提示智慧珠不足，按提示处理后回到原卡片。</>
        )}</p>
      </div>
      <div>
        <h4>{tx('核對與儲存', '核对与保存')}</h4>
        <p>{tx(
          <>點按計數後，選「<strong>結束並核對</strong>」，核對功課、日期和遍數，再點「<strong>儲存紀錄</strong>」。「已記下」可能只存在本機，請到「修學日曆」查當日紀錄。若顯示「已儲存在本機」，恢復連線後如有「重新載入」，點一次再核對。結果不明時先查紀錄，確定儲存失敗才重試，以免重複。</>,
          <>点按计数后，选“<strong>结束并核对</strong>”，核对功课、日期和遍数，再点“<strong>保存记录</strong>”。“已记下”可能只保存在本机，请到“修学日历”查当天的记录。若显示“已保存在本机”，恢复网络后如有“重新加载”，点一次再核对。结果不明时先查记录，确定保存失败才重试，以免重复。</>
        )}</p>
      </div>
    </div>
  )
}

function Capabilities() {
  const [countOpen, setCountOpen] = useState(false)
  const { tx, bookPath, libraryPath, aboutPath } = useSite()
  const { pathname } = useLocation()
  const question = tx('汝塔能幫我做什麼？', '汝塔能帮我做什么？')
  const features = [
    [
      BookOpen,
      tx('經典原文', '经典原文'),
      bookPath ? tx(
        '連續閱讀玄奘譯《心經》，按經句回查 CBETA 的冊頁與行號。',
        '连续阅读玄奘译《心经》，按经句核对 CBETA 的册页与行号。'
      ) : tx('在閱讀專區選擇經典，核對譯本與出處。', '在阅读专区选择经典，核对译本和出处。'),
      bookPath || libraryPath,
    ],
    [
      MessageCircle,
      tx('問塔寶', '问塔宝'),
      tx(
        '帶著剛讀到的那句經文，在 App 裡提出自己的問題。',
        '带着刚读到的那句经文，在 App 里提出自己的问题。'
      ),
      'ask',
    ],
    [
      NotebookPen,
      tx('閱讀筆記', '阅读笔记'),
      tx('記下一句觸動您的經文，和當時想留下的念頭。', '记下一句触动您的经文，和当时想留下的念头。'),
      'notes',
    ],
    [
      CalendarDays,
      tx('修學計畫', '修学计划'),
      tx('把想讀的經典安排進日常，依自己的步調再回來。', '把想读的经典安排进日常，按自己的节奏再回来。'),
      'plan',
    ],
    [
      SquarePlus,
      tx('計數與修學紀錄', '计数与修学记录'),
      tx(
        '念佛或持咒後，可以請塔寶記下遍數。打開修學日曆，也能查看讀經時間與修學天數。',
        '念佛或持咒后，可以请塔宝记下遍数。打开修学日历，也能查看读经时间与修学天数。'
      ),
      'count',
    ],
    [
      Headphones,
      tx('在 App 聽經', '在 App 听经'),
      tx('打開汝塔 App，在有音訊的經典中選擇聽讀。', '打开汝塔 App，在有音频的经典中选择听读。'),
      'listen',
    ],
  ]
  return (
    <section className="site-section feature-section" id="features">
      <SectionTitle label="App" title={question}>
        {tx(
          '您可以在網頁免費讀經，也可以在汝塔 App 問塔寶、寫筆記、安排功課，查看每天的修學紀錄。',
          '您可以在网页免费读经，也可以在汝塔 App 问塔宝、写笔记、安排功课，查看每天的修学记录。'
        )}
      </SectionTitle>
      <ul className="features-grid" role="list">
        {features.map((item, index) => {
          const [Icon, name, detail, href] = item
          const body = (
            <>
              <h3>
                <Icon size={17} strokeWidth={1.6} />
                {name}
              </h3>
              <p>{detail}</p>
              <FeatureSample index={index} />
              <ArrowUpRight size={15} />
            </>
          )
          return (
            <li key={name}>
              {href.startsWith('/') ? (
                <a href={href}>{body}</a>
              ) : (
                <ActionLink className="feature-link" intent={href}>{body}</ActionLink>
              )}
            </li>
          )
        })}
      </ul>
      {import.meta.env.VITE_SEO_PREVIEW === '1' && (
        <div className="count-instructions">
          <button id="reading-tip" type="button" aria-controls="count-copy" aria-expanded={countOpen}
            onClick={() => setCountOpen(open => !open)}>
            {tx('計數說明', '计数说明')}
          </button>
          <CountInstructions open={countOpen} />
        </div>
      )}
      <div className="feature-links">
        <ArrowLink href={libraryPath}>{tx('前往閱讀專區', '前往阅读专区')}</ArrowLink>
        <ArrowLink href={aboutPath}>了解汝塔</ArrowLink>
      </div>
      <script type="application/ld+json">
        {JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          url: MARKETING_ORIGIN + (pathname.replace(/\/+$/, '') || '/'),
          inLanguage: tx('zh-TW', 'zh-CN'),
          about: {
            '@type': 'Brand',
            '@id': MARKETING_ORIGIN + '/#brand',
            name: '汝塔 LUTA',
            logo: MARKETING_ORIGIN + '/site-media/luta-icon.webp',
            sameAs: FOOTER_SOCIAL_CHANNELS.filter((channel) => channel.page).map((channel) => channel.page),
          },
          mainEntity: {
            '@type': 'ItemList',
            name: question,
            itemListElement: features.map(([, name, description], index) => ({
              '@type': 'ListItem',
              position: index + 1,
              name,
              description,
            })),
          },
        })}
      </script>
    </section>
  )
}

export default function Home() {
  const { tx, heart } = useSite()
  const [playing, setPlaying] = useState(null)
  const heading = tx('汝塔經典閱讀', '汝塔经典阅读')
  return (
    <>
      <section className="home-hero" id="top">
        <Daylight />
        <div className="hero-titles">
          <h1 aria-label={heading}>
            {[...heading].map((char, i) => (
              <span aria-hidden="true" style={{ '--index': i }} key={i}>
                {char}
              </span>
            ))}
          </h1>
          <ReadingEntry />
        </div>
        {heart && <ProductDemo />}
      </section>
      <ReadingDirectory playing={playing} setPlaying={setPlaying} />
      <Capabilities />
      <Community />
      <ScrollStory />
      <ReadingDaily playing={playing} setPlaying={setPlaying} />
      <ReadingFeature />
    </>
  )
}
