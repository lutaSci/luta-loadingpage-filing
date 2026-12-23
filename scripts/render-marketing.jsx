import { Suspense } from 'react'
import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { LanguageProvider } from '../src/contexts/LanguageContext.jsx'
import Contact from '../src/pages/Contact.jsx'
import Privacy from '../src/pages/Privacy.jsx'
import Terms from '../src/pages/Terms.jsx'
import TaiwanLegal from '../src/pages/TaiwanLegal.jsx'
import taiwanRelease from '../src/content/taiwan/release.json'
import { WebsiteView } from '../src/site/Website.jsx'
export {
    applyRuntimeCatalog,
    bookSchema,
    editions,
    getCatalogEntries,
    loadCatalog,
    loadEdition,
    readingAlternates,
    readingPages,
    setRuntimeBookLoader,
} from '../src/site/edition.js'
export { fetchEditionCards } from '../src/site/reflectionArchive.js'

export function renderMarketing(content, pathname, page = 'home', initialCards = null) {
    return renderToString(
        <StaticRouter location={pathname}>
            <LanguageProvider initialLanguage={content.languageKey}>
                <Suspense>
                    <WebsiteView locale={content.localeKey} page={page} initialCards={initialCards} />
                </Suspense>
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
