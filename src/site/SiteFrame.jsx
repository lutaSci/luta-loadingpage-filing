import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, ChevronDown, Globe, Menu, X } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { saveLanguagePreference } from '../lib/languagePreference.js'
import { buildInstallEntryUrl } from '../lib/attributionState.js'
import { config } from '../config/index.js'
import { localizedPageHref } from '../lib/pageLocale.js'
import {
  readerMeasurementAllowed,
  setReaderMeasurementAllowed,
  requestMeasurementConsentSettings,
} from '../lib/measurementConsent.js'
import { FOOTER_SOCIAL_CHANNELS } from '../content/footerSocialChannels.js'
import { trackReaderUse } from '../lib/analytics.js'
import { editions, libraryPath, bookPath, tabaoEntry, sutra, readingPathFor } from './edition.js'
import { SiteContext, useHydrating, useSite } from './SiteContext.js'
import './theme.css'

const DownloadDialog = lazy(() => import('./DownloadDialog.jsx'))
const downloadAnchor = 'download-app'

export function ActionLink({
  intent = 'download',
  quote = '',
  quoteLang = 'zh-Hant',
  children,
  className = 'site-action',
  chooseStore = false,
  ...props
}) {
  const { openApp, quickDownload, downloadMarket, hydrating, editionId } = useSite()
  const viaTabao = ['ask', 'count', 'calendar', 'statistics'].includes(intent)
  let href = '#' + downloadAnchor
  if (intent !== 'download') {
    href = viaTabao && config.smartLink.appLinkBase
      ? tabaoEntry
      : buildInstallEntryUrl('website_' + intent, downloadMarket, hydrating ? null : undefined)
  }
  return (
    <a
      href={href}
      aria-haspopup={intent === 'download' ? 'dialog' : undefined}
      className={className}
      {...props}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        if (intent === 'download' && !chooseStore && quickDownload?.()) return
        if (['ask', 'notes', 'plan', 'sync'].includes(intent))
          trackReaderUse(intent + '_selected', editionId || (quote ? sutra.id : undefined))
        openApp({ intent, quote, quoteLang, viaTabao })
      }}
    >
      {children}
    </a>
  )
}

function Wordmark() {
  const { home, tx } = useSite()
  return (
    <a href={home} className="site-wordmark" aria-label={tx('LUTA 汝塔首頁', 'LUTA 汝塔首页')}>
      <img src="/site-media/luta-icon.webp" alt={tx('汝塔 App 圖示', '汝塔 App 图标')} width="32" height="32" />
      <span>LUTA</span>
      <span className="wordmark-cjk">汝塔</span>
    </a>
  )
}

function useMenu() {
  const [open, setOpen] = useState(false)
  const container = useRef(null)
  const trigger = useRef(null)
  useEffect(() => {
    if (!open) return
    const escape = (e) => {
      if (e.key !== 'Escape') return
      if (container.current?.contains(document.activeElement)) trigger.current?.focus()
      setOpen(false)
    }
    const outside = (e) => {
      if (!container.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside)
    }
  }, [open])
  return { open, setOpen, container, trigger }
}

function ReadingBookLinks({ mobile = false, onNavigate }) {
  const { tx, locale, editionId } = useSite()
  return editions.filter(book => book.locale === locale).map(book => (
    <a key={book.path} href={book.path} className={mobile ? 'site-mobile-book' : undefined}
      aria-current={editionId === book.id ? 'page' : undefined} onClick={onNavigate}>
      <BookOpen size={mobile ? 16 : 17} />
      {tx('讀', '读')}{book.motherTitle ? '〈' + book.alternateName + '〉' : '《' + book.alternateName + '》'}
      {!mobile && <ArrowRight size={14} />}
    </a>
  ))
}

function ReadingMenu({ page }) {
  const { tx, libraryPath } = useSite()
  const { open, setOpen, container, trigger } = useMenu()
  return (
    <div
      ref={container}
      className="site-reading-menu"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') setOpen(true)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && !e.currentTarget.contains(document.activeElement)) setOpen(false)
      }}
      onBlur={(e) => {
        // WebKit may blur the trigger without focusing the clicked link.
        // Keep a hovered menu open until that link receives its click.
        if (!e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.matches(':hover')) setOpen(false)
      }}
    >
      <a
        href={libraryPath}
        aria-current={page === 'library' ? 'page' : undefined}
        onFocus={() => setOpen(true)}
      >
        {tx('閱讀專區', '阅读专区')}
      </a>
      <button
        type="button"
        ref={trigger}
        aria-label={tx('經書選單', '经书菜单')}
        aria-controls="site-book-links"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronDown size={15} />
      </button>
      <div className="site-book-links" id="site-book-links" hidden={!open}>
        <ReadingBookLinks />
      </div>
    </div>
  )
}

function Header({ page }) {
  const { home, tx, libraryPath } = useSite()
  const [compact, setCompact] = useState(false)
  const { open, setOpen, container, trigger } = useMenu()
  const items = [
    [home + '#remember', tx('閱讀日常', '阅读日常')],
    [home + '#scenes', tx('使用情境', '使用场景')],
    [home + '#features', tx('App 功能', 'App 功能')],
  ]
  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 48)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const links = items.map(([href, label]) => (
    <a key={href} href={href} onClick={() => setOpen(false)}>
      {label}
    </a>
  ))
  return (
    <header
      ref={container}
      className={'site-header' + (compact ? ' compact' : '') + (open ? ' expanded' : '')}
    >
      <div className="site-header-row">
        <button
          className="site-menu-button"
          aria-expanded={open}
          aria-controls="site-mobile-menu"
          ref={trigger}
          aria-label={open ? tx('關閉選單', '关闭菜单') : tx('開啟選單', '打开菜单')}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <Wordmark />
        <nav className="site-nav" aria-label={tx('主導覽', '主导航')}>
          {links}
          <ReadingMenu page={page} />
        </nav>
        <div className="site-header-end">
          <ActionLink>{tx('下載 App', '下载 App')}</ActionLink>
        </div>
      </div>
      <nav
        className="site-mobile-menu"
        id="site-mobile-menu"
        hidden={!open}
        aria-label={tx('行動版導覽', '移动导航')}
      >
        {links}
        <a
          href={libraryPath}
          aria-current={page === 'library' ? 'page' : undefined}
          onClick={() => setOpen(false)}
        >
          {tx('閱讀專區', '阅读专区')}
        </a>
        <ReadingBookLinks mobile onNavigate={() => setOpen(false)} />
        <ActionLink>{tx('選擇 App 下載方式', '选择 App 下载方式')}</ActionLink>
      </nav>
    </header>
  )
}

export function Daylight() {
  const { motion } = useSite()
  return (
    <div className="site-daylight" aria-hidden="true">
      {motion && (
        <video
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          poster="/site-media/daylight.webp"
          src="/site-media/daylight-loop.mp4"
        />
      )}
    </div>
  )
}

export function SectionTitle({ label, title, children }) {
  return (
    <div className="site-section-title">
      {label && <span className="site-chip">{label}</span>}
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  )
}

function PrivacySettings() {
  const { tx } = useSite()
  const [allowed, setAllowed] = useState(false)
  return (
    <details
      className="footer-privacy"
      onToggle={(e) => {
        if (e.currentTarget.open) setAllowed(readerMeasurementAllowed())
      }}
    >
      <summary>{tx('隱私設定', '隐私设置')}</summary>
      <button onClick={requestMeasurementConsentSettings}>{tx('廣告衡量設定', '广告衡量设置')}</button>
      <label>
        <input
          type="checkbox"
          checked={allowed}
          onChange={(e) => setAllowed(setReaderMeasurementAllowed(e.target.checked))}
        />
        {tx('分享閱讀功能使用情況', '分享阅读功能使用情况')}
      </label>
      <p>
        {tx(
          '汝塔用經號和操作類別改善閱讀體驗，選句內容與個人進度留在瀏覽器。',
          '汝塔用经号和操作类别改进阅读体验，选句内容与个人进度留在浏览器。'
        )}
      </p>
    </details>
  )
}

function LanguageMenu() {
  const location = useLocation()
  const query = new URLSearchParams(location.search)
  for (const key of ['locale', 'state', 'click_id', 'legacy_slug']) query.delete(key)
  const suffix = query.size ? '?' + query : ''
  const { tx, locale, page } = useSite()
  const { open, setOpen, container, trigger } = useMenu()
  const openedByHover = useRef(false)
  return (
    <details
      className="site-language"
      ref={container}
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse' && !e.currentTarget.open) {
          openedByHover.current = true
          setOpen(true)
        }
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && !e.currentTarget.contains(document.activeElement)) {
          openedByHover.current = false
          setOpen(false)
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <summary
        ref={trigger}
        onClick={(e) => {
          // A mouse click on a hover-opened trigger pins the existing menu open.
          if (e.detail && open && openedByHover.current) e.preventDefault()
          openedByHover.current = false
        }}
      >
        <Globe size={16} />
        {tx('繁體中文', '简体中文')}
        <ChevronDown size={14} />
      </summary>
      <nav aria-label={tx('選擇語言', '选择语言')}>
        {['zh-tw', 'zh-cn'].map((lang) => (
          <Link
            to={(location.pathname === '/' ? '/global/' + lang : readingPathFor(location.pathname, lang)) + suffix + location.hash}
            reloadDocument={page !== 'reader'}
            replace={page === 'reader'}
            preventScrollReset
            onClick={() => {
              saveLanguagePreference(lang === 'zh-tw' ? 'zhTW' : 'zh')
              setOpen(false)
            }}
            key={lang}
            lang={lang}
            aria-current={lang === locale ? 'true' : undefined}
          >
            {lang === 'zh-tw' ? '繁體中文' : '简体中文'}
          </Link>
        ))}
      </nav>
    </details>
  )
}

function SiteFooter() {
  const { tx, languageKey, locale, libraryPath } = useSite()
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div>
          <h2>{tx('經典閱讀', '经典阅读')}</h2>
          <a href={libraryPath}>{tx('閱讀專區', '阅读专区')}</a>
          {editions.filter(book => book.locale === locale).map(book =>
            <a key={book.path} href={book.path}>{book.motherTitle ? '〈' + book.alternateName + '〉' : '《' + book.alternateName + '》'}全文</a>
          )}
          <ActionLink chooseStore id="download-options" className="text-link">
            {tx('選擇 App 下載方式', '选择 App 下载方式')}
          </ActionLink>
        </div>
        <div>
          <h2>{tx('關於汝塔', '关于汝塔')}</h2>
          <a href={localizedPageHref('/contact', languageKey)}>{tx('聯絡我們', '联系我们')}</a>
          <a href={localizedPageHref('/privacy', languageKey)}>{tx('隱私政策', '隐私政策')}</a>
          <a href={localizedPageHref('/terms', languageKey)}>{tx('使用條款', '使用条款')}</a>
          <PrivacySettings />
        </div>
        <div>
          <h2>{tx('社群', '社群')}</h2>
          {FOOTER_SOCIAL_CHANNELS.map((ch) => (
            <div key={ch.id} className="footer-channel">
              <a href={ch.group} target="_blank" rel="noreferrer">
                {ch.name} {ch.id === 'facebook' ? tx('社團', '社群') : tx('群組', '群组')}
              </a>
              {ch.contact && (
                <a
                  href={ch.contact}
                  aria-label={[ch.name, tx('聯絡團隊', '联系团队'), ch.phone].filter(Boolean).join(' ')}
                  target="_blank"
                  rel="noreferrer"
                >
                  {ch.phone || tx('聯絡團隊', '联系团队')}
                </a>
              )}
              {ch.page && (
                <a href={ch.page} target="_blank" rel="noreferrer">
                  {tx('官方專頁', '官方主页')}
                </a>
              )}
            </div>
          ))}
        </div>
        <div>
          <h2>{tx('語言', '语言')}</h2>
          <LanguageMenu />
        </div>
      </div>
      <div className="site-footer-signature">
        <a href={'/global/' + locale} aria-label="汝塔 LUTA">
          LUTA
        </a>
        <p>{tx('與您一起修學', '与您一起修学')}</p>
      </div>
      <div className="site-footer-bottom">
        <span>{tx('汝塔 · 經典閱讀與聽讀', '汝塔 · 经典阅读与听读')}</span>
        <span suppressHydrationWarning>© {new Date().getFullYear()} 汝塔 LUTA</span>
      </div>
    </footer>
  )
}

// This fragment works on first paint, before React can handle a tap, and with scripts off.
function DownloadFallback({ opening, close }) {
  const { tx } = useSite()
  return (
    <div id={downloadAnchor} className="download-fallback" data-opening={opening || undefined} role="dialog" aria-modal="true" aria-labelledby="download-fallback-title">
      <div className="site-modal download-modal">
        <a className="site-close" href="#site-main" aria-label={tx('關閉', '关闭')} onClick={(event) => {
          event.preventDefault()
          close()
        }}><X size={17} /></a>
        <h2 id="download-fallback-title">{tx('下載汝塔 App', '下载汝塔 App')}</h2>
        <div className="modal-actions">
          <a className="site-action" href={config.downloads.appStoreGlobal}>{tx('前往 App Store 下載', '前往 App Store 下载')}</a>
          <a className="soft-action" href={config.downloads.googlePlay}>{tx('前往 Google Play 下載', '前往 Google Play 下载')}</a>
        </div>
        <p className="download-fallback-status" role="status">{tx('正在載入下載方式…', '正在加载下载方式…')}</p>
      </div>
    </div>
  )
}

export default function SiteFrame({ locale = 'zh-tw', page = 'home', quickDownload, downloadRegion, editionId, children }) {
  const hydrating = useHydrating()
  const tw = locale !== 'zh-cn'
  const tx = (traditional, simplified) => (tw ? traditional : simplified)
  const location = useLocation()
  const navigate = useNavigate()
  const [handoff, openApp] = useState(null)
  const openedByFragment = location.hash === '#' + downloadAnchor
  const activeHandoff = handoff || (!hydrating && openedByFragment ? { intent: 'download' } : null)
  function closeHandoff() {
    openApp(null)
    if (openedByFragment) {
      navigate({ pathname: location.pathname, search: location.search, hash: '' }, {
        replace: true, state: location.state, preventScrollReset: true,
      })
    }
  }
  const [motion, setMotion] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setMotion(!media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  return (
    <SiteContext.Provider
      value={{
        tx,
        openApp,
        hydrating,
        downloadMarket: hydrating ? 'global' : downloadRegion?.market,
        quickDownload,
        editionId,
        motion,
        page,
        locale,
        home: '/global/' + locale,
        libraryPath: readingPathFor(libraryPath, locale),
        bookPath: readingPathFor(bookPath, locale),
        languageKey: tw ? 'zhTW' : 'zh',
      }}
    >
      <div className="luta-site" data-page={page}>
        <a href="#site-main" className="site-skip">
          {tx('跳至主要內容', '跳到主要内容')}
        </a>
        <Header page={page} />
        <main id="site-main" tabIndex="-1">
          {children}
        </main>
        <SiteFooter />
        <DownloadFallback opening={handoff?.intent === 'download'} close={closeHandoff} />
        {activeHandoff && (
          <Suspense fallback={null}>
            <DownloadDialog handoff={activeHandoff} region={downloadRegion} close={closeHandoff} />
          </Suspense>
        )}
      </div>
    </SiteContext.Provider>
  )
}
export function ArrowLink({ href, children, ...rest }) {
  return (
    <a className="site-arrow-link" href={href} {...rest}>
      {children}
      <ArrowRight size={17} aria-hidden="true" />
    </a>
  )
}
