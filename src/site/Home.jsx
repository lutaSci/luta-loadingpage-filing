import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { FOOTER_SOCIAL_CHANNELS } from '../content/footerSocialChannels.js'
import { MARKETING_ORIGIN } from '../lib/marketingSeo.js'
import {
  ArrowRight,
  ArrowDown,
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
  Circle,
  Headphones,
  MessageCircle,
  NotebookPen,
} from 'lucide-react'
import { ActionLink, ArrowLink, Daylight, LanguageLinks, SectionTitle } from './SiteFrame.jsx'
import { readingEntryTitle, readingPathFor } from './editionShared.js'
import { useReadings, useSite } from './SiteContext.js'
import ProductDemo, { TabaoWelcome } from './ProductDemo.jsx'
import TimedTabs from './TimedTabs.jsx'
import './home.css'

const scenes = {
  worktable: ['清晨，讀者在茶杯旁用手機讀經', '清晨，读者在茶杯旁用手机读经'],
  train: ['通勤者坐在列車窗邊，捧著一本人物傳記閱讀', '通勤者坐在列车窗边，捧着一本人物传记阅读'],
  evening: ['讀者在檯燈下寫筆記，讀過的書放在手邊', '读者在台灯下写笔记，读过的书放在手边'],
  'by-window': ['讀者面向手機，輕點螢幕向塔寶提問', '读者面向手机，轻点屏幕向塔宝提问'],
  'turning-page': ['讀者攤開經書，一手輕輕翻起書頁', '读者摊开经书，一手轻轻翻起书页'],
  'quiet-room': ['在家持咒時，修學者用手指撥動念珠計數', '在家持咒时，修学者用手指拨动念珠计数'],
}

function SceneArt({
  name,
  thumbnail,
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
      sizes={thumbnail ? '25px' : sizes}
      alt={thumbnail ? '' : tx(traditional, simplified)}
      width="840"
      height="840"
      loading="lazy"
      decoding="async"
      {...props}
    />
  )
}

function ScrollStory() {
  const { tx, motion } = useSite()
  const container = useRef(null)
  const parts = [
    {
      text: tx(
        '讀到「照見五蘊皆空」，想知道五蘊是什麼？選取經文',
        '读到“照见五蕴皆空”，想知道五蕴是什么？选中经文'
      ),
    },
    { text: tx('查詞典', '查词典'), tone: 'sepia', Icon: BookMarked },
    { text: tx('，也可以', '，也可以') },
    { text: tx('問塔寶', '问塔宝'), tone: 'mint', Icon: MessageCircle },
    { text: tx('，這一句和自己的生活有什麼關係。', '，这一句和自己的生活有什么关系。') },
  ]
  const title = parts.map((part) => part.text).join('')
  let letter = 0
  useEffect(() => {
    const el = container.current
    if (!motion || !el || !window.IntersectionObserver) return
    el.dataset.motion = 'on'
    let frame = 0
    const update = () => {
      frame = 0
      const rect = el.getBoundingClientRect()
      const value = Math.min(
        1,
        Math.max(0, (innerHeight * 0.7 - rect.top) / (rect.height - innerHeight * 0.15))
      )
      el.style.setProperty('--story', String(value))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        update()
        window.addEventListener('scroll', schedule, { passive: true })
      } else window.removeEventListener('scroll', schedule)
    })
    observer.observe(el)
    window.addEventListener('resize', schedule)
    return () => {
      delete el.dataset.motion
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('scroll', schedule)
    }
  }, [motion])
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
              <p lang="zh-Hant">【術語】色受想行識之五法，皆積集為性者，故云五蘊。</p>
              <small lang="zh-Hant">《丁福保佛學大辭典》</small>
            </div>
          </div>
        </div>
        <p>
          <span className="sr-only">{title}</span>
          {parts.map(({ text, tone, Icon }, part) => (
            <span className={tone} key={part} aria-hidden="true">
              {Icon && <Icon />}
              {[...text].map((ch) => (
                <i key={letter} style={{ '--letter': letter++ / title.length }}>
                  {ch}
                </i>
              ))}
            </span>
          ))}
        </p>
        <div className="scroll-photo second">
          <div className="tabao-detail">
            <TabaoWelcome />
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

function PersonalScenes() {
  const { tx } = useSite()
  const [selected, setSelected] = useState(0)
  const view = useRef(null)
  const options = [
    {
      name: tx('清晨', '清晨'),
      image: 'worktable',
      caption: tx('早起，先讀一段', '早起，先读一段'),
      marker: tx('經典閱讀', '经典阅读'),
      place: tx('上次停下的段落', '上次停下的段落'),
      task: tx('晨間讀經', '晨间读经'),
      line: tx('每天留幾分鐘', '每天留几分钟'),
    },
    {
      name: tx('通勤', '通勤'),
      image: 'train',
      caption: tx('在車上，讀一段人物生平', '在车上，读一段人物生平'),
      marker: tx('人物傳記', '人物传记'),
      place: tx('上次讀到的章節', '上次读到的章节'),
      task: tx('接著讀傳記', '接着读传记'),
      line: tx('利用搭車的時間', '利用乘车的时间'),
    },
    {
      name: tx('夜晚', '夜晚'),
      image: 'evening',
      caption: tx('睡前，留下讀後的想法', '睡前，留下读后的想法'),
      marker: tx('讀書筆記', '读书笔记'),
      place: tx('今天想留住的一句', '今天想留住的一句'),
      task: tx('寫一則筆記', '写一则笔记'),
      line: tx('再讀一次今天的摘句', '再读一次今天的摘句'),
    },
  ]
  const s = options[selected]
  return (
    <section className="site-section personal-section auto-slides" id="remember">
      <SectionTitle
        label={tx('閱讀日常', '阅读日常')}
        title={tx('記得您讀到的地方。', '记得您读到的地方。')}
      >
        {tx(
          '讀到的一句話、寫下的一個問題，下一次打開時還找得到。',
          '读到的一句话、写下的一个问题，下一次打开时还找得到。'
        )}
      </SectionTitle>
      <div
        ref={view}
        className="personal-stage"
        id="scene-view"
        role="tabpanel"
        aria-labelledby={'scene-view-' + selected}
      >
        {options.map((option, i) => (
          <SceneArt
            className="personal-photo"
            key={option.image}
            name={option.image}
            sizes="(max-width: 760px) min(423px, 65vw), 351px"
            aria-hidden={selected !== i}
          />
        ))}
        <div className="memory-slip slip-quote">
          <span className="slip-label">{s.marker}</span>
          <BookOpen size={17} />
          <p>{s.place}</p>
        </div>
        <div className="memory-slip slip-plan">
          <span className="slip-label">{tx('閱讀計畫', '阅读计划')}</span>
          <p key={s.task}>
            <CalendarDays size={15} />
            {s.task}
          </p>
          <small key={s.line}>{s.line}</small>
        </div>
        <div className="memory-slip slip-note">
          <Bookmark size={16} />
          <p key={s.caption}>{s.caption}</p>
        </div>
      </div>
      <div className="personal-tabs">
        <TimedTabs
          labels={options.map((option) => (
            <>
              <SceneArt name={option.image} thumbnail />
              {option.name}
            </>
          ))}
          label={tx('閱讀日常', '阅读日常')}
          view={view}
          panel="scene-view"
          selected={selected}
          onSelect={setSelected}
          duration={12}
        />
      </div>
    </section>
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

function LifeCards() {
  const preview = import.meta.env.VITE_SEO_PREVIEW === '1'
  const [countOpen, setCountOpen] = useState(false)
  const { tx, libraryPath } = useSite()
  return (
    <section className="site-section life-section" id="scenes">
      <SectionTitle label={tx('使用情境', '使用场景')} title={tx('讓經典走進日常。', '让经典走进日常。')}>
        {tx('讀經、翻傳記，遇到疑惑就問塔寶。', '读经、翻传记，遇到疑惑就问塔宝。')}
        <br />
        {tx('回到家，靜下心持咒，記下今天的遍數。', '回到家，静下心持咒，记下今天的遍数。')}
      </SectionTitle>
      <div className="life-grid">
        <article className="life-card">
          <SceneArt name="by-window" />
          <div className="life-speech">
            <span className="tabao-portrait" aria-hidden="true" />
            <div>
              <p>
                {tx(
                  '讀到不熟悉的佛學用語？把前後文帶給塔寶，問問這個詞怎麼理解。',
                  '读到不熟悉的佛学用语？把上下文带给塔宝，问问这个词怎么理解。'
                )}
              </p>
              <ActionLink className="text-link" intent="ask">
                {tx('在 App 問塔寶', '在 App 问塔宝')}
                <ArrowUpRight size={14} />
              </ActionLink>
            </div>
          </div>
        </article>
        <article className="life-card">
          <SceneArt name="turning-page" />
          <div className="life-overlay">
            <p>
              {tx(
                '翻開一部經，從眼前這一段，照自己的步調慢慢讀。',
                '翻开一部经，从眼前这一段，按自己的节奏慢慢读。'
              )}
            </p>
            <a className="site-action" href={libraryPath}>
              {tx('前往閱讀專區', '前往阅读专区')}
            </a>
          </div>
        </article>
        <article className="life-card">
          <SceneArt name="quiet-room" />
          <div className={preview ? 'life-overlay routine has-count-tip' : 'life-overlay routine'}>
            <p>
              <Circle />
              <span>
                {tx('隨著念珠持咒', '随着念珠持咒')}
                <small>{tx('每念一遍，撥一顆珠', '每念一遍，拨一颗珠')}</small>
              </span>
            </p>
            <p>
              <Check />
              <span>
                {tx('記下持咒遍數', '记下持咒遍数')}
                <small>{tx('今天的修學紀錄', '今天的修学记录')}</small>
              </span>
            </p>
            <ActionLink className="text-link" intent="count">
              {tx('在 App 記下遍數', '在 App 记下遍数')}
              <ChevronRight size={15} />
            </ActionLink>
            {preview && (
              <button id="reading-tip" type="button" aria-controls="count-copy" aria-expanded={countOpen}
                onClick={() => setCountOpen(open => !open)}>
                {tx('計數說明', '计数说明')}
              </button>
            )}
          </div>
        </article>
        {preview && <CountInstructions open={countOpen} />}
      </div>
    </section>
  )
}

function railSlot(index, position, count) {
  return ((((index - position + count * 1.5) % count) + count) % count) - count / 2
}

function ReadingAlbum() {
  const { tx, motion } = useSite()
  const rail = useRef(null)
  const position = useRef(2)
  const destination = useRef(null)
  const drag = useRef(null)
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(false)
  const [hover, setHover] = useState(false)
  const slides = [
    ['evening', tx('晚飯後，寫下今天的讀書心得。', '晚饭后，写下今天的读书心得。')],
    ['worktable', tx('早晨留幾分鐘，讀一段經文。', '早晨留几分钟，读一段经文。')],
    ['turning-page', tx('翻開經書，慢慢讀完這一頁。', '翻开经书，慢慢读完这一页。')],
    ['train', tx('搭車時，接著讀人物傳記。', '乘车时，接着读人物传记。')],
    ['quiet-room', tx('在家持咒，撥一顆念珠記一遍。', '在家持咒，拨一颗念珠记一遍。')],
    ['by-window', tx('把剛讀到的疑問帶給塔寶。', '把刚读到的疑问带给塔宝。')],
  ]
  const count = slides.length
  const paint = () => {
    const el = rail.current
    if (!el) return
    Array.from(el.children).forEach((node, index) => {
      const slot = railSlot(index, position.current, el.children.length)
      node.style.setProperty('--slot', slot.toFixed(4))
      node.style.setProperty('--depth', (slot * slot).toFixed(4))
    })
  }
  useEffect(() => {
    if (!window.IntersectionObserver) {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(rail.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!visible || !motion) return
    let frame, previous
    const tick = (now) => {
      const dt = previous == null ? 0 : Math.min(48, now - previous)
      previous = now
      if (!document.hidden && !drag.current) {
        if (destination.current !== null) {
          const diff = destination.current - position.current
          if (Math.abs(diff) < 0.002) {
            position.current = destination.current
            destination.current = null
          } else position.current += diff * (1 - Math.exp(-dt / 180))
          paint()
        } else if (!hover && !paused) {
          position.current -= dt / 12000
          paint()
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [visible, motion, paused, hover])
  const move = (step) => {
    setPaused(true)
    const next = Math.round(destination.current ?? position.current) + step
    if (!motion) {
      position.current = next
      paint()
      return
    }
    destination.current = next
  }
  const start = (e) => {
    if (e.button !== 0) return
    drag.current = { x: e.clientX, origin: position.current }
    destination.current = null
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const slide = (e) => {
    if (!drag.current) return
    const width =
      rail.current.firstElementChild.getBoundingClientRect().width +
      parseFloat(getComputedStyle(rail.current).getPropertyValue('--rail-gap'))
    position.current = drag.current.origin + (drag.current.x - e.clientX) / width
    paint()
  }
  const end = () => {
    if (!drag.current) return
    drag.current = null
    move(0)
  }
  return (
    <div className="site-section reading-feature reading-album">
      <div
        className="photo-rail"
        role="group"
        ref={rail}
        aria-label={tx('閱讀情境相簿', '阅读场景相册')}
        onPointerEnter={(e) => {
          if (e.pointerType === 'mouse') setHover(true)
        }}
        onPointerLeave={() => setHover(false)}
        onPointerDown={start}
        onPointerMove={slide}
        onPointerUp={end}
        onPointerCancel={() => {
          drag.current = null
        }}
      >
        {slides.map(([im, caption], i) => {
          const slot = railSlot(i, 2, count)
          return (
            <figure className="rail-photo" key={im} style={{ '--slot': slot, '--depth': slot * slot }}>
              <SceneArt name={im} sizes="(max-width: 760px) 200px, 280px" draggable={false} />
              <figcaption>{caption}</figcaption>
            </figure>
          )
        })}
      </div>
      <div className="rail-controls">
        <button aria-label={tx('上一張情境', '上一张场景')} onClick={() => move(-1)}>
          <ChevronLeft />
        </button>
        {motion && (
          <button
            aria-label={paused ? tx('播放閱讀情境', '播放阅读场景') : tx('暫停閱讀情境', '暂停阅读场景')}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <Play /> : <Pause />}
          </button>
        )}
        <button aria-label={tx('下一張情境', '下一张场景')} onClick={() => move(1)}>
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}

function ReadingFeature() {
  const { tx, libraryPath } = useSite()
  return (
    <section className="site-section reading-entry" id="try-reading" aria-labelledby="reading-entry-title">
      <div className="reading-entry-panel">
        <div className="reading-entry-copy">
          <h2 id="reading-entry-title">{tx('閱讀專區', '阅读专区')}</h2>
          <p>{tx('選一部經典，從第一句讀起。', '选一部经典，从第一句读起。')}</p>
          <a className="site-action" href={libraryPath}>
            {tx('前往閱讀專區', '前往阅读专区')}
            <ArrowRight size={19} aria-hidden="true" />
          </a>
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

function Capabilities() {
  const { tx, bookPath, libraryPath } = useSite()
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
      <ArrowLink href={libraryPath}>{tx('前往閱讀專區', '前往阅读专区')}</ArrowLink>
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

function ReadingDirectory() {
  const { editions } = useReadings()
  const { locale, tx } = useSite()
  return (
    <section id="reading-directory" className="home-directory" aria-labelledby="directory-title">
      <h2 id="directory-title">{tx('經典目錄', '经典目录')}</h2>
      <ul>
        {editions.filter(book => book.locale === locale).map(book => {
          const title = readingEntryTitle(book)
          return (
            <li key={book.path}>
              <h3>{title}</h3>
              <p>{book.introduction}</p>
              <div>
                <a href={readingPathFor(book.path, 'zh-tw')} hrefLang="zh-TW" lang="zh-TW" aria-label={'繁體閱讀' + title}>
                  繁體閱讀 <ArrowUpRight size={16} />
                </a>
                <a href={readingPathFor(book.path, 'zh-cn')} hrefLang="zh-CN" lang="zh-CN" aria-label={'简体阅读' + title}>
                  简体阅读 <ArrowUpRight size={16} />
                </a>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default function Home() {
  const { tx, heart } = useSite()
  const isRoot = useLocation().pathname === '/'
  const heading = isRoot ? tx('汝塔經典閱讀', '汝塔经典阅读') : tx('遇見汝塔', '遇见汝塔')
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
          {isRoot ? (
            <nav className="home-languages" aria-label={tx('選擇首頁或經典', '选择首页或经典')}>
              <LanguageLinks home />
              <a href="#reading-directory">{tx('瀏覽經典目錄', '浏览经典目录')} <ArrowDown size={16} /></a>
            </nav>
          ) : (
            <p>
              <span>{tx('找經、讀經、聽經，有疑問就問塔寶。', '找经、读经、听经，有疑问就问塔宝。')}</span>
              <span>
                {tx('念佛、持咒計數，訂修學計畫，', '念佛、持咒计数，订修学计划，')}
                <wbr />
                {tx('查看修學日曆與統計。', '查看修学日历与统计。')}
              </span>
            </p>
          )}
        </div>
        {heart && <ProductDemo />}
      </section>
      {isRoot && <ReadingDirectory />}
      <ScrollStory />
      <PersonalScenes />
      <LifeCards />
      <ReadingAlbum />
      <ReadingFeature />
      <Capabilities />
    </>
  )
}
