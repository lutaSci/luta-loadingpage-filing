export const MEASUREMENT_CONSENT_STORAGE_KEY = 'luta-ad-measurement-consent-v1'
export const MEASUREMENT_CONSENT_EVENT = 'luta:ad-measurement-consent-changed'
export const MEASUREMENT_CONSENT_SETTINGS_EVENT = 'luta:ad-measurement-consent-settings-requested'
export const MEASUREMENT_CONSENT_VALUES = Object.freeze({
    unknown: 'unknown',
    granted: 'granted',
    denied: 'denied',
})

// A failed write must not resurrect an older grant on the next event.
const pageChoices = new WeakMap()
let choiceWithoutStorage

function defaultStorage() {
    try {
        return globalThis.localStorage || null
    } catch {
        return null
    }
}

export function readMeasurementConsent(storage) {
    const resolvedStorage = storage === undefined ? defaultStorage() : storage
    const pageChoice = resolvedStorage ? pageChoices.get(resolvedStorage) : choiceWithoutStorage
    if (pageChoice) return pageChoice
    try {
        const value = resolvedStorage?.getItem(MEASUREMENT_CONSENT_STORAGE_KEY)
        return value === MEASUREMENT_CONSENT_VALUES.granted
            || value === MEASUREMENT_CONSENT_VALUES.denied
            ? value
            : MEASUREMENT_CONSENT_VALUES.unknown
    } catch {
        return MEASUREMENT_CONSENT_VALUES.unknown
    }
}

export function isMeasurementConsentPersisted(value, storage) {
    const resolvedStorage = storage === undefined ? defaultStorage() : storage
    try {
        return resolvedStorage?.getItem(MEASUREMENT_CONSENT_STORAGE_KEY) === value
    } catch {
        return false
    }
}

export function writeMeasurementConsent(value, storage) {
    if (
        value !== MEASUREMENT_CONSENT_VALUES.granted
        && value !== MEASUREMENT_CONSENT_VALUES.denied
    ) return MEASUREMENT_CONSENT_VALUES.unknown

    const resolvedStorage = storage === undefined ? defaultStorage() : storage
    if (resolvedStorage) pageChoices.set(resolvedStorage, value)
    else choiceWithoutStorage = value
    try {
        resolvedStorage?.setItem(MEASUREMENT_CONSENT_STORAGE_KEY, value)
        if (isMeasurementConsentPersisted(value, resolvedStorage)) pageChoices.delete(resolvedStorage)
    } catch {
        // Private browsing can deny persistence. Apply the choice for this page.
    }
    try {
        globalThis.window?.dispatchEvent(new CustomEvent(
            MEASUREMENT_CONSENT_EVENT,
            { detail: { value } },
        ))
    } catch {
        // Subsequent gates can still read the current page's choice.
    }
    return value
}

export function subscribeMeasurementConsent(listener, runtimeWindow = globalThis.window) {
    if (!runtimeWindow?.addEventListener || typeof listener !== 'function') return () => {}
    const handler = event => listener(event?.detail?.value || MEASUREMENT_CONSENT_VALUES.unknown)
    runtimeWindow.addEventListener(MEASUREMENT_CONSENT_EVENT, handler)
    return () => runtimeWindow.removeEventListener(MEASUREMENT_CONSENT_EVENT, handler)
}

export function requestMeasurementConsentSettings(runtimeWindow = globalThis.window) {
    if (!runtimeWindow?.dispatchEvent) return false
    try {
        const ConsentEvent = runtimeWindow.CustomEvent || globalThis.CustomEvent
        if (!ConsentEvent) return false
        runtimeWindow.dispatchEvent(new ConsentEvent(MEASUREMENT_CONSENT_SETTINGS_EVENT))
        return true
    } catch {
        return false
    }
}

export function subscribeMeasurementConsentSettings(listener, runtimeWindow = globalThis.window) {
    if (!runtimeWindow?.addEventListener || typeof listener !== 'function') return () => {}
    runtimeWindow.addEventListener(MEASUREMENT_CONSENT_SETTINGS_EVENT, listener)
    return () => runtimeWindow.removeEventListener(MEASUREMENT_CONSENT_SETTINGS_EVENT, listener)
}

const readerConsentKey = 'luta.usage.reading.v1'
const readerConsentEvent = 'luta:reader-measurement-changed'
const readerOptOut = new WeakSet()
export function readerMeasurementAllowed(storage = defaultStorage()) {
    if (!storage || readerOptOut.has(storage)) return false
    try { return storage.getItem(readerConsentKey) === 'granted' } catch { return false }
}

export function setReaderMeasurementAllowed(allowed, storage = defaultStorage()) {
    if (storage) {
        if (!allowed) readerOptOut.add(storage)
        try {
            const value = allowed ? 'granted' : 'denied'
            storage.setItem(readerConsentKey, value)
            if (storage.getItem(readerConsentKey) === value) readerOptOut.delete(storage)
        } catch { /* A failed write must not restore an earlier opt-in. */ }
    }
    const granted = readerMeasurementAllowed(storage)
    if (storage === defaultStorage()) {
        globalThis.window?.dispatchEvent(new CustomEvent(readerConsentEvent, { detail: granted }))
    }
    return granted
}

export function subscribeReaderMeasurement(listener) {
    const runtime = globalThis.window
    if (!runtime?.addEventListener) return () => {}
    // The browser only sends storage events to other documents. Deliver an
    // intervening withdrawal even if a later grant is already in storage.
    const local = event => listener(event.detail === true && readerMeasurementAllowed())
    const remote = event => {
        if (event.storageArea !== defaultStorage()) return
        if (event.key !== readerConsentKey && event.key !== null) return
        listener(event.newValue === 'granted' && readerMeasurementAllowed())
    }
    runtime.addEventListener(readerConsentEvent, local)
    runtime.addEventListener('storage', remote)
    return () => {
        runtime.removeEventListener(readerConsentEvent, local)
        runtime.removeEventListener('storage', remote)
    }
}
