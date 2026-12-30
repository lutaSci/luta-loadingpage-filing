import assert from 'node:assert/strict'
import { test } from 'node:test'
import { explicitPageLanguage, localizedPageHref } from '../src/lib/pageLocale.js'
import { resolvePreferredLanguage } from '../src/lib/languagePreference.js'

test('route language remains first; public App query precedes saved preference and timezone', () => {
    assert.equal(explicitPageLanguage('/global/zh-cn', '?locale=zh-TW'), 'zh')
    for (const path of ['/', '/install', '/privacy', '/terms', '/contact']) {
        for (const locale of ['zh-TW', 'zh-Hant', 'zh_Hant_TW', 'zhTW']) {
            assert.equal(resolvePreferredLanguage({explicitLanguage: explicitPageLanguage(path, '?locale='+locale), savedLanguage:'zh', timeZone:'Asia/Shanghai'}), 'zhTW')
        }
    }
    assert.equal(explicitPageLanguage('/install', '?locale=zh-Hans-TW'), 'zh')
    assert.equal(explicitPageLanguage('/unrelated', '?locale=zh-TW'), undefined)
})
test('unknown query keeps saved and timezone defaults; market is never a language input', () => {
    const explicitLanguage = explicitPageLanguage('/', '?locale=en&market=tw')
    assert.equal(resolvePreferredLanguage({explicitLanguage, savedLanguage:'zh', timeZone:'Asia/Taipei'}), 'zh')
    assert.equal(resolvePreferredLanguage({explicitLanguage, timeZone:'Asia/Shanghai'}), 'zh')
    assert.equal(resolvePreferredLanguage({explicitLanguage, timeZone:'Asia/Taipei'}), 'zhTW')
})
test('public navigation preserves unrelated params/hash; store, attribution and external links unchanged', () => {
    assert.equal(localizedPageHref('/privacy?source=footer#rights','zhTW'), '/privacy?source=footer&locale=zh-TW#rights')
    assert.equal(localizedPageHref('/install?click_id=lclk_fixture&locale=zh-CN','zhTW'), '/install?click_id=lclk_fixture&locale=zh-TW')
    for(const href of ['https://go.lutaai.com/r/example?x=1','//go.lutaai.com/r/example','/r/example','/global/zh-cn']) assert.equal(localizedPageHref(href,'zhTW'),href)
})

test('about page language wins over the query', () => {
    assert.equal(explicitPageLanguage('/global/zh-cn/about-luta', '?locale=zh-TW'), 'zh')
    assert.equal(explicitPageLanguage('/global/zh-tw/about-luta/', '?locale=zh-CN'), 'zhTW')
})
