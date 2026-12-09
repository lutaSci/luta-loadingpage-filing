import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import test from 'node:test'

import { MARKETING_CONTENT } from '../src/content/marketingLanding.js'
import { MARKETING_ORIGIN, STANDALONE_DOCUMENT_SEO } from '../src/lib/marketingSeo.js'
import { loadEdition, quoteId } from '../src/site/edition.js'

const dist = new URL('../dist/', import.meta.url)
const load = name => readFile(new URL(name, dist), 'utf8')

test('both scripts retain the reviewed passages, audio, notes and deep links for the first reading batch', async () => {
    const sitemap = await load('sitemap.xml')
    for (const [slug, count] of [['diamond-sutra', 138], ['lotus-universal-gate', 46]]) {
        for (const locale of ['zh-tw', 'zh-cn']) {
            const path = '/global/' + locale + '/sutras/' + slug
            const edition = await loadEdition(path)
            const html = await load('documents' + path + '.html')
            const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map(match => match[1]))
            assert.ok(sitemap.includes(MARKETING_ORIGIN + path))
            assert.ok(html.includes(edition.seo.title))
            assert.ok(html.includes(edition.notes.supplementary.title))
            assert.equal(edition.paragraphs.length, count)
            for (const [id] of edition.outline) assert.ok(ids.has(id), id)
            for (const question of edition.questions) assert.ok(ids.has(question.target), question.target)
            for (const paragraph of edition.paragraphs) {
                const material = edition.resources.paragraphs[paragraph.id]
                assert.ok(ids.has(paragraph.id) && material.plain.hant && material.plain.hans)
                assert.equal(material.simplified.length, paragraph.phrases.length)
                assert.ok(material.audio.start >= 0 && material.audio.end > material.audio.start)
                paragraph.phrases.forEach((_, i) => assert.ok(ids.has(quoteId(paragraph, i))))
            }
            for (const [url, sha] of [[edition.sourceDownload, edition.sourceSha256], [edition.resources.audio.src, edition.resources.audio.sha256]]) {
                const bytes = await readFile(new URL('.' + url, dist))
                assert.equal(createHash('sha256').update(bytes).digest('hex'), sha)
            }
        }
    }
})

test('the first HTTP document contains localized marketing content and resolvable assets', async () => {
    for (const [pathname, locale, file] of [
        ['/', 'zh-tw', 'index.html'],
        ['/', 'zh-cn', 'root-zh-cn.html'],
        ['/', 'zh-tw', 'root-zh-tw.html'],
        ['/global/zh-cn', 'zh-cn', 'global/zh-cn.html'],
        ['/global/zh-tw', 'zh-tw', 'global/zh-tw.html'],
    ]) {
        const html = await load(file)
        const content = MARKETING_CONTENT[locale]
        assert.ok(html.includes(`<html lang="${content.locale}">`))
        assert.ok(html.includes(`rel="canonical" href="${MARKETING_ORIGIN}${pathname}"`))
        assert.match(html, /<main[^>]*>[\s\S]*<h1\b/)
        assert.equal(html.match(/<h1\b/g)?.length, 1, pathname)
        assert.ok(html.includes(locale === 'zh-tw' ? '遇見汝塔' : '遇见汝塔'))
        assert.match(html, /<a href="#download-app" aria-haspopup="dialog" class="site-action">/)
        const firstTap = html.match(/<div id="download-app"[\s\S]*?<\/div>\s*<p class="download-fallback-status"/)?.[0]
        assert.ok(firstTap?.includes('https://apps.apple.com/app/id6778084383'))
        assert.ok(firstTap.includes('https://play.google.com/store/apps/details?id=com.luta.reader'))
        const readingEntry = html.match(/<section[^>]*id="try-reading"[^>]*>([\s\S]*?)<\/section>/)?.[1]
        assert.ok(readingEntry?.includes(locale === 'zh-tw' ? '選一部經典，從第一句讀起。' : '选一部经典，从第一句读起。'))
        assert.ok(readingEntry.includes(`href="/global/${locale}/sutras"`))
        assert.ok(readingEntry.includes('turning-page-840.png'))
        assert.ok(html.includes(`href="/global/${locale}/sutras/heart-sutra"`))
        assert.ok(html.includes(`href="/contact?locale=${content.locale}"`))
        assert.ok(html.includes(`href="/privacy?locale=${content.locale}"`))
        assert.ok(html.includes('type="application/ld+json"'))
        const schemas = Array.from(html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs),
            ([, json]) => JSON.parse(json))
        const page = schemas.find(item => item['@type'] === 'WebPage')
        assert.equal(page.url, MARKETING_ORIGIN + pathname)
        assert.ok(page.about.sameAs.every(url => html.includes(`href="${url}"`)))
        assert.match(html, /<ul class="features-grid"/)
        for (const feature of page.mainEntity.itemListElement) {
            assert.ok(html.includes(`<p>${feature.description}</p>`))
        }
        for (const [image] of html.matchAll(/<img\b[^>]*>/g)) {
            assert.match(image, / alt="/)
            assert.match(image, / width="[1-9]\d*"/)
            assert.match(image, / height="[1-9]\d*"/)
        }
        for (const [, path] of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
            assert.ok((await stat(new URL(path.slice(1), dist))).isFile())
        }
        for (const [, srcset] of html.matchAll(/\bsrcset="([^"]+)"/gi)) {
            for (const candidate of srcset.split(',')) {
                const [src] = candidate.trim().split(/\s+/)
                if (!src.startsWith('/site-media/')) continue
                const { pathname: assetPath } = new URL(src, MARKETING_ORIGIN)
                assert.ok((await stat(new URL(assetPath.slice(1), dist))).isFile(), src)
            }
        }
    }
})

test('legal and contact pages have their own canonical, title and body before JavaScript', async () => {
    for (const [path, seo] of Object.entries(STANDALONE_DOCUMENT_SEO)) {
        const html = await load(`documents${path}.html`)
        assert.ok(html.includes(`href="${MARKETING_ORIGIN}${path}"`))
        assert.ok(html.includes(`<title>${seo.title}</title>`))
        assert.equal(html.includes('hreflang='), false)
        assert.match(html, /<main>[\s\S]*<h1\b/)
        assert.equal(html.match(/<h1\b/g)?.length, 1, path)
        assert.equal(html.includes('id="marketing-main"'), false)
    }
    assert.match(await load('app-shell.html'), /<div id="root"><\/div>/)
})

test('the library and scripture deliver indexable content, citations and navigation without script', async () => {
    for (const path of ['global/zh-tw/sutras', 'global/zh-tw/sutras/heart-sutra']) {
        const html = await load('documents/' + path + '.html')
        assert.equal(html.match(/<h1\b/g)?.length, 1)
        assert.ok(html.includes('<html lang="zh-TW">'))
        assert.ok(html.includes('rel="canonical" href="https://lutaai.com/' + path + '"'))
        assert.ok(html.includes('般若波羅蜜多心經'))
        assert.ok(html.includes('type="application/ld+json"'))
        for (const lang of ['zh-TW', 'zh-CN']) {
            assert.ok(html.includes(`hreflang="${lang}" href="${MARKETING_ORIGIN}/${path.replace('zh-tw', lang.toLowerCase())}"`))
        }
        if (path.endsWith('heart-sutra')) {
            assert.match(html, /rel="ard" href="\/\.well-known\/ard\.json"/)
            const catalog = JSON.parse(await load('.well-known/ard.json'))
            const entry = catalog.entries.find(item => item.data.url === MARKETING_ORIGIN + '/' + path)
            assert.ok(html.includes(JSON.stringify(entry.data)))
            assert.ok(entry.representativeQueries.length >= 2)
            for (const text of ['觀自在菩薩', '究竟涅槃', '揭帝', '莎婆訶', '0848c07', '大明太祖高皇帝御製般若心經序', '摩訶般若波羅蜜大明咒經']) assert.ok(html.includes(text), text)
            assert.ok(html.indexOf('id="prefaces"') < html.indexOf('class="book-end"'))
        }
    }
})

test('Simplified and Traditional readers have their own first HTML, links and anchors', async () => {
    const tw = await load('documents/global/zh-tw/sutras/heart-sutra.html')
    for (const suffix of ['/sutras', '/sutras/heart-sutra']) {
        const path = '/global/zh-cn' + suffix
        const cn = await load('documents' + path + '.html')
        assert.ok(cn.includes('<html lang="zh-CN">'))
        assert.ok(cn.includes(`rel="canonical" href="${MARKETING_ORIGIN}${path}"`))
        assert.ok(cn.includes('般若波罗蜜多心经'))
        assert.ok(cn.includes('阅读专区'))
        assert.ok(cn.includes(`hreflang="zh-TW" href="${MARKETING_ORIGIN}/global/zh-tw${suffix}"`))
        if (suffix.endsWith('heart-sutra')) {
            for (const phrase of ['观自在菩萨', '照见五蕴皆空', '经句与出处']) assert.ok(cn.includes(phrase), phrase)
            const ids = html => [...html.matchAll(/ id="(pT[0-9a-z-]+)"/g)].map(m => m[1])
            assert.deepEqual(ids(cn), ids(tw))
        }
    }
})

test('the distributed CBETA file and sentence links match the selected edition', async () => {
    const source = JSON.parse(await readFile(new URL('../src/site/heart-sutra.json',import.meta.url)))
    const xml = await load('site-media/T08n0251.xml')
    assert.equal(createHash('sha256').update(xml).digest('hex'), source.sourceSha256)
    const reader = await load('documents/global/zh-tw/sutras/heart-sutra.html')
    const ids = new Set([...reader.matchAll(/ id="([^"]+)"/g)].map(match => match[1]))
    for (const paragraph of source.paragraphs) {
        assert.equal(paragraph.phrases.map(phrase => phrase.text).join(''), paragraph.text)
        assert.ok(xml.includes('xml:id="'+paragraph.id+'"'))
        for (const [index, phrase] of paragraph.phrases.entries()) {
            assert.ok(ids.has(paragraph.id+'-s'+(index+1)))
            assert.ok(xml.includes('n="'+phrase.line+'"'))
        }
    }
    for (const document of [reader, await load('global/zh-tw.html')]) {
        for (const match of document.matchAll(/href="(?:\/global\/zh-tw\/sutras\/heart-sutra)#([^"]+)"/g)) {
            assert.ok(ids.has(match[1]), 'Missing verse target: '+match[1])
        }
    }
})

test('Luta audio, vernacular text and script variants follow the same seven CBETA paragraphs', async () => {
    const source = JSON.parse(await readFile(new URL('../src/site/heart-sutra.json', import.meta.url)))
    const media = JSON.parse(await readFile(new URL('../src/site/heart-sutra-media.json', import.meta.url)))
    assert.equal(media.id, source.id)
    assert.equal(media.cbetaSha256, source.sourceSha256)
    assert.equal(media.simplified.prefaces.length, source.prefaces.length)
    assert.deepEqual(Object.keys(media.paragraphs), source.paragraphs.map(p => p.id))
    const recording = await readFile(new URL('.' + media.audio.src, dist))
    assert.equal(createHash('sha256').update(recording).digest('hex'), media.audio.sha256)
    let end = 0
    for (const p of source.paragraphs) {
        const data = media.paragraphs[p.id]
        assert.ok(data.cfi && data.plain.hant && data.plain.hans)
        assert.equal(data.simplified.length, p.phrases.length)
        assert.ok(data.audio.sources.length && data.audio.start >= end && data.audio.end > data.audio.start)
        end = data.audio.end
    }
    assert.equal(end, media.audio.duration)
})
