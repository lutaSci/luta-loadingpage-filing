import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { getMarketingContent } from '../content/marketingLanding.js'
import { useStoreActionAdapter } from '../components/marketing/useStoreActionAdapter.js'
import { MARKETING_ACTION_KEYS } from '../lib/marketingStoreActions.js'
import { useSmartLinkJourney } from '../contexts/SmartLinkJourneyContext.jsx'
import { useLanguage } from '../contexts/LanguageContext.jsx'
import { applyMarketingMetadata, MARKETING_ORIGIN } from '../lib/marketingSeo.js'
import { explicitPageLanguage } from '../lib/pageLocale.js'
import SmartLinkRecoveryNotice from '../components/SmartLinkRecoveryNotice.jsx'
import { editions, readingPages } from './edition.js'
import SiteFrame from './SiteFrame.jsx'
import { useHydrating } from './SiteContext.js'
import Home from './Home.jsx'
import Library from './Library.jsx'
import Reader from './Reader.jsx'
import HeartSutraNotes from './HeartSutraNotes.jsx'
import { embeddedBookCards } from './reflectionArchive.js'

const bookNotes = { T0251: HeartSutraNotes }

export function WebsiteView({ locale, page = 'home', recovery = false, quickDownload, initialCards }) {
  const { pathname } = useLocation()
  const edition = editions.find((book) => book.path === pathname.replace(/\/+$/, ''))
  const Notes = edition && bookNotes[edition.id]
  return (
    <SiteFrame locale={locale} page={page} quickDownload={quickDownload} editionId={edition?.id}>
      {recovery && <SmartLinkRecoveryNotice copy={getMarketingContent(locale).recovery} />}
      {page === 'reader' && edition ? (
        <Reader key={edition.path} edition={edition} Notes={Notes}
          initialCards={initialCards ?? embeddedBookCards(edition.catalogUUID)} />
      ) : page === 'library' ? (
        <Library />
      ) : (
        <Home />
      )}
    </SiteFrame>
  )
}

export default function Website({ locale = 'zh-tw', page = 'home' }) {
  const hydrating = useHydrating()
  const { pathname, search } = useLocation()
  const { changeLanguage } = useLanguage()
  const content = getMarketingContent(locale)
  const { entry, usesHomepageSurface } = useSmartLinkJourney()
  const stores = useStoreActionAdapter({ locale: content.locale, placement: 'website_download' })
  const quickDownload = () => {
    if (entry || usesHomepageSurface || !['ios', 'android'].includes(stores.device)) return false
    const action = stores.primaryAction
    if (
      !action ||
      action.status !== 'ready' ||
      ![
        MARKETING_ACTION_KEYS.APPLE_STORE,
        MARKETING_ACTION_KEYS.GOOGLE_PLAY,
        MARKETING_ACTION_KEYS.VERIFIED_APK,
      ].includes(action.actionKey)
    )
      return false
    return stores.activatePrimary()
  }
  useEffect(() => {
    const book = readingPages[pathname.replace(/\/+$/, '')]
    changeLanguage(content.languageKey, { persist: Boolean(explicitPageLanguage(pathname, search)) })
    if (!book) {
      applyMarketingMetadata(content, { pathname })
      return
    }
    document.documentElement.lang = 'zh-TW'
    document.title = book.title
    document
      .querySelector('link[rel=canonical]')
      ?.setAttribute('href', MARKETING_ORIGIN + pathname.replace(/\/+$/, ''))
    for (const [selector, value] of [
      ['meta[name="description"]', book.description],
      ['meta[property="og:description"]', book.description],
      ['meta[name="twitter:description"]', book.description],
      ['meta[property="og:title"]', book.title],
      ['meta[name="twitter:title"]', book.title],
      ['meta[property="og:url"]', MARKETING_ORIGIN + pathname.replace(/\/+$/, '')],
      ['meta[property="og:locale"]', 'zh_TW'],
    ]) {
      document.querySelector(selector)?.setAttribute('content', value)
    }
    for (const link of document.querySelectorAll(
      'link[rel=alternate][hreflang], meta[property="og:locale:alternate"]'
    ))
      link.remove()
  }, [changeLanguage, content, pathname, search])
  return (
    <WebsiteView
      locale={hydrating && pathname === '/' ? 'zh-cn' : locale}
      page={page}
      quickDownload={quickDownload}
      recovery={!hydrating && page === 'home'}
    />
  )
}
