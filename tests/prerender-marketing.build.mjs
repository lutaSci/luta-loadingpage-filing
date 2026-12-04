import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import test from 'node:test'

import { MARKETING_CONTENT } from '../src/content/marketingLanding.js'
import { MARKETING_ORIGIN, STANDALONE_DOCUMENT_SEO } from '../src/lib/marketingSeo.js'

const dist = new URL('../dist/', import.meta.url)
const load = name => readFile(new URL(name, dist), 'utf8')

test('the first HTTP document contains localized marketing content and resolvable assets', async () => {
    for (const [pathname, locale, file] of [
        ['/', 'zh-cn', 'index.html'],
        ['/global/zh-cn', 'zh-cn', 'global/zh-cn.html'],
        ['/global/zh-tw', 'zh-tw', 'global/zh-tw.html'],
    ]) {
        const html = await load(file)
        const content = MARKETING_CONTENT[locale]
        assert.ok(html.includes(`<html lang="${content.locale}">`))
        assert.ok(html.includes(`rel="canonical" href="${MARKETING_ORIGIN}${pathname}"`))
        assert.match(html, /<main[^>]*>[\s\S]*<h1\b/)
        assert.equal(html.match(/<h1\b/g)?.length, 1, pathname)
        assert.ok(html.includes(content.hero.accessibleTitle))
        assert.ok(html.includes(content.stories[0].features[0][1]))
        assert.ok(html.includes(`href="/contact?locale=${content.locale}"`))
        assert.ok(html.includes(`href="/privacy?locale=${content.locale}"`))
        assert.ok(html.includes('type="application/ld+json"'))
        for (const [, path] of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
            assert.ok((await stat(new URL(path.slice(1), dist))).isFile())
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
