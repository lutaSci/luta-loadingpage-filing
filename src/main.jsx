import { ABOUT_PATHS, isAboutPath } from './site/aboutLuta.js'
import { startMeasurementPage } from './lib/measurementRun.js'
import { StrictMode, Suspense, lazy } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import './index.css'
import { libraryPath, readingPathFor } from './site/editionShared.js'
import { BrowserOnly, ReadingContext } from './site/SiteContext.js'
import { LanguageProvider } from './contexts/LanguageContext.jsx'
import { SmartLinkJourneyProvider } from './contexts/SmartLinkJourneyContext.jsx'
import { PublicPageLanguage, PageLoading } from './components/PublicPageLanguage.jsx'
import MeasurementConsentBanner from './components/MeasurementConsentBanner.jsx'
import MobileAppHandoff from './components/MobileAppHandoff.jsx'

const loadRootHomepage = () => import('./pages/RootHomepage.jsx')
const Privacy = lazy(() => import('./pages/Privacy.jsx'))
const Terms = lazy(() => import('./pages/Terms.jsx'))
const TaiwanLegal = lazy(() => import('./pages/TaiwanLegal.jsx'))
const Contact = lazy(() => import('./pages/Contact.jsx'))
const SmartLinkInstallEntry = lazy(() => import('./pages/SmartLinkInstallEntry.jsx'))
const loadPublicSite = () => import('./site/Website.jsx')
const RetiredMarketingLocaleRedirect = lazy(() => import('./pages/RetiredMarketingLocaleRedirect.jsx'))

async function attachClient() {
  const mount = document.getElementById('root')
  let RootHomepage = lazy(loadRootHomepage)
  let MarketingLanding = lazy(loadPublicSite)

  const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/'
  const prerendered = Boolean(mount.querySelector('.luta-site'))
  // Vite removes the static catalogue, including the bundled Heart Sutra, in website mode.
  const readings = import.meta.env.MODE === 'website'
    ? (await import('./site/websiteSnapshot.js')).clientSnapshot(document, cleanPath, prerendered)
    : await import('./site/edition.js')
  // Never replace an intact server document with an unrelated client fallback.
  if (!readings) return
  const { editions, loadEdition } = readings
  const catalogReady = readings.loadCatalog?.()
  if (prerendered) {
    if (cleanPath === '/') {
      const [rootMod] = await Promise.all([loadRootHomepage(), catalogReady])
      RootHomepage = rootMod.default
    } else {
      const initialEdition = editions.some(item => item.path === cleanPath) ? loadEdition(cleanPath) : null
      const [site] = await Promise.all([loadPublicSite(), catalogReady, initialEdition])
      if (!isAboutPath(cleanPath)) await loadEdition(cleanPath)
      MarketingLanding = site.default
    }
  } else {
    await catalogReady
  }

  const app = (
    <StrictMode>
      <ReadingContext.Provider value={readings}>
        <LanguageProvider>
          <Router>
            <PublicPageLanguage />
            <SmartLinkJourneyProvider>
              <Suspense fallback={<PageLoading />}>
                {/* Commit the destination page before starting a native handoff so
                    returning from a store does not restore an unloaded route. */}
                <BrowserOnly><MobileAppHandoff /></BrowserOnly>
                <Routes>
                  <Route path="/" element={<RootHomepage />} />
                  <Route path="/privacy" element={<Privacy />} />
                  <Route path="/terms" element={<Terms />} />
                  <Route path="/tw/privacy" element={<TaiwanLegal documentType="privacy" />} />
                  <Route path="/tw/terms" element={<TaiwanLegal documentType="terms" />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/install" element={<SmartLinkInstallEntry />} />
                  <Route path="/global/zh-cn" element={<MarketingLanding locale="zh-cn" />} />
                  <Route path="/global/zh-tw" element={<MarketingLanding locale="zh-tw" />} />
                  {Object.entries(ABOUT_PATHS).map(([locale, path]) =>
                    <Route key={path} path={path} element={<MarketingLanding locale={locale} page="about" />} />)}
                  {['zh-tw', 'zh-cn'].map(locale => <Route key={locale} path={readingPathFor(libraryPath, locale)} element={<MarketingLanding locale={locale} page="library" />} />)}
                  {editions.map(edition => <Route key={edition.path} path={edition.path} element={<MarketingLanding locale={edition.locale} page="reader" />} />)}
                  <Route path="/global/zh-tw/sutras/:slug" element={<MarketingLanding locale="zh-tw" page="reader" />} />
                  <Route path="/global/zh-cn/sutras/:slug" element={<MarketingLanding locale="zh-cn" page="reader" />} />
                  <Route path="/global/en" element={<RetiredMarketingLocaleRedirect />} />
                  <Route path="/global/ja" element={<RetiredMarketingLocaleRedirect />} />
                  <Route path="/global/ko" element={<RetiredMarketingLocaleRedirect />} />
                </Routes>
                <BrowserOnly><MeasurementConsentBanner /></BrowserOnly>
              </Suspense>
            </SmartLinkJourneyProvider>
          </Router>
        </LanguageProvider>
      </ReadingContext.Provider>
    </StrictMode>
  )
  if (prerendered) hydrateRoot(mount, app)
  else createRoot(mount).render(app)
}

// Opening a second test link on the same path can be a fragment-only navigation.
window.addEventListener('hashchange', () => {
  if (window.location.hash.startsWith('#luta-test=')) window.location.reload()
})
if (startMeasurementPage(window)) void attachClient()
