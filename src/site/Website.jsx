import { aboutAlternates, aboutCopy, aboutSchemaFor, isAboutPath } from './aboutLuta.js'
import { use, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { getMarketingContent } from '../content/marketingLanding.js'
import { useStoreActionAdapter } from '../components/marketing/useStoreActionAdapter.js'
import { MARKETING_ACTION_KEYS } from '../lib/marketingStoreActions.js'
import { useSmartLinkJourney } from '../contexts/SmartLinkJourneyContext.jsx'
import { useLanguage } from '../contexts/LanguageContext.jsx'
import { applyMarketingMetadata, MARKETING_ORIGIN, updateMarketingAlternates } from '../lib/marketingSeo.js'
import SmartLinkRecoveryNotice from '../components/SmartLinkRecoveryNotice.jsx'
import { bookSchema, readingAlternates } from './editionShared.js'
import SiteFrame from './SiteFrame.jsx'
import { useHydrating, useReadings } from './SiteContext.js'
import { useWebsiteDownloadRegion } from './useWebsiteDownloadRegion.js'
import AboutLuta from './AboutLuta.jsx'
import Home from './Home.jsx'
import Library from './Library.jsx'
import Reader from './Reader.jsx'
import HeartSutraNotes from './HeartSutraNotes.jsx'
import Guide from './Guide.jsx'
import EditionNotes from './EditionNotes.jsx'
import { embeddedBookCards } from './reflectionArchive.js'

const shortcutContext = { download_path: 'direct' }
const bookNotes = { T0251: HeartSutraNotes }

export function WebsiteView({ locale, page = 'home', recovery = false, quickDownload, downloadRegion, initialCards, smartDownload }) {
  const { loadedEdition, loadEdition } = useReadings()
  const { pathname } = useLocation()
  const path = pathname.replace(/\/+$/, '')
  const edition = page === 'reader' ? loadedEdition(path) || use(loadEdition(path)) : null
  useEffect(() => {
    if (!edition) return
    const schema = document.getElementById('reading-schema') || document.createElement('script')
    schema.type = 'application/ld+json'
    schema.id = 'reading-schema'
    schema.textContent = JSON.stringify(bookSchema(edition))
    if (!schema.isConnected) document.head.appendChild(schema)
    return () => schema.remove()
  }, [edition])
  const Notes = edition?.notes ? EditionNotes : edition && bookNotes[edition.id]
  return (
    <SiteFrame locale={locale} page={page} quickDownload={quickDownload} downloadRegion={downloadRegion} editionId={edition?.id}>
      {recovery && <SmartLinkRecoveryNotice copy={getMarketingContent(locale).recovery} />}
      {edition?.contentKind === 'guide' ? (
        <Guide edition={edition} />
      ) : page === 'reader' && edition ? (
        <Reader key={edition.pageId || edition.id} edition={edition} Notes={Notes}
          initialCards={initialCards ?? embeddedBookCards(edition.catalogUUID, getMarketingContent(locale).locale)} />
      ) : page === 'about' ? (
        <AboutLuta smartDownload={smartDownload} />
      ) : page === 'library' ? (
        <Library />
      ) : (
        <Home />
      )}
    </SiteFrame>
  )
}

export default function Website({ locale = 'zh-tw', page = 'home' }) {
  const { readingPages } = useReadings()
  const hydrating = useHydrating()
  const { pathname, search } = useLocation()
  const { changeLanguage } = useLanguage()
  const content = getMarketingContent(locale)
  const journey = useSmartLinkJourney()
  const downloadRegion = useWebsiteDownloadRegion(journey)
  const shortcutStores = useStoreActionAdapter({
    locale: content.locale, placement: 'website_download',
    websiteMarket: downloadRegion.market, analyticsContext: shortcutContext,
  })
  const quickDownload = () => {
    if (journey.entry || journey.usesHomepageSurface || shortcutStores.device !== 'android') return false
    const action = shortcutStores.primaryAction
    if (
      !action ||
      action.status !== 'ready' ||
      ![
        MARKETING_ACTION_KEYS.GOOGLE_PLAY,
        MARKETING_ACTION_KEYS.VERIFIED_APK,
      ].includes(action.actionKey)
    )
      return false
    return shortcutStores.activatePrimary()
  }
  useEffect(() => {
    const about = isAboutPath(pathname)
    const book = about ? aboutCopy[content.localeKey] : readingPages[pathname.replace(/\/+$/, '')]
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
    document.querySelector('meta[property="og:locale:alternate"]')
      ?.setAttribute('content', content.localeKey === 'zh-cn' ? 'zh_TW' : 'zh_CN')
    updateMarketingAlternates(document, about ? aboutAlternates : readingAlternates(pathname.replace(/\/+$/, '')))
    if (about) {
      const schema = document.getElementById('about-schema') || document.createElement('script')
      schema.id = 'about-schema'
      schema.type = 'application/ld+json'
      schema.textContent = JSON.stringify(aboutSchemaFor(content.localeKey))
      if (!schema.isConnected) document.head.appendChild(schema)
      return () => schema.remove()
    }
  }, [changeLanguage, content, pathname, readingPages, search])
  return (
    <WebsiteView
      locale={hydrating && pathname === '/' && typeof document !== 'undefined' ? document.documentElement.lang.toLowerCase() : locale}
      page={page}
      quickDownload={quickDownload}
      downloadRegion={downloadRegion}
      smartDownload={!hydrating && journey.usesHomepageSurface}
      recovery={!hydrating && page === 'home'}
    />
  )
}
