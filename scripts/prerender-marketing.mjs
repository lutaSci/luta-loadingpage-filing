import { ABOUT_PATHS, aboutCopy, aboutSchemaFor } from '../src/site/aboutLuta.js'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { renderMarketing, renderDocument, bookSchema, editions, getCatalogEntries, loadEdition, readingPages, readingAlternates, fetchEditionCards } from '../dist-ssr/render-marketing.js'
import { fileURLToPath } from 'node:url'

import { MARKETING_CONTENT, MARKETING_LOCALES } from '../src/content/marketingLanding.js'
import { STANDALONE_DOCUMENT_SEO } from '../src/lib/marketingSeo.js'
import { discoveryDirectory, escapeHtml, renderSeoBlock, SEO_BLOCK_PATTERN } from './marketing-seo.mjs'

const projectRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const distDirectory = path.join(projectRoot, 'dist')
const builtIndexPath = path.join(distDirectory, 'index.html')
const builtIndex = await readFile(builtIndexPath, 'utf8')
if (!SEO_BLOCK_PATTERN.test(builtIndex)) {
    throw new Error('The built index is missing the bounded LUTA SEO block')
}

const outputDirectory = path.join(distDirectory, 'global')
await mkdir(outputDirectory, { recursive: true })

// Publish only the same public book descriptions readers see on each edition page.
const catalog = discoveryDirectory(editions, bookSchema)
const discoveryPath = path.join(distDirectory, '.well-known')
await mkdir(discoveryPath, { recursive: true })
await writeFile(path.join(discoveryPath, 'ard.json'), JSON.stringify(catalog))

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

for (const [locale, pathname] of Object.entries(ABOUT_PATHS)) {
    const content = MARKETING_CONTENT[locale]
    const schema = JSON.stringify(aboutSchemaFor(locale)).replaceAll('<', '\\u003c')
    const html = builtIndex.replace(/<html lang="[^"]+">/, `<html lang="${content.locale}">`)
        .replace(SEO_BLOCK_PATTERN, () => renderSeoBlock(content, pathname, aboutCopy[locale]))
        .replace('</head>', () => `${styleLinks}<script type="application/ld+json" id="about-schema">${schema}</script></head>`)
        .replace(rootMarker, () => '<div id="root">' + renderMarketing(content, pathname, 'about') + '</div>')
    const destination = path.join(distDirectory, 'documents', pathname + '.html')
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
        .replace(SEO_BLOCK_PATTERN, () => renderSeoBlock(content, pathname, seo, readingPages, readingAlternates))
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
