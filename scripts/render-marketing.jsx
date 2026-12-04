import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { LanguageProvider } from '../src/contexts/LanguageContext.jsx'
import Contact from '../src/pages/Contact.jsx'
import Privacy from '../src/pages/Privacy.jsx'
import Terms from '../src/pages/Terms.jsx'
import TaiwanLegal from '../src/pages/TaiwanLegal.jsx'
import taiwanRelease from '../src/content/taiwan/release.json'
import { MarketingLandingView } from '../src/pages/MarketingLanding.jsx'
import { localizedPageHref } from '../src/lib/pageLocale.js'

export function renderMarketing(content, pathname) {
    const installHref = localizedPageHref('/install', content.languageKey)
    const installLink = (
        <a className="luta-marketing-header-cta" href={installHref}>
            {content.navigation.getApp}
        </a>
    )
    return renderToStaticMarkup(
        <StaticRouter location={pathname}>
            <LanguageProvider initialLanguage={content.languageKey}>
                <MarketingLandingView
                    content={content}
                    headerInstallHref={installHref}
                    heroSmartLinkActions={installLink}
                    finalSmartLinkActions={installLink}
                    showRecovery={false}
                />
            </LanguageProvider>
        </StaticRouter>,
    )
}

export function renderDocument(pathname) {
    const taiwanEdition = pathname.startsWith('/tw/')
    // An already-built announcement cannot switch legal status at a future
    // effective instant. The client evaluates that timed notice on each visit.
    const pendingEffectiveDate = taiwanRelease.effectiveDate
        && new Date(`${taiwanRelease.effectiveDate}T00:00:00+08:00`) > new Date()

    const pages = {
        '/contact': <Contact />,
        '/privacy': <Privacy />,
        '/terms': <Terms />,
        '/tw/privacy': <TaiwanLegal documentType="privacy" includeBody={!pendingEffectiveDate} />,
        '/tw/terms': <TaiwanLegal documentType="terms" includeBody={!pendingEffectiveDate} />,
    }
    return renderToStaticMarkup(
        <StaticRouter location={pathname}>
            <LanguageProvider initialLanguage={taiwanEdition ? 'zhTW' : 'zh'}>
                <main>{pages[pathname]}</main>
            </LanguageProvider>
        </StaticRouter>,
    )
}
