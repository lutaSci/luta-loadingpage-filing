import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { localizedPageHref } from '../lib/pageLocale.js'
import { MARKETING_ACTION_KEYS } from '../lib/marketingStoreActions.js'
import { trackStoreClick, trackStoreOption } from '../components/marketing/useStoreActionAdapter.js'
import { observeDownloadOption } from './downloadOptionVisibility.js'
import { ActionLink, Daylight } from './SiteFrame.jsx'
import { useReadings, useSite } from './SiteContext.js'
import CatalogCover from './CatalogCover.jsx'
import { ABOUT_LAST_UPDATED_ISO, ABOUT_LAST_UPDATED_LABEL, aboutCopy, storeUrls } from './aboutLuta.js'
import './about.css'

function BookCover({ slug }) {
  const { editions } = useReadings()
  const { locale } = useSite()
  const edition = editions.find(item => item.path === '/global/zh-tw/sutras/' + slug)
  return edition && <CatalogCover edition={edition} simplified={locale === 'zh-cn'} compact loading="lazy" />
}

function StoreLink({ smart, index }) {
  const { locale } = useSite()
  const [seen] = useState(() => new Set())
  const state = {
    actionKey: index === 0 ? MARKETING_ACTION_KEYS.APPLE_STORE : MARKETING_ACTION_KEYS.GOOGLE_PLAY,
    placement: 'website_download', locale: aboutCopy[locale].lang, market: 'global',
  }
  const label = <>{index === 0 ? 'App Store' : 'Google Play'}<ArrowUpRight size={14} aria-hidden="true" /></>
  if (smart) return <ActionLink chooseStore className="store-inline-link">{label}</ActionLink>
  return (
    <a className="store-inline-link" href={storeUrls[index]} target="_blank" rel="noreferrer"
      ref={node => observeDownloadOption(node, () => trackStoreOption(state, seen, {}))}
      onClick={() => trackStoreClick(state, state.locale, {})}>
      {label}
    </a>
  )
}

const chapters = [
  ['intro', '關於汝塔', '关于汝塔'],
  ['features', '核心功能', '核心功能'],
  ['sources', '原典與 AI 分界', '原典与 AI 分界'],
  ['fees', '費用說明', '费用说明'],
  ['download', '下載與邊界', '下载与边界'],
]

function ChapterRail() {
  const { tx } = useSite()
  const [current, setCurrent] = useState(0)
  useEffect(() => {
    const screens = chapters.map(([id]) => document.getElementById('screen-' + id))
    let frame
    function update() {
      frame = null
      const marker = window.innerHeight * 0.38
      let active = 0
      screens.forEach((screen, index) => {
        if (screen && screen.getBoundingClientRect().top <= marker) active = index
      })
      setCurrent(active)
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <nav className="chapter-rail" aria-label={tx('頁面章節導覽', '页面章节导航')}>
      {chapters.map(([id, tw, cn], index) => (
        <a key={id} className="chapter-dot-btn" href={'#screen-' + id} aria-current={index === current ? 'location' : undefined}>
          <span className="chapter-dot-label">{tx(tw, cn)}</span>
          <span className="chapter-dot-mark" aria-hidden="true" />
        </a>
      ))}
    </nav>
  )
}

function useScrollChoreo(rootRef) {
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)')
    const items = Array.from(root.querySelectorAll('[data-reveal]'))
    if (!items.length) return

    function showAll() {
      delete root.dataset.motionReady
      items.forEach(el => { el.dataset.reveal = 'in' })
    }

    function syncPositions() {
      if (!motion.matches) {
        showAll()
        return
      }
      root.dataset.motionReady = 'true'
      const vh = window.innerHeight
      const atBottom = window.scrollY + vh >= document.documentElement.scrollHeight - 72
      items.forEach(el => {
        const rect = el.getBoundingClientRect()
        const inView = rect.top < vh - 24 && rect.bottom > 12
        if (inView || (atBottom && rect.top < vh + 120)) {
          el.dataset.reveal = 'in'
        } else if (rect.top >= vh - 24) {
          el.dataset.reveal = 'below'
        } else if (rect.bottom <= 12) {
          el.dataset.reveal = 'above'
        }
      })
    }

    if (!motion.matches) {
      showAll()
      return
    }

    // Set initial states before enabling transition class so offscreen blocks never flash.
    const vh = window.innerHeight
    items.forEach(el => {
      const rect = el.getBoundingClientRect()
      el.dataset.reveal = rect.top < vh - 24 && rect.bottom > 12 ? 'in' : rect.top >= vh - 24 ? 'below' : 'above'
    })
    let enableFrame = requestAnimationFrame(() => {
      root.dataset.motionReady = 'true'
    })
    let scrollFrame = null
    function onScroll() {
      if (!scrollFrame) {
        scrollFrame = requestAnimationFrame(() => {
          scrollFrame = null
          syncPositions()
        })
      }
    }
    const observer = new IntersectionObserver(entries => {
      if (!motion.matches) return
      const vh = window.innerHeight
      for (const entry of entries) {
        const el = entry.target
        if (entry.isIntersecting) {
          el.dataset.reveal = 'in'
        } else if (entry.boundingClientRect.top >= vh) {
          el.dataset.reveal = 'below'
        } else if (entry.boundingClientRect.bottom <= 0) {
          el.dataset.reveal = 'above'
        }
      }
    }, { threshold: 0.04, rootMargin: '0px 0px -24px 0px' })

    items.forEach(el => observer.observe(el))
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    motion.addEventListener('change', syncPositions)
    return () => {
      cancelAnimationFrame(enableFrame)
      cancelAnimationFrame(scrollFrame)
      observer.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      motion.removeEventListener('change', syncPositions)
    }
  }, [rootRef])
}

export default function AboutLuta({ smartDownload }) {
  const { tx, languageKey, libraryPath, locale } = useSite()
  const rootRef = useRef(null)
  useScrollChoreo(rootRef)
  const [focus, setFocus] = useState(null)
  function toggleLayer({ currentTarget: { dataset } }) {
    const next = dataset.layer
    setFocus(focus === next ? null : next)
  }
  function navigateLayer(event) {
    if (event.key === 'Escape') {
      setFocus(null)
      return
    }
    const buttons = Array.from(event.currentTarget.parentElement.querySelectorAll('.layer-btn'))
    if (event.key === 'Home') {
      event.preventDefault()
      buttons[0]?.focus()
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      buttons[buttons.length - 1]?.focus()
      return
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    buttons[(buttons.indexOf(event.currentTarget) + step + buttons.length) % buttons.length].focus()
  }
  return (
    <div className="about-luta" ref={rootRef}>
      <ChapterRail />
      <section className="chapter-screen is-opening opening-screen" id="screen-intro" aria-labelledby="page-title">
        <Daylight />
        <div className="chapter-inner">
          <div className="hero-inner">
            <h1 id="page-title" data-reveal="in" style={{ '--d': '0ms' }}>{tx('關於汝塔', '关于汝塔')}</h1>
            <p className="hero-subtitle" data-reveal="in" style={{ '--d': '55ms' }}>{tx('佛教經典閱讀與修學輔助工具', '佛教经典阅读与修学辅助工具')}</p>
            <p className="hero-manifesto" data-reveal="in" style={{ '--d': '110ms' }}>{aboutCopy[locale].intro}</p>
            <div className="hero-entry-row" data-reveal="in" style={{ '--d': '160ms' }}>
              <a className="hero-entry-link" href={libraryPath}>
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>
                <span>{tx('前往閱讀專區', '前往阅读专区')}</span>
                <svg className="entry-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
              </a>
            </div>
          </div>

          <div className="audience-stage" id="audience" aria-labelledby="audience-title" data-reveal="in" style={{ '--d': '180ms' }}>
            <div className="audience-copy-pane">
              <div className="audience-copy-main">
                <h2 id="audience-title">{tx('為哪些讀者設計？', '为哪些读者设计？')}</h2>
                <p>{tx('面向全球使用中文的佛教修學者，也適合初次接觸佛經、希望找到原典或建立日常讀誦習慣的讀者。您可以依自己的步調閱讀，不必先具備佛學知識。', '面向全球使用中文的佛教修学者，也适合初次接触佛经、希望找到原典或建立日常读诵习惯的读者。您可以按自己的节奏阅读，不必先具备佛学知识。')}</p>
              </div>
              <div className="audience-locale-note">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>
                <span>{tx('支援繁體中文與簡體中文，面向全球中文讀者', '支持繁体中文与简体中文，面向全球中文读者')}</span>
              </div>
            </div>

            <div className="audience-paths-pane">
              <ul className="audience-paths" role="list">
                <li className="audience-path-item">
                  <span className="audience-path-icon" aria-hidden="true">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>
                  </span>
                  <div className="audience-path-body">
                    <strong>{tx('想找可核對出處的原典', '想找可核对出处的原典')}</strong>
                    <span>{tx('依經名、譯者或經句搜尋已收錄經典，對照譯者、經號與原典出處', '按经名、译者或经句搜索已收录经典，对照译者、经号与原典出处')}</span>
                  </div>
                  <span className="audience-path-tag">{tx('已收錄經典', '已收录经典')}</span>
                </li>

                <li className="audience-path-item is-warm">
                  <span className="audience-path-icon" aria-hidden="true">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                  </span>
                  <div className="audience-path-body">
                    <strong>{tx('初讀佛經，需要閱讀輔助', '初读佛经，需要阅读辅助')}</strong>
                    <span>{tx('不必先具備佛學知識；部分經典提供白話解說與詞義說明，亦可向塔寶提問參考', '不必先具备佛学知识；部分经典提供白话解说与词义说明，也可向塔宝提问参考')}</span>
                  </div>
                  <span className="audience-path-tag">{tx('部分經典支援', '部分经典支持')}</span>
                </li>

                <li className="audience-path-item">
                  <span className="audience-path-icon" aria-hidden="true">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                  </span>
                  <div className="audience-path-body">
                    <strong>{tx('想建立日常讀誦習慣', '想建立日常读诵习惯')}</strong>
                    <span>{tx('在 App 安排個人日課、聆聽有音訊的經典，並記錄閱讀進度與筆記', '在 App 安排个人日课、聆听有音频的经典，并记录阅读进度与笔记')}</span>
                  </div>
                  <span className="audience-path-tag">{tx('依自己步調', '按自己节奏')}</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section className="chapter-screen chapter-pad" id="screen-features" aria-labelledby="features-title">
        <div className="chapter-inner">
          <div className="site-section-title" data-reveal="in" style={{ '--d': '0ms' }}>
            <h2 id="features-title">{tx('可以用汝塔做什麼？', '可以用汝塔做什么？')}</h2>
          </div>
          <ul className="features-grid" role="list">
            <li data-reveal="in" style={{ '--d': '30ms' }}>
              <h3>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>
                <span>{tx('讀經與查考', '读经与查考')}</span>
              </h3>
              <p>{tx('依經名、譯者或經句搜尋已收錄的經典，閱讀原文並核對出處。部分經典提供白話解說、詞義說明。', '按经名、译者或经句查找已收录的经典，阅读原文并核对出处。部分经典提供白话解说、词义说明。')}</p>
              <div className="about-sample" aria-hidden="true">
                <div className="feature-sample-inner">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>
                  <span className="sample-verse-mini">{tx('觀自在菩薩', '观自在菩萨')}</span>
                  <small className="tabular">CBETA T0251</small>
                </div>
              </div>
            </li>

            <li data-reveal="in" style={{ '--d': '85ms' }}>
              <h3>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></svg>
                <span>{tx('聽經', '听经')}</span>
              </h3>
              <p>{tx('在有音訊的經典中聆聽朗讀；可以回到文字繼續閱讀。', '在有音频的经典中聆听朗读；可以回到文字继续阅读。')}</p>
              <div className="about-sample" aria-hidden="true">
                <div className="feature-sample-inner">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/></svg>
                  <span className="audio-bars">
                    <i style={{ '--h': '0.35', '--peak': '0.75', '--d': '0s' }}></i>
                    <i style={{ '--h': '0.75', '--peak': '0.45', '--d': '-0.4s' }}></i>
                    <i style={{ '--h': '0.45', '--peak': '0.95', '--d': '-0.8s' }}></i>
                    <i style={{ '--h': '0.92', '--peak': '0.50', '--d': '-1.2s' }}></i>
                    <i style={{ '--h': '0.60', '--peak': '0.90', '--d': '-0.2s' }}></i>
                    <i style={{ '--h': '0.80', '--peak': '0.40', '--d': '-1.5s' }}></i>
                    <i style={{ '--h': '0.50', '--peak': '0.85', '--d': '-0.6s' }}></i>
                    <i style={{ '--h': '0.35', '--peak': '0.65', '--d': '-1.0s' }}></i>
                  </span>
                  <small>{tx('部分經典有聲朗讀', '部分经典有声朗读')}</small>
                </div>
              </div>
            </li>

            <li data-reveal="in" style={{ '--d': '140ms' }}>
              <h3>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>
                <span>{tx('問塔寶', '问塔宝')}</span>
              </h3>
              <p>{tx('閱讀遇到疑問時，向 AI 助理塔寶提問，參考說明後再回經文核對。AI 回答並非原典。', '阅读遇到疑问时，向 AI 助理塔宝提问，参考说明后再回经文核对。AI 回答并非原典。')}</p>
              <div className="about-sample" aria-hidden="true">
                <div className="feature-sample-inner">
                  <img className="tabao-portrait" src="/site-media/tabao.webp" alt="" width="22" height="22" />
                  <span>{tx('AI 輔助說明 · 非原典', 'AI 辅助说明 · 非原典')}</span>
                </div>
              </div>
            </li>

            <li data-reveal="in" style={{ '--d': '60ms' }}>
              <h3>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 12h8"/><path d="M12 8v8"/></svg>
                <span>{tx('日課與計數', '日课与计数')}</span>
              </h3>
              <p>{tx('安排讀經、誦經、念佛或持咒等個人日課，透過塔寶記錄念誦遍數。', '安排读经、诵经、念佛或持咒等个人日课，通过塔宝记录念诵遍数。')}</p>
              <div className="about-sample" aria-hidden="true">
                <div className="feature-sample-inner">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>
                  <span>{tx('個人日課 · 念誦計數', '个人日课 · 念诵计数')}</span>
                </div>
              </div>
            </li>

            <li data-reveal="in" style={{ '--d': '115ms' }}>
              <h3>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/></svg>
                <span>{tx('修學紀錄', '修学记录')}</span>
              </h3>
              <p>{tx('儲存閱讀進度、筆記及個人修學紀錄，透過日曆回顧。', '保存阅读进度、笔记及个人修学记录，通过日历回顾。')}</p>
              <div className="about-sample" aria-hidden="true">
                <div className="feature-sample-inner">
                  <span className="calendar-dots">
                    <i className="on"></i><i className="on"></i><i></i><i className="on"></i><i className="on"></i><i className="on"></i><i></i>
                  </span>
                  <span>{tx('修學日曆回顧', '修学日历回顾')}</span>
                </div>
              </div>
            </li>

            <li data-reveal="in" style={{ '--d': '170ms' }}>
              <h3>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>
                <span>{tx('今日祈願', '今日祈愿')}</span>
              </h3>
              <p>{tx('目前部分使用中文介面的讀者可在首頁閱讀偈文並親自祈願。此功能尚非所有使用者皆可見，依版本與實際顯示為準。', '目前部分使用中文界面的读者可在首页阅读偈文并亲自祈愿。此功能尚非所有用户均可见，按版本与实际显示为准。')}</p>
              <div className="about-sample" aria-hidden="true">
                <div className="feature-sample-inner is-scoped">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M2 12h2"/><path d="M20 12h2"/></svg>
                  <span>{tx('部分中文介面可見', '部分中文界面可见')}</span>
                </div>
              </div>
            </li>
          </ul>
        </div>
      </section>

      <section className="chapter-screen sources-screen" id="screen-sources" aria-labelledby="sources-title">
        <div className="chapter-inner">
          <div className="site-section-title" data-reveal="in" style={{ '--d': '0ms' }}>
            <h2 id="sources-title">{tx('經典、白話與 AI 有何不同？', '经典、白话与 AI 有何不同？')}</h2>
            <p>{tx('三者必須分開看，遇到疑義請回查原典及可靠出處。', '三者必须分开看，遇到疑义请回查原典和可靠出处。')}</p>
          </div>

          <div className="sources-shell">
            <div className="distinction-window" id="distinction-window" data-focus={focus} data-reveal="in" style={{ '--d': '70ms' }}>
              <div className="layer-nav-pane">
                <div className="layer-nav-list" role="group" aria-label={tx('經典、白話與 AI 三層分界說明', '经典、白话与 AI 三层分界说明')}>
                  <button
                    type="button"
                    className="layer-btn"
                    data-layer="classic"
                    aria-pressed={focus === 'classic'}
                    aria-controls="specimen-classic"
                    onClick={toggleLayer}
                    onKeyDown={navigateLayer}
                  >
                    <div className="layer-btn-top">
                      <span className="layer-btn-title">
                        <span className="layer-dot is-classic" aria-hidden="true"></span>
                        <span>{tx('經典原文', '经典原文')}</span>
                      </span>
                      <span className="layer-role">{tx('閱讀依據', '阅读依据')}</span>
                    </div>
                    <p>{tx('經典原文是閱讀的依據。', '经典原文是阅读的依据。')}</p>
                    <small>{tx('官網經文頁標註譯者、經號與 CBETA 原典連結', '官网经文页标注译者、经号与 CBETA 原典链接')}</small>
                  </button>

                  <button
                    type="button"
                    className="layer-btn"
                    data-layer="plain"
                    aria-pressed={focus === 'plain'}
                    aria-controls="specimen-plain"
                    onClick={toggleLayer}
                    onKeyDown={navigateLayer}
                  >
                    <div className="layer-btn-top">
                      <span className="layer-btn-title">
                        <span className="layer-dot is-plain" aria-hidden="true"></span>
                        <span>{tx('白話解說', '白话解说')}</span>
                      </span>
                      <span className="layer-role">{tx('理解輔助', '理解辅助')}</span>
                    </div>
                    <p>{tx('白話解說協助理解文字。', '白话解说帮助理解文字。')}</p>
                    <small>{tx('部分經典提供，與原典分開呈現，不取代原文', '部分经典提供，与原典分开呈现，不取代原文')}</small>
                  </button>

                  <button
                    type="button"
                    className="layer-btn"
                    data-layer="ai"
                    aria-pressed={focus === 'ai'}
                    aria-controls="specimen-ai"
                    onClick={toggleLayer}
                    onKeyDown={navigateLayer}
                  >
                    <div className="layer-btn-top">
                      <span className="layer-btn-title">
                        <span className="layer-dot is-ai" aria-hidden="true"></span>
                        <span>{tx('塔寶 AI', '塔宝 AI')}</span>
                      </span>
                      <span className="layer-role">{tx('輔助說明', '辅助说明')}</span>
                    </div>
                    <p>{tx('塔寶提供 AI 輔助說明。', '塔宝提供 AI 辅助说明。')}</p>
                    <small>{tx('AI 回答並非原典，疑義請回查原文與可靠出處', 'AI 回答并非原典，疑义请回查原文与可靠出处')}</small>
                  </button>
                </div>

                <div className="layer-nav-foot">
                  <span>{tx('點選任一層級，聚焦對照層級說明', '点击任一层级，聚焦对照层级说明')}</span>
                  <button type="button" className="layer-reset-btn" id="layer-reset" hidden={!focus} onClick={() => setFocus(null)}>{tx('顯示全部', '显示全部')}</button>
                </div>
              </div>

              <div className="specimen-pane" aria-label={tx('經典原文、白話解說與 AI 說明的三層角色示意（非 App 實景畫面）', '经典原文、白话解说与 AI 说明的三层角色示意（非 App 实景画面）')}>
                <div className="specimen-header">
                  <strong>{tx('三層內容角色示意', '三层内容角色示意')}</strong>
                  <span className="specimen-disclaimer">{tx('僅示層級區分 · 非 App 實景畫面', '仅示层级区分 · 非 App 实景画面')}</span>
                </div>

                <div className="specimen-stack">
                  <div className="specimen-plane is-classic" id="specimen-classic" data-plane="classic">
                    <div className="plane-meta">
                      <span className="plane-tag">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>
                        <span>{tx('第一層 · 經典原文', '第一层 · 经典原文')}</span>
                      </span>
                      <span className="plane-badge">{tx('閱讀依據', '阅读依据')}</span>
                    </div>
                    <p className="plane-verse" lang={locale === 'zh-cn' ? 'zh-Hans' : 'zh-Hant'}>
                      {tx('「照見五蘊皆空，度一切苦厄。」', '“照见五蕴皆空，度一切苦厄。”')}
                    </p>
                    <p className="plane-cite tabular">
                      {tx('引文示例：玄奘譯《般若波羅蜜多心經》（CBETA T0251，T08n0251_p0848c06–07）', '引文示例：玄奘译《般若波罗蜜多心经》（CBETA T0251，T08n0251_p0848c06–07）')}
                    </p>
                  </div>

                  <div className="specimen-divider">
                    <span>{tx('以下兩層為輔助理解，與原典分開，非上句實際解說或 App 畫面', '以下两层为辅助理解，与原典分开，非上句实际解说或 App 画面')}</span>
                  </div>

                  <div className="specimen-plane is-plain" id="specimen-plain" data-plane="plain">
                    <div className="plane-meta">
                      <span className="plane-tag">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
                        <span>{tx('第二層 · 白話解說（部分經典提供）', '第二层 · 白话解说（部分经典提供）')}</span>
                      </span>
                      <span className="plane-badge">{tx('理解輔助 · 非原典', '理解辅助 · 非原典')}</span>
                    </div>
                    <p className="plane-body">{tx('此處說明層級角色：以現代漢語輔助理解字詞與文意，與原典分開呈現，不改動或取代經文。', '此处说明层级角色：以现代汉语辅助理解字词与文意，与原典分开呈现，不改动或取代经文。')}</p>
                  </div>

                  <div className="specimen-plane is-ai" id="specimen-ai" data-plane="ai">
                    <div className="plane-meta">
                      <span className="plane-tag">
                        <img src="/site-media/tabao.webp" alt="" width="19" height="19" />
                        <span>{tx('第三層 · 塔寶 AI 說明', '第三层 · 塔宝 AI 说明')}</span>
                      </span>
                      <span className="plane-badge">{tx('AI 生成參考 · 非原典', 'AI 生成参考 · 非原典')}</span>
                    </div>
                    <p className="plane-body">{tx('此處說明層級角色：依提問提供背景說明與查考線索，回答可能有誤，遇疑義須回查經典原文與可靠出處。', '此处说明层级角色：按提问提供背景说明与查考线索，回答可能有误，遇疑义须回查经典原文与可靠出处。')}</p>
                  </div>
                </div>
              </div>
            </div>

            <p className="scripture-intro" data-reveal="in" style={{ '--d': '40ms' }}>{tx('官網經文頁可找到譯者、經號與 CBETA 原典連結，例如：', '官网经文页可找到译者、经号与 CBETA 原典链接，例如：')}</p>

            <div className="scripture-windows">
              <a className="sutra-window" href={libraryPath + '/heart-sutra'} data-reveal="in" style={{ '--d': '60ms' }}>
                <div className="sutra-stage" aria-hidden="true">
                  <BookCover slug="heart-sutra" />
                </div>
                <div className="sutra-info">
                  <span className="cbeta-pill tabular">CBETA · T0251</span>
                  <h3>{tx('《般若波羅蜜多心經》', '《般若波罗蜜多心经》')}</h3>
                  <p>{tx('玄奘譯', '玄奘译')}</p>
                  <span className="site-arrow-link">
                    <span>{tx('閱讀原文', '阅读原文')}</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>
                  </span>
                </div>
              </a>

              <a className="sutra-window" href={libraryPath + '/diamond-sutra'} data-reveal="in" style={{ '--d': '130ms' }}>
                <div className="sutra-stage" aria-hidden="true">
                  <BookCover slug="diamond-sutra" />
                </div>
                <div className="sutra-info">
                  <span className="cbeta-pill tabular">CBETA · T0235</span>
                  <h3>{tx('《金剛般若波羅蜜經》', '《金刚般若波罗蜜经》')}</h3>
                  <p>{tx('鳩摩羅什譯', '鸠摩罗什译')}</p>
                  <span className="site-arrow-link">
                    <span>{tx('閱讀原文', '阅读原文')}</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>
                  </span>
                </div>
              </a>
            </div>

            <div className="scripture-more-wrap" data-reveal="in" style={{ '--d': '120ms' }}>
              <a className="scripture-more-link" href={libraryPath}>
                <span>{tx('前往閱讀專區，瀏覽更多經典', '前往阅读专区，浏览更多经典')}</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="chapter-screen chapter-pad" id="screen-fees" aria-labelledby="fees-title">
        <div className="chapter-inner">
          <div className="site-section-title" data-reveal="in" style={{ '--d': '0ms' }}>
            <h2 id="fees-title">{tx('使用汝塔需要付費嗎？', '使用汝塔需要付费吗？')}</h2>
            <p>{tx('支持並非讀經的必要條件。商品與價格依商店地區及 App 實際顯示為準。', '支持并非读经的必要条件。商品和价格以商店地区及 App 实际显示为准。')}</p>
          </div>

          <div className="fees-ledger" data-reveal="in" style={{ '--d': '70ms' }}>
            <div className="fee-row">
              <h3>{tx('免費使用', '免费使用')}</h3>
              <span className="fee-tag">{tx('免費', '免费')}</span>
              <p>{tx('官網經文原文可免費閱讀，App 可免費下載。', '官网经文原文可免费阅读，App 可免费下载。')}</p>
            </div>

            <div className="fee-row">
              <h3>智慧珠</h3>
              <span className="fee-tag is-neutral">{tx('依 App 顯示', '按 App 显示')}</span>
              <p>{tx('部分塔寶 AI 服務需使用智慧珠；可用額度及實際扣除依 App 顯示為準。', '部分塔宝 AI 服务需使用智慧珠；可用额度及实际扣除按 App 显示为准。')}</p>
            </div>

            <div className="fee-row">
              <h3>支持汝塔</h3>
              <span className="fee-tag is-warm">{tx('自願 · 一次性', '自愿 · 一次性')}</span>
              <p>{tx('「支持汝塔」提供自願、一次性的支持選項，包含經藏、汝塔推介與日常服務維護。', '“支持汝塔”提供自愿、一次性的支持选项，包括经藏、汝塔推介与日常服务维护。')}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="chapter-screen is-closing" id="screen-download" aria-labelledby="downloads-title">
        <div className="chapter-inner">
          <div className="download-wrap" id="downloads" data-reveal="in" style={{ '--d': '0ms' }}>
            <div className="reading-entry-panel">
              <div className="reading-entry-copy">
                <h2 id="downloads-title">{tx('如何下載汝塔？', '如何下载汝塔？')}</h2>
                <p>{tx('請依您的裝置前往官方商店。供應地區、相容性與可用功能，以當地商店及 App 內顯示為準。', '请按您的设备前往官方商店。供应地区、兼容性与可用功能，以当地商店和 App 内显示为准。')}</p>
                <div className="download-actions">
                  <ActionLink>
                    <span>{tx('下載汝塔 App', '下载汝塔 App')}</span>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
                  </ActionLink>
                  <div className="store-links-line">
                    <span>官方商店：</span>
                    <StoreLink smart={smartDownload} index={0} />
                    <span className="store-sep" aria-hidden="true">·</span>
                    <StoreLink smart={smartDownload} index={1} />
                  </div>
                </div>
              </div>
              <div className="reading-entry-art" aria-hidden="true">
                <img src="/site-media/reading-scenes/p1-20261206/turning-page-840.png" alt="" width="340" height="340" />
              </div>
            </div>
          </div>

          <div className="boundary-band" id="boundaries" aria-labelledby="boundaries-title" data-reveal="in" style={{ '--d': '80ms' }}>
            <h2 id="boundaries-title">{tx('汝塔的服務邊界', '汝塔的服务边界')}</h2>
            <p>{tx('汝塔是閱讀與修學輔助工具，不是宗教權威、師承機構或宗教活動組織者，不替代法師指導、傳承或修證。AI 回答可能有誤；如發現內容問題，歡迎透過官方管道回饋。', '汝塔是阅读与修学辅助工具，不是宗教权威、师承机构或宗教活动组织者，不替代法师指导、传承或修证。AI 回答可能有误；如发现内容问题，欢迎通过官方渠道反馈。')}</p>
            <div className="boundary-cta">
              <a className="site-arrow-link" href={localizedPageHref('/contact', languageKey)}>
                <span>{tx('聯絡我們', '联系我们')}</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
              </a>
            </div>
          </div>

          <p className="about-updated">
            <time dateTime={ABOUT_LAST_UPDATED_ISO}>{ABOUT_LAST_UPDATED_LABEL[locale]}</time>
          </p>
        </div>
      </section>
    </div>
  )
}
