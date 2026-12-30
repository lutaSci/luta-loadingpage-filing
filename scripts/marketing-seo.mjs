import {
  getMarketingSeoModel,
  MARKETING_HREFLANG_LINKS,
  MARKETING_ORIGIN,
} from '../src/lib/marketingSeo.js'

export const SEO_BLOCK_PATTERN = /<!-- luta-seo-start -->[\s\S]*?<!-- luta-seo-end -->/

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

export function renderSeoBlock(content, pathname, documentSeo, readingPages = {}, readingAlternates) {
  const seo = { ...getMarketingSeoModel(content, pathname) }
  if (documentSeo) {
    Object.assign(seo, documentSeo, { canonicalUrl: MARKETING_ORIGIN + pathname, ogLocaleAlternates: documentSeo.ogLocaleAlternates ?? [] })
  }
  const isReading = Boolean(readingPages[pathname])
  if (isReading) seo.ogLocaleAlternates = [content.localeKey === 'zh-cn' ? 'zh_TW' : 'zh_CN']
  const alternateLinks = (isReading ? readingAlternates(pathname) : documentSeo ? documentSeo.alternates ?? [] : MARKETING_HREFLANG_LINKS)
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

export function buildSitemapXml(baseSitemapXml, readingPaths) {
  const withoutReading = baseSitemapXml
    .split(/\r?\n/)
    .filter(line => !line.includes('/sutras'))
    .join('\n')
  const entries = readingPaths
    .map(route => `  <url><loc>${MARKETING_ORIGIN}${route}</loc></url>`)
    .join('\n')
  return withoutReading.replace('</urlset>', `${entries}\n</urlset>`)
}

export function discoveryDirectory(editions, bookSchema) {
  return {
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
}
