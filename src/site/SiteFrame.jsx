import { aboutPathFor } from './aboutLuta.js'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowRight, BookOpen, Check, ChevronDown, Globe, Menu, X } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { saveLanguagePreference } from '../lib/languagePreference.js'
import { buildInstallEntryUrl } from '../lib/attributionState.js'
import { config } from '../config/index.js'
import { localizedPageHref } from '../lib/pageLocale.js'
import {
  readerMeasurementAllowed,
  setReaderMeasurementAllowed,
  subscribeReaderMeasurement,
  requestMeasurementConsentSettings,
} from '../lib/measurementConsent.js'
import { FOOTER_SOCIAL_CHANNELS } from '../content/footerSocialChannels.js'
import { getMarketingContent } from '../content/marketingLanding.js'
import { observeDownloadOption } from './downloadOptionVisibility.js'
import { trackStoreClick, trackStoreOption } from '../components/marketing/useStoreActionAdapter.js'
import { MARKETING_ACTION_KEYS } from '../lib/marketingStoreActions.js'
import { trackReaderUse } from '../lib/analytics.js'
import { featuredEditions } from './librarySearch.js'
import { readingEntryTitle, libraryPath, tabaoEntry, readingPathFor } from './editionShared.js'
import { useReadings, SiteContext, useHydrating, useSite } from './SiteContext.js'
import useMenu from './useMenu.js'
import './theme.css'
import './home-frame.css'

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
          trackReaderUse(intent + '_selected', editionId || (quote ? 'T0251' : undefined))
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

function ReadingBookLinks({ mobile = false, onNavigate }) {
  const { editions } = useReadings()
  const { tx, locale, libraryPath } = useSite()
  const currentPath = useLocation().pathname.replace(/\/+$/, '')
  const books = featuredEditions(editions.filter(book => book.locale === locale))
  return (
    <>
      <span className="featured-heading">{tx('精選常讀經咒', '精选常读经咒')}</span>
      <div className="featured-books">
        {books.map(book => (
          <a key={book.path} href={book.path} className={mobile ? 'site-mobile-book' : undefined}
            aria-current={currentPath === book.path ? 'page' : undefined} onClick={onNavigate}>
            <BookOpen size={16} />{book.alternateName}
          </a>
        ))}
      </div>
      <a className="all-readings" href={libraryPath} onClick={onNavigate}>
        {tx('查看全部經咒與專題', '查看全部经咒与专题')} <ArrowRight size={15} />
      </a>
    </>
  )
}

function ReadingMenu({ page }) {
  const { tx, libraryPath } = useSite()
  const { open, setOpen, container, trigger } = useMenu()
  const closeTimer = useRef(null)
  useEffect(() => () => clearTimeout(closeTimer.current), [])

  return (
    <div
      ref={container}
      className="site-reading-menu"
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return
        clearTimeout(closeTimer.current)
        setOpen(true)
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'mouse') return
        // Allow a short diagonal detour without interrupting keyboard navigation.
        closeTimer.current = setTimeout(() => {
          if (!container.current?.contains(document.activeElement)) setOpen(false)
        }, 200)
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

function HeaderLanguage() {
  const { tx } = useSite()
  const { open, setOpen, container, trigger } = useMenu()
  return (
    <div
      className="top-locale"
      ref={container}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button
        type="button"
        ref={trigger}
        aria-expanded={open}
        aria-controls="lang-options"
        aria-label={tx('切換語言，目前為繁體中文', '切换语言，当前为简体中文')}
        onClick={() => setOpen(!open)}
      >
        <Globe size={19} strokeWidth={1.7} />
        {tx('繁體中文', '简体中文')}
        <ChevronDown size={15} />
      </button>
      <nav id="lang-options" aria-label={tx('選擇語言', '选择语言')} hidden={!open}>
        <LanguageLinks check onSelect={() => setOpen(false)} />
      </nav>
    </div>
  )
}

function Header({ page }) {
  const hydrating = useHydrating()
  const { home, tx, libraryPath, aboutPath } = useSite()
  const [compact, setCompact] = useState(false)
  const { open, setOpen, container, trigger } = useMenu()
  const items = [
    [home + '#features', tx('App 功能', 'App 功能')],
    [home + '#remember', tx('閱讀日常', '阅读日常')],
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
          <a href={aboutPath} aria-current={page === 'about' ? 'page' : undefined}>
            了解汝塔
          </a>
        </nav>
        <div className="site-header-end">
          {page === 'about' && hydrating
            ? <a href={aboutPathFor(tx('zh-cn', 'zh-tw'))}>{tx('简体', '繁體')}</a>
            : (page === 'home' || page === 'about') && <HeaderLanguage />}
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
        <a
          href={aboutPath}
          aria-current={page === 'about' ? 'page' : undefined}
          onClick={() => setOpen(false)}
        >
          了解汝塔
        </a>
        {page === 'about' && <LanguageLinks onSelect={() => setOpen(false)} />}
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
  const allowed = useSyncExternalStore(subscribeReaderMeasurement, readerMeasurementAllowed, () => false)
  return (
    <details className="footer-privacy">
      <summary>{tx('隱私設定', '隐私设置')}</summary>
      <button onClick={() => requestMeasurementConsentSettings()}>{tx('廣告衡量設定', '广告衡量设置')}</button>
      <label>
        <input
          type="checkbox"
          checked={allowed}
          onChange={(e) => setReaderMeasurementAllowed(e.target.checked)}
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

export function LanguageLinks({ onSelect, check = false }) {
  const location = useLocation()
  const { locale, page, hydrating } = useSite()
  const query = new URLSearchParams(hydrating ? '' : location.search)
  for (const key of ['locale', 'state', 'click_id', 'legacy_slug']) query.delete(key)
  const suffix = query.size ? '?' + query : ''
  const hash = hydrating ? '' : location.hash
  return ['zh-tw', 'zh-cn'].map((lang) => (
    <Link
      to={(location.pathname === '/' ? '/global/' + lang : readingPathFor(location.pathname, lang)) + suffix + hash}
      reloadDocument={page !== 'reader'}
      replace={page === 'reader'}
      preventScrollReset
      onClick={() => {
        saveLanguagePreference(lang === 'zh-tw' ? 'zhTW' : 'zh')
        onSelect?.()
      }}
      key={lang}
      lang={lang}
      aria-current={lang === locale ? 'true' : undefined}
    >
      {lang === 'zh-tw' ? '繁體中文' : '简体中文'}
      {check && lang === locale && <Check size={17} aria-hidden="true" />}
    </Link>
  ))
}

function LanguageMenu() {
  const { tx, page } = useSite()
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
        // WebKit may blur the summary without focusing the clicked language link.
        if (page === 'home' && !e.relatedTarget) return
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
      <nav
        aria-label={tx('選擇語言', '选择语言')}
        onMouseDown={(e) => {
          // WebKit can blur the summary and close the menu before the link receives its click.
          if (e.button === 0 && e.target.closest('a[lang]')) e.preventDefault()
        }}
      >
        <LanguageLinks onSelect={() => setOpen(false)} />
      </nav>
    </details>
  )
}

function SiteFooter() {
  const { editions } = useReadings()
  const { tx, languageKey, locale, libraryPath, aboutPath, page } = useSite()
  const books = editions.filter(book => book.locale === locale)
  const titles = new Map([
    ['dedication-verses-guide', tx('讀經迴向文', '读经回向文')],
    ['daily-liturgy-sutras-dharanis-guide', tx('在家早晚課', '在家早晚课')],
    ['beginner-sutra-reading-guide', tx('初讀佛經', '初读佛经')],
  ])
  const guides = books.filter(book => book.contentKind === 'guide')
  const featured = [
    ...Array.from(titles.keys(), id => guides.find(book => book.pageId === id)).filter(Boolean),
    ...guides.filter(book => !titles.has(book.pageId)),
  ].slice(0, 3)
  const guideLinks = featured.length > 0 && (
    <div className="footer-guides">
      <h2>{tx('專題閱讀', '专题阅读')}</h2>
      {featured.map(book =>
        <a key={book.path} href={book.path}>{titles.get(book.pageId) ?? book.title}</a>
      )}
      <Link className="footer-more" to={libraryPath + '#guides'} reloadDocument={page !== 'library'}>
        {tx('更多專題', '更多专题')} <ArrowRight size={15} aria-hidden="true" />
      </Link>
    </div>
  )
  const download = (
    <ActionLink chooseStore id="download-options" className="text-link">
      {page === 'home' ? tx('App 下載方式', 'App 下载方式') : tx('選擇 App 下載方式', '选择 App 下载方式')}
    </ActionLink>
  )
  return (
    <footer className="site-footer" id="site-footer">
      <div className="site-footer-inner">
        {page === 'home' ? (
          <div className="footer-home-readings">
            <h2 id="footer-reading-title">{tx('經典閱讀', '经典阅读')}</h2>
            <nav className="footer-picks" aria-labelledby="footer-reading-title">
              {featuredEditions(books).slice(0, 5).map(book => (
                <a key={book.path} href={book.path}>《{book.alternateName}》</a>
              ))}
              <a className="footer-more" href={libraryPath}>
                {tx('更多經典', '更多经典')} <ArrowRight size={16} aria-hidden="true" />
              </a>
            </nav>
            {guideLinks}
          </div>
        ) : guideLinks || (
          <div>
            <h2>{tx('經典閱讀', '经典阅读')}</h2>
            <a href={libraryPath}>{tx('閱讀專區', '阅读专区')}</a>
            {books.map(book =>
              <a key={book.path} href={book.path}>{readingEntryTitle(book) + (book.isExcerpt ? tx('選讀', '选读') : '全文')}</a>
            )}
            {download}
          </div>
        )}
        <div>
          <h2>{tx('關於汝塔', '关于汝塔')}</h2>
          <a href={aboutPath} aria-current={page === 'about' ? 'page' : undefined}>了解汝塔</a>
          <a href={localizedPageHref('/contact', languageKey)}>{tx('聯絡我們', '联系我们')}</a>
          <a href={localizedPageHref('/privacy', languageKey)}>{tx('隱私政策', '隐私政策')}</a>
          <a href={localizedPageHref('/terms', languageKey)}>{tx('使用條款', '使用条款')}</a>
          <PrivacySettings />
          {(page === 'home' || featured.length > 0) && download}
        </div>
        <div>
          <h2>{page === 'home' ? tx('加入讀經社群', '加入读经社群') : '社群'}</h2>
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
function DownloadFallback({ opening, close, seen, retry }) {
  const { tx, locale, hydrating } = useSite()
  const storeLocale = getMarketingContent(locale).locale
  const linkProps = actionKey => {
    // These native hrefs always point to the global stores, regardless of page language.
    const state = { actionKey, placement: 'website_download', locale: storeLocale, market: 'global' }
    const context = { download_path: 'fallback' }
    return {
      ref: seen ? node => observeDownloadOption(node, () => trackStoreOption(state, seen, context)) : null,
      onClick: () => trackStoreClick(state, storeLocale, context),
    }
  }
  return (
    <div id={downloadAnchor} className="download-fallback" data-opening={hydrating ? undefined : opening || !!retry} role="dialog" aria-modal="true" aria-labelledby="download-fallback-title">
      <div className="site-modal download-modal">
        <a className="site-close" href="#site-main" aria-label={tx('關閉', '关闭')} onClick={(event) => {
          event.preventDefault()
          close()
        }}><X size={17} /></a>
        <h2 id="download-fallback-title">{retry ? tx('暫時無法載入', '暂时无法加载') : tx('下載汝塔 App', '下载汝塔 App')}</h2>
        {(!retry || opening) && (
          <div className="modal-actions">
            <a className="site-action" href={config.downloads.appStoreGlobal} {...linkProps(MARKETING_ACTION_KEYS.APPLE_STORE)}>{tx('前往 App Store 下載', '前往 App Store 下载')}</a>
            <a className="soft-action" href={config.downloads.googlePlay} {...linkProps(MARKETING_ACTION_KEYS.GOOGLE_PLAY)}>{tx('前往 Google Play 下載', '前往 Google Play 下载')}</a>
          </div>
        )}
        {retry ? (
          <button type="button" className="soft-action" onClick={retry}>{tx('再試一次', '重试')}</button>
        ) : (
          <p className="download-fallback-status" role="status">{tx('正在載入下載方式…', '正在加载下载方式…')}</p>
        )}
      </div>
    </div>
  )
}

export default function SiteFrame({ locale = 'zh-tw', page = 'home', quickDownload, downloadRegion, editionId, children }) {
  const hydrating = useHydrating()
  const { editions } = useReadings()
  const heart = editions.find(book => book.path === libraryPath + '/heart-sutra')
  const tw = locale !== 'zh-cn'
  const tx = (traditional, simplified) => (tw ? traditional : simplified)
  const location = useLocation()
  const navigate = useNavigate()
  const [handoff, openApp] = useState(null)
  const openedByFragment = location.hash === '#' + downloadAnchor
  const activeHandoff = handoff || (!hydrating && openedByFragment ? { intent: 'download' } : null)
  // Keep the same round across lazy loading, hash re-renders and the dialog handoff.
  const openPath = activeHandoff ? location.pathname.replace(/\/+$/, '') || '/' : null
  const seen = useMemo(() => openPath ? new Set() : null, [openPath])
  // Leaving through a native link can cancel the import. Keep the reader mounted
  // and cache only a successful load, so retrying never replays the selection.
  const [DownloadDialog, setDownloadDialog] = useState(null)
  const [failedRound, setFailedRound] = useState(null)
  const useRetryUrl = useRef(false)
  const retry = seen && seen === failedRound ? () => setFailedRound(null) : null
  useEffect(() => {
    if (!seen || DownloadDialog || seen === failedRound) return
    let active = true
    // Some browsers remember a failed module URL until navigation. Vite emits
    // a separate entry for the same source, loaded only after a failed attempt.
    const pending = useRetryUrl.current ? import('./DownloadDialog.jsx?retry') : import('./DownloadDialog.jsx')
    pending.then(
      // A completed module is reusable after close. Only a failure belongs to this round.
      ({ default: Dialog }) => setDownloadDialog(() => Dialog),
      () => {
        useRetryUrl.current = true
        if (active) setFailedRound(seen)
      },
    )
    return () => { active = false }
  }, [seen, DownloadDialog, failedRound])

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
        aboutPath: aboutPathFor(locale),
        libraryPath: readingPathFor(libraryPath, locale),
        heart,
        bookPath: heart && readingPathFor(heart.path, locale),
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
        <DownloadFallback seen={seen} opening={activeHandoff?.intent === 'download'} close={closeHandoff} retry={retry} />
        {activeHandoff && DownloadDialog && (
          <DownloadDialog seen={seen} handoff={activeHandoff} region={downloadRegion} close={closeHandoff} />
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
