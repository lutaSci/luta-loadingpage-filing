import { MARKETING_LOCALE_REGISTRY } from './marketingLocales.js'

export const MARKETING_ORIGIN = 'https://lutaai.com'
export const MARKETING_SOCIAL_IMAGE = Object.freeze({
    url: `${MARKETING_ORIGIN}/luta-social-card-v1.jpg`,
    type: 'image/jpeg',
    width: 1200,
    height: 630,
})
export const MARKETING_SOCIAL_IMAGE_URL = MARKETING_SOCIAL_IMAGE.url

// Legal and contact pages are first-class public documents with unique titles.
// They must self-canonicalize instead of inheriting the homepage shell.
export const STANDALONE_DOCUMENT_SEO = Object.freeze({
    '/contact': { title: '联系我们 - 汝塔APP', description: '联系汝塔团队获取支持与合作信息。', lang: 'zh-CN' },
    '/privacy': { title: '隐私政策 - 汝塔APP', description: '汝塔 LUTA 隐私政策。', lang: 'zh-CN' },
    '/terms': { title: '用户协议 - 汝塔APP', description: '汝塔 LUTA 用户服务协议。', lang: 'zh-CN' },
    '/tw/privacy': { title: '臺灣版隱私政策 - 汝塔APP', description: '汝塔 LUTA 臺灣版隱私政策。', lang: 'zh-TW' },
    '/tw/terms': { title: '臺灣版使用者服務協議 - 汝塔APP', description: '汝塔 LUTA 臺灣版使用者服務協議。', lang: 'zh-TW' },
})
export const STANDALONE_DOCUMENT_PATHS = Object.freeze(Object.keys(STANDALONE_DOCUMENT_SEO))

const ROOT_METADATA = Object.freeze({
    'zh-cn': {
        title: '汝塔 LUTA｜佛教经典在线阅读与繁简目录',
        description: '浏览《心经》《金刚经》等经典的简介，选择繁体或简体，在线阅读原文。也可以进入汝塔的繁体中文或简体中文首页，了解 App 的阅读和听经功能。',
    },
    'zh-tw': {
        title: '汝塔 LUTA｜佛教經典線上閱讀與繁簡目錄',
        description: '瀏覽《心經》《金剛經》等經典的簡介，選擇繁體或簡體，線上閱讀原文。也可以前往汝塔的繁體中文或簡體中文首頁，了解 App 的閱讀與聽經功能。',
    },
})

const OPEN_GRAPH_LOCALES = Object.freeze({
    'zh-cn': 'zh_CN',
    'zh-tw': 'zh_TW',
})

function normalizePathname(pathname) {
    if (!pathname || pathname === '/') return '/'
    return pathname.replace(/\/+$/, '') || '/'
}

export function isStandaloneDocumentPath(pathname) {
    return STANDALONE_DOCUMENT_PATHS.includes(normalizePathname(pathname))
}

export function updateMarketingAlternates(documentRef, links) {
    for (const oldLink of documentRef.querySelectorAll?.('link[rel="alternate"][hreflang]') || []) oldLink.remove()
    for (const { hreflang, href } of links) {
        const link = documentRef.createElement('link')
        link.setAttribute('rel', 'alternate')
        link.setAttribute('hreflang', hreflang)
        link.setAttribute('href', href)
        documentRef.head.appendChild(link)
    }
}

export function applyStandaloneDocumentMetadata({
    path,
    title,
    description,
    documentRef = globalThis.document,
} = {}) {
    if (!documentRef) return

    const canonicalPath = normalizePathname(path)
    if (!STANDALONE_DOCUMENT_PATHS.includes(canonicalPath)) {
        throw new Error(`Unsupported standalone document path: ${path}`)
    }

    const canonicalUrl = `${MARKETING_ORIGIN}${canonicalPath}`
    updateMarketingAlternates(documentRef, [])
    for (const tag of documentRef.querySelectorAll?.('meta[property="og:locale:alternate"]') || []) tag.remove()
    documentRef.title = title
    setMeta(documentRef, 'link[rel="canonical"]', 'href', canonicalUrl)
    setMeta(documentRef, 'meta[property="og:url"]', 'content', canonicalUrl)
    setMeta(documentRef, 'meta[property="og:title"]', 'content', title)
    setMeta(documentRef, 'meta[name="twitter:title"]', 'content', title)

    if (typeof description === 'string' && description.trim()) {
        setMeta(documentRef, 'meta[name="description"]', 'content', description)
        setMeta(documentRef, 'meta[property="og:description"]', 'content', description)
        setMeta(documentRef, 'meta[name="twitter:description"]', 'content', description)
    }
}

export function getMarketingSeoModel(content, pathname = content.path) {
    const normalizedPath = normalizePathname(pathname)
    const canonicalPath = normalizedPath === '/' ? '/' : content.path
    const metadata = normalizedPath === '/' ? ROOT_METADATA[content.localeKey] : content.metadata
    const ogLocale = OPEN_GRAPH_LOCALES[content.localeKey]

    if (!ogLocale) throw new Error(`Unsupported Open Graph locale: ${content.localeKey}`)

    return Object.freeze({
        canonicalUrl: `${MARKETING_ORIGIN}${canonicalPath}`,
        description: metadata.description,
        imageAlt: metadata.title,
        imageUrl: MARKETING_SOCIAL_IMAGE_URL,
        imageType: MARKETING_SOCIAL_IMAGE.type,
        imageWidth: MARKETING_SOCIAL_IMAGE.width,
        imageHeight: MARKETING_SOCIAL_IMAGE.height,
        keywords: content.metadata.keywords,
        ogLocale,
        ogLocaleAlternates: Object.entries(OPEN_GRAPH_LOCALES)
            .filter(([localeKey]) => localeKey !== content.localeKey)
            .map(([, locale]) => locale),
        title: metadata.title,
    })
}

function setMeta(documentRef, selector, attribute, value) {
    documentRef.querySelector(selector)?.setAttribute(attribute, value)
}

export function applyMarketingMetadata(
    content,
    {
        documentRef = globalThis.document,
        pathname = globalThis.location?.pathname || content.path,
    } = {},
) {
    if (!documentRef) return

    const seo = getMarketingSeoModel(content, pathname)
    updateMarketingAlternates(documentRef, MARKETING_HREFLANG_LINKS)
    documentRef.documentElement.lang = content.locale
    documentRef.title = seo.title

    setMeta(documentRef, 'link[rel="canonical"]', 'href', seo.canonicalUrl)
    setMeta(documentRef, 'meta[name="description"]', 'content', seo.description)
    setMeta(documentRef, 'meta[name="keywords"]', 'content', seo.keywords)
    setMeta(documentRef, 'meta[property="og:title"]', 'content', seo.title)
    setMeta(documentRef, 'meta[property="og:description"]', 'content', seo.description)
    setMeta(documentRef, 'meta[property="og:image"]', 'content', seo.imageUrl)
    setMeta(documentRef, 'meta[property="og:image:secure_url"]', 'content', seo.imageUrl)
    setMeta(documentRef, 'meta[property="og:image:type"]', 'content', seo.imageType)
    setMeta(documentRef, 'meta[property="og:image:width"]', 'content', String(seo.imageWidth))
    setMeta(documentRef, 'meta[property="og:image:height"]', 'content', String(seo.imageHeight))
    setMeta(documentRef, 'meta[property="og:image:alt"]', 'content', seo.imageAlt)
    setMeta(documentRef, 'meta[property="og:url"]', 'content', seo.canonicalUrl)
    setMeta(documentRef, 'meta[property="og:locale"]', 'content', seo.ogLocale)
    setMeta(documentRef, 'meta[name="twitter:title"]', 'content', seo.title)
    setMeta(documentRef, 'meta[name="twitter:description"]', 'content', seo.description)
    setMeta(documentRef, 'meta[name="twitter:image"]', 'content', seo.imageUrl)
    setMeta(documentRef, 'meta[name="twitter:image:alt"]', 'content', seo.imageAlt)

    for (const tag of documentRef.querySelectorAll('meta[property="og:locale:alternate"]')) {
        tag.remove()
    }
    for (const locale of seo.ogLocaleAlternates) {
        const tag = documentRef.createElement('meta')
        tag.setAttribute('property', 'og:locale:alternate')
        tag.setAttribute('content', locale)
        documentRef.head.appendChild(tag)
    }
}

export const MARKETING_HREFLANG_LINKS = Object.freeze([
    ...MARKETING_LOCALE_REGISTRY.map(locale => Object.freeze({
        hreflang: locale.htmlLang,
        href: `${MARKETING_ORIGIN}${locale.path}`,
    })),
    Object.freeze({ hreflang: 'x-default', href: `${MARKETING_ORIGIN}/` }),
])
