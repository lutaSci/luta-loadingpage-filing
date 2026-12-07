import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
    SMART_LINK_ENTRY_MAX_AGE_MS,
    SMART_LINK_ENTRY_SESSION_KEY,
    captureSmartLinkEntry,
    hasSmartLinkBearer,
    parseSmartLinkEntry,
    readSmartLinkEntrySession,
    resolveInstallDisplayLocation,
    resolvePlatformClickId,
    resolveSmartLinkCleanupLocation,
    updateSmartLinkEntryChoice,
} from '../src/lib/smartLinkEntry.js'

const LEGACY_CLICK_ID = `lclk_${'d'.repeat(32)}`

function createStorage() {
    const values = new Map()
    return {
        getItem: key => values.get(key) || null,
        removeItem: key => values.delete(key),
        setItem: (key, value) => values.set(key, String(value)),
    }
}

test('accepts one signed state and discards every unrelated query field', () => {
    const entry = parseSmartLinkEntry(
        '?state=signed.state%2Fvalue&choice=china&utm_source=private&operator=alice',
    )
    assert.deepEqual(entry, {
        mode: 'v2',
        stateToken: 'signed.state/value',
        legacyEntry: null,
        choice: 'cn',
    })
    assert.equal(JSON.stringify(entry).includes('utm_source'), false)
    assert.equal(JSON.stringify(entry).includes('operator'), false)
})

test('rejects duplicate, whitespace and ambiguous bearer identities', () => {
    assert.equal(parseSmartLinkEntry('?state=one&state=two'), null)
    assert.equal(parseSmartLinkEntry('?state=%20signed%20'), null)
    assert.equal(parseSmartLinkEntry(
        `?state=signed&legacy_slug=cn-store&click_id=${LEGACY_CLICK_ID}`,
    ), null)
})

test('accepts one strict legacy tuple and optional normalized choice', () => {
    assert.deepEqual(parseSmartLinkEntry(
        `?legacy_slug=cn-store&click_id=${LEGACY_CLICK_ID}&choice=overseas`,
    ), {
        mode: 'legacy',
        stateToken: null,
        legacyEntry: {
            legacySlug: 'cn-store',
            clickId: LEGACY_CLICK_ID,
        },
        choice: 'global',
    })
})

test('a website campaign can select a verified store without re-entering the install page', () => {
    const query = '?slug=campaign&click_id=' + LEGACY_CLICK_ID
    const website = { website: true }
    assert.deepEqual(parseSmartLinkEntry(query, '', website), parseSmartLinkEntry(query.replace('slug=', 'legacy_slug=')))
    assert.equal(parseSmartLinkEntry(query), null)
    assert.equal(parseSmartLinkEntry(query + '&slug=other', '', website), null)
    assert.equal(parseSmartLinkEntry(query + '&click_id=' + LEGACY_CLICK_ID, '', website), null)
    assert.equal(parseSmartLinkEntry(query + '&state=also-signed', '', website), null)
    assert.equal(parseSmartLinkEntry('?slug=campaign&click_id=client-visit', '', website), null)
})

test('persists only within the bounded tab session and updates explicit choice', () => {
    const storage = createStorage()
    const captured = captureSmartLinkEntry({
        search: '?state=signed.state',
        storage,
        now: 1000,
    })
    assert.equal(captured.stateToken, 'signed.state')
    assert.ok(storage.getItem(SMART_LINK_ENTRY_SESSION_KEY))

    const updated = updateSmartLinkEntryChoice(captured, 'global', storage, 1100)
    assert.equal(updated.choice, 'global')
    assert.equal(readSmartLinkEntrySession(storage, 1200).choice, 'global')
    assert.equal(
        readSmartLinkEntrySession(storage, 1100 + SMART_LINK_ENTRY_MAX_AGE_MS + 1),
        null,
    )
})

test('detects every bearer-shaped URL before analytics bootstrap', () => {
    assert.equal(hasSmartLinkBearer('?state=signed'), true)
    assert.equal(hasSmartLinkBearer(`?legacy_slug=cn-store&click_id=${LEGACY_CLICK_ID}`), true)
    assert.equal(hasSmartLinkBearer('?utm_source=owned'), false)
})

test('cleans valid and malformed bearer URLs without restoring hidden identity', () => {
    assert.equal(resolveSmartLinkCleanupLocation({
        pathname: '/install',
        search: '?state=signed.state&choice=global',
        homepageSurfaceEnabled: false,
    }), '/install?choice=global')
    assert.equal(resolveSmartLinkCleanupLocation({
        pathname: '/install',
        search: '?state=signed.state&choice=global',
        homepageSurfaceEnabled: true,
    }), '/')
    assert.equal(resolveSmartLinkCleanupLocation({
        pathname: '/install',
        search: '?state=one&state=two&choice=global',
        homepageSurfaceEnabled: true,
    }), '/install')
    assert.equal(resolveSmartLinkCleanupLocation({
        pathname: '/privacy',
        search: '?legacy_slug=bad&click_id=bad&utm_source=private',
        hash: '#policy',
    }), '/privacy#policy')
})

test('preserves one provider click ID only after bearer cleanup', () => {
    assert.equal(resolveSmartLinkCleanupLocation({
        pathname: '/install',
        search: '?state=signed.state&choice=global&fbclid=meta_123.abc~v1',
        homepageSurfaceEnabled: false,
    }), '/install?choice=global&fbclid=meta_123.abc%7Ev1')
    assert.equal(resolveSmartLinkCleanupLocation({
        pathname: '/install',
        search: '?state=signed.state&fbclid=meta&gclid=google',
        homepageSurfaceEnabled: true,
    }), '/')
    assert.equal(resolveSmartLinkCleanupLocation({
        pathname: '/install',
        search: '?state=one&state=two&fbclid=meta',
        homepageSurfaceEnabled: false,
    }), '/install')
})

test('provider click ID parser and later display URL fail closed on ambiguity', () => {
    assert.deepEqual(resolvePlatformClickId('?gclid=google-1'), {
        name: 'gclid',
        value: 'google-1',
    })
    assert.equal(resolvePlatformClickId('?gclid=one&wbraid=two'), null)
    assert.equal(resolvePlatformClickId('?fbclid=one&fbclid=two'), null)
    assert.equal(resolvePlatformClickId('?ttclid=bad%2Fvalue'), null)
    assert.equal(resolveInstallDisplayLocation({
        choice: 'global',
        search: '?choice=cn&fbclid=meta_1',
    }), '/install?choice=global&fbclid=meta_1')
})

test('legacy redirects carry a download choice without changing the original click or signed links', () => {
    const search = `?legacy_slug=campaign&click_id=${LEGACY_CLICK_ID}`
    const legacy = parseSmartLinkEntry(search, '#choice=cn')
    assert.equal(legacy.choice, 'cn')
    assert.deepEqual(legacy.legacyEntry, { legacySlug: 'campaign', clickId: LEGACY_CLICK_ID })
    assert.equal(parseSmartLinkEntry(search + '&choice=global', '#choice=cn').choice, 'global')
    assert.equal(parseSmartLinkEntry(search, '#unrelated').choice, null)
    assert.equal(parseSmartLinkEntry('?state=signed.state', '#choice=cn').choice, null)
    assert.equal(parseSmartLinkEntry('', '#choice=cn'), null)
    assert.equal(resolveSmartLinkCleanupLocation({ pathname: '/install', search, hash: '#choice=cn' }), '/install?choice=cn')
    assert.equal(resolveSmartLinkCleanupLocation({ pathname: '/install', search, hash: '#choice=cn', homepageSurfaceEnabled: true }), '/')
})
