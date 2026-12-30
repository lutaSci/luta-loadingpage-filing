import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { test } from 'node:test'

import { MARKETING_CONTENT, MARKETING_LOCALES } from '../src/content/marketingLanding.js'
import {
    getMarketingSeoModel,
    MARKETING_HREFLANG_LINKS,
    MARKETING_SOCIAL_IMAGE,
    MARKETING_SOCIAL_IMAGE_URL,
} from '../src/lib/marketingSeo.js'

function getJpegDimensions(buffer) {
    assert.equal(buffer[0], 0xff, 'JPEG must start with an FF marker')
    assert.equal(buffer[1], 0xd8, 'JPEG must start with the SOI marker')

    const startOfFrameMarkers = new Set([
        0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
        0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
    ])
    let offset = 2

    while (offset + 8 < buffer.length) {
        while (buffer[offset] === 0xff) offset += 1
        const marker = buffer[offset]
        offset += 1

        if (marker === 0xd9 || marker === 0xda) break
        if (marker >= 0xd0 && marker <= 0xd7) continue

        const segmentLength = buffer.readUInt16BE(offset)
        if (startOfFrameMarkers.has(marker)) {
            return {
                height: buffer.readUInt16BE(offset + 3),
                width: buffer.readUInt16BE(offset + 5),
            }
        }
        offset += segmentLength
    }

    throw new Error('JPEG dimensions were not found')
}

function getPngDimensions(buffer) {
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    assert.equal(buffer.subarray(0, 8).equals(pngSignature), true, 'PNG signature must be valid')
    return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20),
    }
}

function sha256(buffer) {
    return createHash('sha256').update(buffer).digest('hex')
}

test('every explicit locale has self-referencing canonical and localized Open Graph data', () => {
    for (const localeKey of MARKETING_LOCALES) {
        const content = MARKETING_CONTENT[localeKey]
        const seo = getMarketingSeoModel(content)

        assert.equal(seo.canonicalUrl, `https://lutaai.com${content.path}`)
        assert.equal(seo.title, content.metadata.title)
        assert.equal(seo.description, content.metadata.description)
        assert.equal(seo.imageUrl, MARKETING_SOCIAL_IMAGE_URL)
        assert.equal(seo.imageType, MARKETING_SOCIAL_IMAGE.type)
        assert.equal(seo.imageWidth, MARKETING_SOCIAL_IMAGE.width)
        assert.equal(seo.imageHeight, MARKETING_SOCIAL_IMAGE.height)
        assert.equal(seo.ogLocaleAlternates.length, MARKETING_LOCALES.length - 1)
    }
})

test('the x-default entry has its own title and summary in both languages', () => {
    for (const locale of MARKETING_LOCALES) {
        const content = MARKETING_CONTENT[locale]
        const seo = getMarketingSeoModel(content, '/')
        assert.equal(seo.canonicalUrl, 'https://lutaai.com/')
        assert.notEqual(seo.title, content.metadata.title)
        assert.notEqual(seo.description, content.metadata.description)
        assert.match(seo.title, locale === 'zh-tw' ? /經典/ : /经典/)
        assert.match(seo.description, /繁體|繁体/)
    }
    assert.equal(MARKETING_HREFLANG_LINKS.at(-1).hreflang, 'x-default')
    assert.equal(MARKETING_HREFLANG_LINKS.at(-1).href, 'https://lutaai.com/')
})

test('the document shell contains absolute social assets and only active-language alternates', async () => {
    const source = await readFile(new URL('../index.html', import.meta.url), 'utf8')

    assert.match(source, /property="og:image" content="https:\/\/lutaai\.com\/luta-social-card-v1\.jpg"/)
    assert.match(source, /property="og:image:secure_url" content="https:\/\/lutaai\.com\/luta-social-card-v1\.jpg"/)
    assert.match(source, /property="og:image:type" content="image\/jpeg"/)
    assert.match(source, /property="og:image:width" content="1200"/)
    assert.match(source, /property="og:image:height" content="630"/)
    assert.match(source, /name="twitter:image" content="https:\/\/lutaai\.com\/luta-social-card-v1\.jpg"/)
    for (const { hreflang, href } of MARKETING_HREFLANG_LINKS) {
        assert.ok(source.includes(`hreflang="${hreflang}" href="${href}"`))
    }
    for (const retiredLocale of ['en', 'ja', 'ko']) {
        assert.equal(source.includes(`/global/${retiredLocale}`), false)
    }
    for (const retiredOgLocale of ['en_US', 'ja_JP', 'ko_KR']) {
        assert.equal(source.includes(`content="${retiredOgLocale}"`), false)
    }
})

test('social card assets keep the crawler-safe dimensions and transfer budget', async () => {
    const socialCardUrl = new URL('../public/luta-social-card-v1.jpg', import.meta.url)
    const legacyFallbackUrl = new URL('../public/twitter_meta_img.png', import.meta.url)
    const [socialCard, socialCardStats, legacyFallback, legacyFallbackStats] = await Promise.all([
        readFile(socialCardUrl),
        stat(socialCardUrl),
        readFile(legacyFallbackUrl),
        stat(legacyFallbackUrl),
    ])

    assert.deepEqual(getJpegDimensions(socialCard), { width: 1200, height: 630 })
    assert.ok(
        socialCardStats.size <= 200 * 1024,
        `social card exceeds 200 KiB: ${socialCardStats.size} bytes`,
    )
    assert.equal(
        sha256(socialCard),
        'f8689db383532207cff04c3da9fae85cd96afbd75cd55e0b13c83a053707f144',
    )
    assert.deepEqual(getPngDimensions(legacyFallback), { width: 1200, height: 630 })
    assert.ok(
        legacyFallbackStats.size <= 400 * 1024,
        `legacy social card fallback exceeds 400 KiB: ${legacyFallbackStats.size} bytes`,
    )
    assert.equal(
        sha256(legacyFallback),
        '5ec2dfadf0b484140c37dcf1f784829c3b79605d76d90facf24b011d17e6d0fb',
    )
})

test('production server prerenders active routes and temporarily redirects retired routes', async () => {
    const source = await readFile(new URL('../nginx.conf', import.meta.url), 'utf8')

    assert.match(source, /location ~ \^\/global\/\(zh-cn\|zh-tw\)\/\?\$/)
    assert.match(
        source,
        /location ~ \^\/global\/\(zh-cn\|zh-tw\)\/\?\$ \{[\s\S]{0,400}add_header Cache-Control \$luta_html_cache_control always;/,
    )
    assert.match(
        source,
        /location ~ \^\/global\/\(zh-cn\|zh-tw\)\/\?\$ \{[\s\S]{0,400}set \$luta_content_path \/global\/\$1\.html;[\s\S]{0,400}try_files \$luta_content_path @bundled_html;/,
    )
    assert.match(source, /location @bundled_html \{[\s\S]{0,250}try_files \$luta_content_path =404;/)
    assert.match(
        source,
        /location ~ \^\/global\/\(en\|ja\|ko\)\/\?\$ \{[\s\S]{0,350}absolute_redirect off;[\s\S]{0,350}Cache-Control "no-store, max-age=0"[\s\S]{0,350}return 302 \/\$is_args\$args;/,
    )
})

test('crawler discovery files expose the canonical marketing routes and protect install ingress', async () => {
    const [robots, sitemap] = await Promise.all([
        readFile(new URL('../public/robots.txt', import.meta.url), 'utf8'),
        readFile(new URL('../public/sitemap.xml', import.meta.url), 'utf8'),
    ])

    assert.match(robots, /^User-agent: \*$/m)
    assert.match(robots, /^Disallow: \/install$/m)
    assert.match(robots, /^Sitemap: https:\/\/lutaai\.com\/sitemap\.xml$/m)

    for (const href of new Set(MARKETING_HREFLANG_LINKS.map(link => link.href))) {
        assert.ok(sitemap.includes(`<loc>${href}</loc>`), `missing sitemap URL: ${href}`)
    }
    for (const documentPath of ['/terms', '/privacy', '/contact']) {
        assert.ok(
            sitemap.includes(`<loc>https://lutaai.com${documentPath}</loc>`),
            `missing sitemap URL: ${documentPath}`,
        )
    }
    for (const retiredLocale of ['en', 'ja', 'ko']) {
        assert.equal(sitemap.includes(`/global/${retiredLocale}`), false)
    }
})

test('reading pages keep their metadata when the language provider mounts or changes language', async () => {
    const provider = await readFile(new URL('../src/contexts/LanguageContext.jsx', import.meta.url), 'utf8')
    const effect = provider.slice(provider.indexOf('useEffect(() =>'))
    const beforeDocumentUpdates = effect.slice(0, effect.indexOf('document.'))
    assert.match(beforeDocumentUpdates, /if \(readingPages\[window\.location\.pathname.*\]\) return/)
})

test('standalone legal and contact pages self-canonicalize instead of inheriting the homepage shell', async () => {
    const { applyStandaloneDocumentMetadata, isStandaloneDocumentPath } = await import('../src/lib/marketingSeo.js')

    assert.equal(isStandaloneDocumentPath('/terms'), true)
    assert.equal(isStandaloneDocumentPath('/privacy/'), true)
    assert.equal(isStandaloneDocumentPath('/'), false)

    for (const path of ['../src/pages/Privacy.jsx', '../src/pages/Terms.jsx', '../src/pages/Contact.jsx']) {
        const source = await readFile(new URL(path, import.meta.url), 'utf8')
        assert.match(source, /applyStandaloneDocumentMetadata/)
        assert.match(source, /path:\s*'\/(?:terms|privacy|contact)'/)
    }

    const languageContext = await readFile(new URL('../src/contexts/LanguageContext.jsx', import.meta.url), 'utf8')
    assert.match(languageContext, /isStandaloneDocumentPath/)
    assert.match(languageContext, /!isStandaloneDocument/)

    const attrs = new Map()
    const documentRef = {
        title: 'homepage',
        querySelector(selector) {
            if (!attrs.has(selector)) {
                attrs.set(selector, {
                    getAttribute(name) {
                        return this[name]
                    },
                    setAttribute(name, value) {
                        this[name] = value
                    },
                })
            }
            return attrs.get(selector)
        },
    }

    applyStandaloneDocumentMetadata({
        path: '/terms',
        title: '用户协议 - 汝塔APP',
        description: '汝塔 LUTA 用户服务协议。',
        documentRef,
    })

    assert.equal(documentRef.title, '用户协议 - 汝塔APP')
    assert.equal(attrs.get('link[rel="canonical"]').href, 'https://lutaai.com/terms')
    assert.equal(attrs.get('meta[property="og:url"]').content, 'https://lutaai.com/terms')
    assert.equal(attrs.get('meta[name="description"]').content, '汝塔 LUTA 用户服务协议。')
})

test('terms markdown isolates bare URLs so remark-gfm cannot swallow following Chinese text', async () => {
    const { unified } = await import('unified')
    const remarkParse = (await import('remark-parse')).default
    const remarkGfm = (await import('remark-gfm')).default
    const { visit } = await import('unist-util-visit')
    const source = await readFile(new URL('../src/content/terms.md', import.meta.url), 'utf8')

    assert.match(source, /\[https:\/\/lutaai\.com\/\]\(https:\/\/lutaai\.com\/\)/)
    assert.match(source, /\[https:\/\/lutaai\.com\/privacy\]\(https:\/\/lutaai\.com\/privacy\)/)

    const tree = unified().use(remarkParse).use(remarkGfm).parse(source)
    const hrefs = []
    visit(tree, 'link', (node) => hrefs.push(node.url))

    assert.ok(hrefs.includes('https://lutaai.com/'))
    assert.ok(hrefs.includes('https://lutaai.com/privacy'))
    assert.equal(hrefs.some(href => href.includes('以下简称')), false)
    assert.equal(hrefs.some(href => href.includes('该隐私政策')), false)
})

test('about metadata links both editions and defaults to traditional Chinese', async () => {
    const { renderSeoBlock } = await import('../scripts/marketing-seo.mjs')
    const { ABOUT_PATHS, aboutCopy } = await import('../src/site/aboutLuta.js')
    for (const [locale, path] of Object.entries(ABOUT_PATHS)) {
        const html = renderSeoBlock(MARKETING_CONTENT[locale], path, aboutCopy[locale])
        for (const lang of ['zh-TW', 'zh-CN', 'x-default']) {
            const target = lang === 'zh-CN' ? 'zh-cn' : 'zh-tw'
            assert.ok(html.includes(`hreflang="${lang}" href="https://lutaai.com/global/${target}/about-luta"`))
        }
        assert.ok(html.includes(`property="og:locale:alternate" content="${locale === 'zh-cn' ? 'zh_TW' : 'zh_CN'}"`))
    }
})
