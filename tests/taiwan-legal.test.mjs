import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { taiwanLegalNotice } from '../src/lib/taiwanLegal.js'
import { explicitPageLanguage, localizedPageHref } from '../src/lib/pageLocale.js'

for (const route of ['/tw/privacy', '/tw/terms']) {
    test(`${route} remains Taiwan edition regardless of language query`, () => {
        for (const query of ['', '?locale=zh-CN', '?locale=en', '?country=HK']) {
            assert.equal(explicitPageLanguage(route, query), 'zhTW')
        }
        assert.equal(localizedPageHref(route, 'zh'), route)
    })
}
test('Existing legal routes retain language behavior without changing edition', () => {
    assert.equal(explicitPageLanguage('/privacy', '?locale=zh-HK'), 'zhTW')
    assert.equal(localizedPageHref('/terms', 'zhTW'), '/terms?locale=zh-TW')
})
for (const effectiveDate of [null, '', '2026-02-30']) {
    test(`Non-effective release ${effectiveDate} is clearly a preview`, () => {
        assert.match(taiwanLegalNotice({version:'test', effectiveDate},
            new Date('2026-12-04T00:00:00Z')), /尚未生效/)
    })
}
test('Taiwan midnight boundary is shared with the App', () => {
    const release = {version:'test', effectiveDate:'2026-12-04'}
    assert.match(taiwanLegalNotice(release, new Date('2026-12-03T15:59:59Z')), /預定於 2026-12-04 生效（台灣時間）/)
    assert.match(taiwanLegalNotice(release, new Date('2026-12-03T16:00:00Z')), /生效日期：2026-12-04/)
})
test('Both actual documents contain rights and approved cleanup/refund boundaries', () => {
    const privacy = readFileSync(new URL('../src/content/taiwan/privacy_policy.md', import.meta.url), 'utf8')
    const terms = readFileSync(new URL('../src/content/taiwan/terms_of_service.md', import.meta.url), 'utf8')
    for (const required of ['最多保留30個自然日','最長可能留至採集後60日','不會刪除您已保存的本機音色','15日內','30日內','https://del.account.lutaai.com/del-account']) assert.ok(privacy.includes(required), required)
    for (const required of ['超過7日或已使用部分智慧珠，不代表一律不能退款','不扣其他訂單或獎勵','不以用完智慧珠或放棄退款為條件','至少提前 30 個自然日','以原付款幣別辦理結算']) assert.ok(terms.includes(required), required)
    for (const content of [privacy, terms]) assert.doesNotMatch(content, /內部稿|發布條件|待核|source_of_truth|LR-[PT]|\.\.\/execution-checks/)
})
