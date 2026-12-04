import assert from 'node:assert/strict'
import { test } from 'node:test'
import { config } from '../src/config/index.js'
import { trackWebsitePageView, trackWebsiteEvent, GOOGLE_CTA_EVENT_NAME } from '../src/lib/analytics.js'
import { writeMeasurementConsent, readMeasurementConsent, isMeasurementConsentPersisted } from '../src/lib/measurementConsent.js'

test('real analytics entrypoints revoke Meta immediately even if persistence fails', t => {
    const descriptors = new Map(['window', 'document', 'localStorage', 'navigator'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
    const previousConfig = { ...config.analytics }
    t.after(() => {
        Object.assign(config.analytics, previousConfig)
        for (const [key, descriptor] of descriptors) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor)
            else delete globalThis[key]
        }
    })
    const win = new EventTarget()
    win.location = {hostname: 'lutaai.com', origin: 'https://lutaai.com', pathname: '/global/zh-TW', protocol: 'https:', search: '', href: 'https://lutaai.com/global/zh-TW'}
    const scripts = []
    const meta = []
    const google = []
    win.fbq = (...args) => meta.push(args)
    win.gtag = (...args) => google.push(args)
    let persisted = null
    let blockWrite = false
    const storage = {
        getItem: () => persisted,
        setItem: (_, value) => { if (blockWrite) throw Error('blocked'); persisted = value },
    }
    for (const [key, value] of Object.entries({window: win, localStorage: storage,
        navigator: {language: 'zh-TW', userAgent: 'Synthetic browser'},
        document: {referrer: '', createElement: () => ({dataset: {}}), head: {appendChild: script => scripts.push(script)}}})) {
        Object.defineProperty(globalThis, key, {value, configurable: true})
    }
    Object.assign(config.analytics, {posthogEnabled: false, metaPixelEnabled: true, metaPixelId: '123456789'})
    const context = {page_path: '/global/zh-TW', locale: 'zh-TW', traffic_purpose: 'production', route_market: 'global'}
    trackWebsitePageView(context)
    writeMeasurementConsent('denied')
    trackWebsiteEvent(GOOGLE_CTA_EVENT_NAME, context)
    assert.equal(meta.length, 0)
    assert.equal(scripts.some(script => script.dataset.lutaAnalyticsProvider === 'meta'), false)
    writeMeasurementConsent('granted')
    assert.equal(meta.filter(args => args[0] === 'track' && args[1] === 'PageView').length, 1)
    trackWebsiteEvent(GOOGLE_CTA_EVENT_NAME, context)
    const eventsAtGrant = meta.filter(args => args[0].startsWith('track')).length
    blockWrite = true
    writeMeasurementConsent('denied')
    assert.equal(persisted, 'granted')
    assert.equal(readMeasurementConsent(), 'denied')
    assert.equal(isMeasurementConsentPersisted('denied'), false)
    assert.deepEqual(meta.at(-1), ['consent', 'revoke'])
    trackWebsiteEvent(GOOGLE_CTA_EVENT_NAME, context)
    assert.equal(meta.filter(args => args[0].startsWith('track')).length, eventsAtGrant)
    assert.ok(google.some(args => args[0] === 'consent' && args[1] === 'update' && args[2].ad_storage === 'denied'))
    // The existing separate Google analytics path is not silently reclassified as advertising.
    assert.ok(google.some(args => args[0] === 'event' && args[1] === GOOGLE_CTA_EVENT_NAME))
})
