import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { renderMarketing, renderDocument, bookSchema, editions, getCatalogEntries, loadEdition, readingPages, readingAlternates, fetchEditionCards } from '../dist-ssr/render-marketing.js'
import { fileURLToPath } from 'node:url'

import { MARKETING_CONTENT, MARKETING_LOCALES } from '../src/content/marketingLanding.js'
import {
    getMarketingSeoModel, MARKETING_ORIGIN, STANDALONE_DOCUMENT_SEO,
    MARKETING_HREFLANG_LINKS,
} from '../src/lib/marketingSeo.js'

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const distDirectory = path.join(projectRoot, 'dist')
const builtIndexPath = path.join(distDirectory, 'index.html')
const SEO_BLOCK_PATTERN = /<!-- luta-seo-start -->[\s\S]*?<!-- luta-seo-end -->/

function escapeHtml(value) {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
}

function renderSeoBlock(content, pathname, documentSeo) {
    const seo = { ...getMarketingSeoModel(content, pathname) }
    if (documentSeo) {
        Object.assign(seo, documentSeo, { canonicalUrl: MARKETING_ORIGIN + pathname, ogLocaleAlternates: [] })
    }
    const isReading = Boolean(readingPages[pathname])
    if (isReading) seo.ogLocaleAlternates = [content.localeKey === 'zh-cn' ? 'zh_TW' : 'zh_CN']
    const alternateLinks = (isReading ? readingAlternates(pathname) : documentSeo ? [] : MARKETING_HREFLANG_LINKS)
        .map(({ hreflang, href }) => (
            `    <link rel="alternate" hreflang="${escapeHtml(hreflang)}" href="${escapeHtml(href)}" />`
        ))
        .join('\n')
    const ogLocaleAlternates = seo.ogLocaleAlternates
        .map(locale => `    <meta property="og:locale:alternate" content="${escapeHtml(locale)}" />`)
        .join('\n')

    return `<!-- luta-seo-start -->
    <link rel="ard" href="/.well-known/ard.json" />
    <link rel="canonical" href="${escapeHtml(seo.canonicalUrl)}" />
${alternateLinks}
    ${documentSeo ? '' : '<meta name="luta-homepage-experience" content="marketing-v1" />'}
    <meta name="description" content="${escapeHtml(seo.description)}" />
    ${documentSeo ? '' : `<meta name="keywords" content="${escapeHtml(seo.keywords)}" />`}
    <meta name="author" content="LUTA 汝塔" />

    <meta property="og:title" content="${escapeHtml(seo.title)}" />
    <meta property="og:description" content="${escapeHtml(seo.description)}" />
    <meta property="og:image" content="${escapeHtml(seo.imageUrl)}" />
    <meta property="og:image:secure_url" content="${escapeHtml(seo.imageUrl)}" />
    <meta property="og:image:type" content="${escapeHtml(seo.imageType)}" />
    <meta property="og:image:width" content="${escapeHtml(seo.imageWidth)}" />
    <meta property="og:image:height" content="${escapeHtml(seo.imageHeight)}" />
    <meta property="og:image:alt" content="${escapeHtml(seo.imageAlt)}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${escapeHtml(seo.canonicalUrl)}" />
    <meta property="og:site_name" content="LUTA 汝塔" />
    <meta property="og:locale" content="${escapeHtml(seo.ogLocale)}" />
${ogLocaleAlternates}

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(seo.title)}" />
    <meta name="twitter:description" content="${escapeHtml(seo.description)}" />
    <meta name="twitter:image" content="${escapeHtml(seo.imageUrl)}" />
    <meta name="twitter:image:alt" content="${escapeHtml(seo.imageAlt)}" />
    <meta name="twitter:creator" content="@lutaai" />
    <meta name="twitter:site" content="@lutaai" />

    <title>${escapeHtml(seo.title)}</title>
    <!-- luta-seo-end -->`
}

const builtIndex = await readFile(builtIndexPath, 'utf8')
if (!SEO_BLOCK_PATTERN.test(builtIndex)) {
    throw new Error('The built index is missing the bounded LUTA SEO block')
}

const outputDirectory = path.join(distDirectory, 'global')
await mkdir(outputDirectory, { recursive: true })

// Publish only the same public book descriptions readers see on each edition page.
const catalog = {
    entries: editions.filter(edition => edition.locale === 'zh-tw').map(edition => ({
        identifier: `urn:air:lutaai.com:sutras:${edition.contentKind === 'guide' ? edition.pageId : edition.sourceLocator || edition.teiId}`,
        displayName: edition.title,
        description: edition.seo.description,
        type: 'application/ld+json',
        data: bookSchema(edition),
        representativeQueries: edition.contentKind === 'guide' ? edition.topics.map(([, question]) => question) : [
            `哪裡可以讀《${edition.alternateName}》全文？`,
            `如何核對${edition.translatorName}譯《${edition.title}》的 CBETA 行號？`,
            ...(edition.topics || []).slice(0, 3).map(([, question]) => question),
        ],
    })),
}
const discoveryDirectory = path.join(distDirectory, '.well-known')
await mkdir(discoveryDirectory, { recursive: true })
await writeFile(path.join(discoveryDirectory, 'ard.json'), JSON.stringify(catalog))

// Emit decoupled runtime catalog and book JSON files so browser hydration and
// client-side navigation do not depend on Vite bundling every book payload.
const readingDataDir = path.join(distDirectory, 'reading-data')
const readingBooksDir = path.join(readingDataDir, 'books')
await mkdir(readingBooksDir, { recursive: true })
const catalogEntries = getCatalogEntries()
await writeFile(path.join(readingDataDir, 'catalog.json'), JSON.stringify(catalogEntries))
for (const entry of catalogEntries) {
    if (!entry.pageId) continue
    await copyFile(
        path.join(projectRoot, 'src/site/books', `${entry.pageId}.json`),
        path.join(readingBooksDir, `${entry.pageId}.json`),
    )
}

// Client routes such as /install must never inherit the homepage's body.
await writeFile(path.join(distDirectory, 'app-shell.html'), builtIndex)
const manifest = JSON.parse(await readFile(path.join(distDirectory, '.vite/manifest.json'), 'utf8'))
const siteChunk = Object.values(manifest).find(chunk => chunk.name === 'Website')
if (!siteChunk?.css?.length) throw new Error('Missing website stylesheet in Vite manifest')
const styleLinks = siteChunk.css.map(file => `<link rel="stylesheet" href="/${escapeHtml(file)}" />`).join('\n')
const rootMarker = '<div id="root"></div>'
if (!builtIndex.includes(rootMarker)) throw new Error('Missing React mount point in the client shell')

for (const [localeKey, pathname] of MARKETING_LOCALES.flatMap(locale => [
    [locale, '/'], [locale, MARKETING_CONTENT[locale].path],
])) {
    const content = MARKETING_CONTENT[localeKey]
    const html = builtIndex
        .replace(/<html lang="[^"]+">/, `<html lang="${escapeHtml(content.locale)}">`)
        .replace(SEO_BLOCK_PATTERN, () => renderSeoBlock(content, pathname))
        .replace('</head>', `${styleLinks}\n</head>`)
        .replace(rootMarker, () => `<div id="root">${renderMarketing(content, pathname)}</div>`)
    const destination = pathname === '/' ? path.join(distDirectory, `root-${localeKey}.html`) : path.join(outputDirectory, `${localeKey}.html`)
    await writeFile(destination, html)
    if (pathname === '/' && localeKey === 'zh-tw') await writeFile(builtIndexPath, html)
}

for (const [pathname, documentSeo] of Object.entries(STANDALONE_DOCUMENT_SEO)) {
    const content = MARKETING_CONTENT[documentSeo.lang.toLowerCase()]
    const html = builtIndex.replace(/<html lang="[^"]+">/, `<html lang="${documentSeo.lang}">`)
        .replace(SEO_BLOCK_PATTERN, () => renderSeoBlock(content, pathname, documentSeo))
        .replace(rootMarker, () => `<div id="root">${renderDocument(pathname)}</div>`)
    const destination = path.join(distDirectory, 'documents', `${pathname}.html`)
    await mkdir(path.dirname(destination), { recursive: true })
    await writeFile(destination, html)
}

for (const [pathname, seo] of Object.entries(readingPages)) {
    const content = MARKETING_CONTENT[pathname.split('/')[2]]
    const page = pathname.endsWith('/sutras') ? 'library' : 'reader'
    const edition = await loadEdition(pathname)
    let cards = null
    if (edition?.catalogUUID) {
        try {
            const data = await fetchEditionCards(edition, { locale: content.locale, signal: AbortSignal.timeout(9000) })
            cards = { ...data, locale: content.locale }
        } catch {
            console.warn('Daily wisdom unavailable at build time for', pathname, '— the reader will retry on visit.')
        }
    }
    const cardScript = cards?.items.length
        ? '<script type="application/json" id="book-card-summaries">' + JSON.stringify(cards).replaceAll('<', '\\u003c') + '</script>'
        : ''
    const schema = edition
        ? '<script type="application/ld+json" id="reading-schema">' + JSON.stringify(bookSchema(edition)).replaceAll('<', '\\u003c') + '</script>'
        : ''
    const html = builtIndex.replace(/<html lang="[^"]+">/, `<html lang="${content.locale}">`)
        .replace(SEO_BLOCK_PATTERN, () => renderSeoBlock(content, pathname, seo))
        .replace('</head>', () => styleLinks + schema + '\n</head>')
        .replace(rootMarker, () => '<div id="root">' + renderMarketing(content, pathname, page, cards) + '</div>' + cardScript)
    const destination = path.join(distDirectory, 'documents', pathname + '.html')
    await mkdir(path.dirname(destination), { recursive: true })
    await writeFile(destination, html)
}

// Static hosts and Nginx return the same recovery links and HTTP status.
await writeFile(path.join(distDirectory, '404.html'), `<!doctype html>
<html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>找不到這一頁｜汝塔</title>${styleLinks}</head>
<body style="margin:0" class="luta-site missing-page"><main><span class="site-chip">404</span><h1>找不到這一頁</h1>
<p>可以回到汝塔首頁，也可以到閱讀專區找經書。</p>
<nav><a class="site-action" href="/global/zh-tw/sutras">前往閱讀專區</a><a class="site-arrow-link" href="/global/zh-tw">回首頁</a></nav></main></body></html>`)
