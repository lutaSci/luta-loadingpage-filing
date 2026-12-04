import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildInstallContinuationUrl } from '../src/lib/installFlow.js'
import { resolveInstallDisplayLocation, resolveSmartLinkCleanupLocation } from '../src/lib/smartLinkEntry.js'
import { getInstallCopy, getInstallRecoveryCopy } from '../src/lib/installCopy.js'
import { getInstallChoicePresentation } from '../src/lib/installPresentation.js'

test('cleanup keeps canonical locale and safe attribution but removes bearer fields', () => {
    for (const homepageSurfaceEnabled of [false, true]) {
        const path = homepageSurfaceEnabled ? '/' : '/install'
        assert.equal(resolveSmartLinkCleanupLocation({pathname:'/install',search:'?state=signed-fixture&locale=zh-Hant&gclid=fixture&next=bad',homepageSurfaceEnabled}),`${path}?gclid=fixture&locale=zh-TW`)
    }
    assert.equal(resolveSmartLinkCleanupLocation({pathname:'/install',search:'?state=a&state=b&locale=zh-TW&gclid=fixture'}),'/install?locale=zh-TW')
    assert.equal(resolveInstallDisplayLocation({choice:'global',search:'?locale=zh-CN&state=secret&gclid=fixture'}),'/install?choice=global&gclid=fixture&locale=zh-CN')
    assert.equal(resolveInstallDisplayLocation({choice:'global',search:'?locale=unknown&state=secret'}),'/install?choice=global')
})
test('copied continuation carries presentation language without changing identity or market', () => {
    for (const identity of [{state:'signed-fixture'}, {legacySlug:'fixture',clickId:'lclk_0123456789abcdef0123456789abcdef'}]) {
        const base = new URL(buildInstallContinuationUrl({...identity,choice:'global'}))
        for (const locale of ['zh-TW','zh-CN']) {
            const url = new URL(buildInstallContinuationUrl({...identity,choice:'global',locale}))
            assert.equal(url.searchParams.get('locale'),locale);url.searchParams.delete('locale');assert.equal(url.href,base.href)
        }
    }
    assert.equal(buildInstallContinuationUrl({locale:'zh-TW'}),null)
})
test('missing entry, fetch failure and no options are distinct in both languages', () => {
    for (const language of ['zh','zhTW']) {
        const copy = getInstallCopy(language)
        const states = ['missing_state','failed','no_options'].map(s=>getInstallRecoveryCopy(copy,s))
        assert.equal(new Set(states.map(s=>s.title)).size,3)
        assert.ok(states.every(s=>s.title && s.description))
    }
})
test('local copy does not transform unknown channel text or artifact metadata', () => {
    const choice={key:'other',option:{label:'原始简体 提交',description:'source verbatim',channel:'web'}}
    const result=getInstallChoicePresentation(getInstallCopy('zhTW'),choice,'zh-TW')
    assert.equal(result.title,choice.option.label);assert.equal(result.subtitle,choice.option.description)
    const apk={key:'apk',option:{channel:'apk',apk:{version:'1.2.3+9999-original',sizeBytes:1024}}}
    assert.match(getInstallChoicePresentation(getInstallCopy('zhTW'),apk,'zh-TW').subtitle,/1.2.3\+9999-original/)
})

test('TestFlight stays a test edition rather than an App Store promise in both markets', () => {
    for (const language of ['zh','zhTW']) for (const key of ['cn','global']) {
        const copy=getInstallCopy(language)
        assert.equal(getInstallChoicePresentation(copy,{key,option:{channel:'testflight'}},language).subtitle,copy.testflightDescription)
        assert.notEqual(copy.testflightDescription,copy.globalStore)
    }
})

test('a global web fallback preserves its original source instead of claiming App Store', () => {
    const choice={key:'global',option:{channel:'web',description:'原始来源说明，保持原文'}}
    const result=getInstallChoicePresentation(getInstallCopy('zhTW'),choice,'zh-TW')
    assert.equal(result.subtitle,choice.option.description)
    assert.equal(result.iconKey,'web')
})
