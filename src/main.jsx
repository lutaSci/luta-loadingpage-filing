import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import './index.css'
import { editions, libraryPath } from './site/edition.js'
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

  // Keep the readable document in the browser while the interactive route arrives.
  if (mount.querySelector('.luta-site')) {
    if (window.location.pathname === '/') RootHomepage = (await loadRootHomepage()).default
    else MarketingLanding = (await loadPublicSite()).default

    // Continue a reveal that already started on the prerendered markup.
    const firstLetter = mount.querySelector('.hero-titles h1 span')
    const elapsed = firstLetter?.getAnimations?.()[0]?.currentTime
    if (typeof elapsed === 'number') mount.style.setProperty('--intro-elapsed', elapsed + 'ms')
  }

  createRoot(mount).render(
    <StrictMode>
      <LanguageProvider>
        <Router>
          <PublicPageLanguage />
          <SmartLinkJourneyProvider>
            <Suspense fallback={<PageLoading />}>
              {/* Commit the destination page before starting a native handoff so
                  returning from a store does not restore an unloaded route. */}
              <MobileAppHandoff />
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
                <Route path={libraryPath} element={<MarketingLanding locale="zh-tw" page="library" />} />
                {editions.map(edition => <Route key={edition.path} path={edition.path} element={<MarketingLanding locale="zh-tw" page="reader" />} />)}
                <Route path="/global/en" element={<RetiredMarketingLocaleRedirect />} />
                <Route path="/global/ja" element={<RetiredMarketingLocaleRedirect />} />
                <Route path="/global/ko" element={<RetiredMarketingLocaleRedirect />} />
              </Routes>
              <MeasurementConsentBanner />
            </Suspense>
          </SmartLinkJourneyProvider>
        </Router>
      </LanguageProvider>
    </StrictMode>,
  )
}

void attachClient()
