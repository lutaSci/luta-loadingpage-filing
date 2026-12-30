import { getMarketingLocaleByLanguage, getMarketingLocaleByPath } from './marketingLocales.js'

const PUBLIC_PATHS = new Set(['/', '/install', '/privacy', '/terms', '/contact'])

export function languageFromLocale(locale) {
    if (locale === 'zhTW') return 'zhTW'
    if (locale === 'zh') return 'zh'
    const parts = String(locale || '').trim().toLowerCase().replaceAll('_', '-').split('-')
    if (parts[0] !== 'zh') return undefined
    if (parts.includes('hant')) return 'zhTW'
    if (parts.includes('hans')) return 'zh'
    if (parts.some(part => ['tw', 'hk', 'mo'].includes(part))) return 'zhTW'
    if (parts.length === 1 || parts.includes('cn') || parts.includes('sg')) return 'zh'
    return undefined
}

export function canonicalPageLocale(value) {
    return getMarketingLocaleByLanguage(languageFromLocale(value))?.htmlLang
}

export function explicitPageLanguage(pathname, search = '') {
    // Legal edition comes from the explicit route, never the language query/IP.
    if (pathname === '/tw/privacy' || pathname === '/tw/terms') return 'zhTW'
    const routeLanguage = getMarketingLocaleByPath(pathname)?.languageKey
    if (routeLanguage) return routeLanguage
    const reader = pathname.match(/^\/global\/(zh-cn|zh-tw)\/(?:sutras|about-luta)(?:\/|$)/)
    if (reader) return languageFromLocale(reader[1])
    if (!PUBLIC_PATHS.has(pathname)) return undefined
    return languageFromLocale(new URLSearchParams(search).get('locale'))
}

// Internal public page links only: preserve existing query and hash. Store and
// attribution URLs keep their existing contracts and never pass through here.
export function localizedPageHref(href, language) {
    const locale = getMarketingLocaleByLanguage(language)
    if (!locale || !href.startsWith('/') || href.startsWith('//')) return href
    const url = new URL(href, 'https://luta.invalid')
    if (!PUBLIC_PATHS.has(url.pathname)) return href
    url.searchParams.set('locale', locale.htmlLang)
    return `${url.pathname}${url.search}${url.hash}`
}
