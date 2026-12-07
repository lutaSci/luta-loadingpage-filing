import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { getMarketingContent } from '../content/marketingLanding.js'
import { useStoreActionAdapter } from '../components/marketing/useStoreActionAdapter.js'
import { MARKETING_ACTION_KEYS } from '../lib/marketingStoreActions.js'
import { useSmartLinkJourney } from '../contexts/SmartLinkJourneyContext.jsx'
import { useLanguage } from '../contexts/LanguageContext.jsx'
import { applyMarketingMetadata, MARKETING_ORIGIN, updateMarketingAlternates } from '../lib/marketingSeo.js'
import SmartLinkRecoveryNotice from '../components/SmartLinkRecoveryNotice.jsx'
import { editions, readingPages, readingAlternates } from './edition.js'
import SiteFrame from './SiteFrame.jsx'
import { useHydrating } from './SiteContext.js'
import { useWebsiteDownloadRegion } from './useWebsiteDownloadRegion.js'
import Home from './Home.jsx'
import Library from './Library.jsx'
import Reader from './Reader.jsx'
import HeartSutraNotes from './HeartSutraNotes.jsx'
import { embeddedBookCards } from './reflectionArchive.js'

const bookNotes = { T0251: HeartSutraNotes }

export function WebsiteView({ locale, page = 'home', recovery = false, quickDownload, downloadRegion, initialCards }) {
  const { pathname } = useLocation()
  const edition = editions.find((book) => book.path === pathname.replace(/\/+$/, ''))
  const Notes = edition && bookNotes[edition.id]
  return (
    <SiteFrame locale={locale} page={page} quickDownload={quickDownload} downloadRegion={downloadRegion} editionId={edition?.id}>
      {recovery && <SmartLinkRecoveryNotice copy={getMarketingContent(locale).recovery} />}
      {page === 'reader' && edition ? (
        <Reader key={edition.path} edition={edition} Notes={Notes}
          initialCards={initialCards ?? embeddedBookCards(edition.catalogUUID, getMarketingContent(locale).locale)} />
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
  const journey = useSmartLinkJourney()
  const downloadRegion = useWebsiteDownloadRegion(journey)
  const stores = useStoreActionAdapter({ locale: content.locale, placement: 'website_download', websiteMarket: downloadRegion.market })
  const quickDownload = () => {
    if (journey.entry || journey.usesHomepageSurface || !downloadRegion.confirmed || !['ios', 'android'].includes(stores.device)) return false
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
    changeLanguage(content.languageKey, { persist: false })
    if (!book) {
      applyMarketingMetadata(content, { pathname })
      return
    }
    document.documentElement.lang = content.locale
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
      ['meta[property="og:locale"]', content.locale.replace('-', '_')],
    ]) {
      document.querySelector(selector)?.setAttribute('content', value)
    }
    updateMarketingAlternates(document, readingAlternates(pathname))
  }, [changeLanguage, content, pathname, search])
  return (
    <WebsiteView
      locale={hydrating && pathname === '/' && typeof document !== 'undefined' ? document.documentElement.lang.toLowerCase() : locale}
      page={page}
      quickDownload={quickDownload}
      downloadRegion={downloadRegion}
      recovery={!hydrating && page === 'home'}
    />
  )
}
