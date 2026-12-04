import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readMeasurementConsent, writeMeasurementConsent, isMeasurementConsentPersisted } from '../src/lib/measurementConsent.js'

test('withdrawal takes effect in the current page even when storage still holds grant', () => {
    const storage = { getItem: () => 'granted', setItem: () => { throw Error('blocked') } }
    assert.equal(readMeasurementConsent(storage), 'granted')
    writeMeasurementConsent('denied', storage)
    assert.equal(readMeasurementConsent(storage), 'denied')
    assert.equal(isMeasurementConsentPersisted('denied', storage), false)
})

test('a page with no storage keeps the most recent explicit choice', async () => {
    const consent = await import('../src/lib/measurementConsent.js?no-storage')
    assert.equal(consent.readMeasurementConsent(null), 'unknown')
    consent.writeMeasurementConsent('granted', null)
    assert.equal(consent.readMeasurementConsent(null), 'granted')
    consent.writeMeasurementConsent('denied', null)
    assert.equal(consent.readMeasurementConsent(null), 'denied')
    consent.writeMeasurementConsent('invalid', null)
    assert.equal(consent.readMeasurementConsent(null), 'denied')
})

test('successful persistence permits reload; a silent failed write does not', () => {
    let value = 'granted'
    let blocked = true
    const storage = { getItem: () => value, setItem: (_, next) => { if (!blocked) value = next } }
    writeMeasurementConsent('denied', storage)
    assert.equal(readMeasurementConsent(storage), 'denied')
    assert.equal(isMeasurementConsentPersisted('denied', storage), false)
    blocked = false
    writeMeasurementConsent('denied', storage)
    assert.equal(isMeasurementConsentPersisted('denied', storage), true)
    value = 'granted'
    assert.equal(readMeasurementConsent(storage), 'granted')
})

test('an advertising grant alone does not enable optional reader measurement', async () => {
    const { readerMeasurementAllowed, setReaderMeasurementAllowed } = await import('../src/lib/measurementConsent.js')
    const values = new Map()
    const storage = { getItem: key => values.get(key), setItem: (key,value) => values.set(key,value) }
    writeMeasurementConsent('granted',storage)
    assert.equal(readerMeasurementAllowed(storage), false)
    assert.equal(setReaderMeasurementAllowed(true,storage), true)
    assert.equal(setReaderMeasurementAllowed(false,storage), false)
    assert.equal(readerMeasurementAllowed(null), false)
})
