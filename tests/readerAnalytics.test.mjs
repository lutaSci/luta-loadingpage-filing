import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { config } from '../src/config/index.js'
import { setReaderMeasurementAllowed } from '../src/lib/measurementConsent.js'

const sdk = 'data:text/javascript,export default { init() {}, capture(...args) { window.events.push(args) } }'

for (const [origin, query, expected] of [
    ['https://example.test', '', 'production'],
    ['http://localhost', '', 'development'],
    ['https://example.test', '?traffic_purpose=qa&utm_source=test', 'qa'],
    ['https://example.test', '?traffic_purpose=invalid', 'unknown'],
]) {
    test(`reader interaction requires consent and reports ${expected} traffic`, async t => {
        const previous = { ...config.analytics }
        const hooks = registerHooks({
            resolve(specifier, context, next) {
                if (specifier === 'posthog-js') return { url: sdk, shortCircuit: true }
                // Each page has its own cached attribution state.
                if (specifier === './attributionState.js') return next(`${specifier}?${expected}`, context)
                return next(specifier, context)
            },
        })
        t.after(() => {
            hooks.deregister()
            Object.assign(config.analytics, previous)
            delete globalThis.window
            delete globalThis.localStorage
        })
        const path = '/global/zh-tw/sutras'
        const events = []
        const storage = new Map()
        globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) }
        globalThis.window = Object.assign(new EventTarget(), { location: new URL(origin + path + query), events })
        Object.assign(config.analytics, { posthogEnabled: true, posthogKey: 'test', captureDevelopment: true })
        const { trackReaderUse, initializeAnalytics } = await import(`../src/lib/analytics.js?${expected}`)
        await initializeAnalytics()
        assert.equal(trackReaderUse('plain_opened', 'T0251'), false)
        setReaderMeasurementAllowed(true)
        assert.equal(trackReaderUse('plain_opened', 'T0251'), true)
        setReaderMeasurementAllowed(false)
        assert.equal(trackReaderUse('audio_started', 'T0251'), false)
        await setImmediate()
        assert.deepEqual(events, [['website_reading_interaction', {
            surface: 'official_website',
            traffic_purpose: expected,
            page_path: path,
            device_os: 'desktop',
            content_id: 'T0251',
            option_id: 'plain_opened',
            $current_url: origin + path,
        }]])
    })
}
