import { config } from '../config/index.js'
import { preferredInstallMarket } from './installFlow.js'

const DIRECT_CLICK_ID_STORAGE_KEY = 'luta_direct_attribution_click'

const ATTRIBUTION_FIELDS = [
    'slug',
    'click_id',
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term',
    'content_id',
    'operator',
    'platform',
    'invite_code',
    'route_market',
    'traffic_purpose',
]

const WEBSITE_ENTRY_FIELDS = [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term',
    'content_id',
    'operator',
    'platform',
    'invite_code',
]

// Mirrors the public `/r/{slug}` query contract. Invalid oversized campaign
// data is dropped instead of truncated so user-controlled URLs cannot turn a
// generic install action into a validation failure or change field identity.
const WEBSITE_ENTRY_FIELD_LIMITS = {
    utm_source: 128,
    utm_medium: 128,
    utm_campaign: 128,
    utm_content: 128,
    utm_term: 128,
    content_id: 128,
    operator: 128,
    platform: 64,
    invite_code: 20,
}

const LEGACY_CLICK_ID_RE = /^lclk_[0-9a-f]{32}$/
const ATTRIBUTION_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/
export const WAITLIST_SYSTEM_FIELDS = [
    // These fields are system-owned attribution context. The Feishu form must
    // never ask a visitor to understand or enter them, including when the
    // landing page has no Smart Link context and uses the direct fallback URL.
    'link_id',
    'click_id',
    'contract_version',
    'slug',
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term',
    'content_id',
    'operator',
    'platform',
    'invite_code',
    'route_market',
    'traffic_purpose',
    'placement',
]

let _cached = null

function createDirectClickId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return `clk_web_${crypto.randomUUID()}`
    }
    return `clk_web_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function attributionSignature(state) {
    const parts = []
    for (const key of ATTRIBUTION_FIELDS) {
        if (key === 'click_id') continue
        if (state[key]) parts.push(`${key}=${state[key]}`)
    }
    return parts.join('&')
}

function getOrCreateDirectClickId(state) {
    const signature = attributionSignature(state)

    try {
        const stored = JSON.parse(sessionStorage.getItem(DIRECT_CLICK_ID_STORAGE_KEY) || 'null')
        if (stored?.signature === signature && stored?.click_id) {
            return stored.click_id
        }

        const clickId = createDirectClickId()
        sessionStorage.setItem(
            DIRECT_CLICK_ID_STORAGE_KEY,
            JSON.stringify({ signature, click_id: clickId }),
        )
        return clickId
    } catch {
        return createDirectClickId()
    }
}

function appendValidWebsiteEntryFields(searchParams, state) {
    for (const key of WEBSITE_ENTRY_FIELDS) {
        const value = state?.[key]
        if (value && value.length <= WEBSITE_ENTRY_FIELD_LIMITS[key]) {
            searchParams.set(key, value)
        }
    }
}

function getCanonicalLegacyRoot(state) {
    const slug = state?.slug || ''
    const clickId = state?.click_id || ''
    if (!ATTRIBUTION_SLUG_RE.test(slug) || !LEGACY_CLICK_ID_RE.test(clickId)) {
        return null
    }
    return { clickId, slug }
}

export function getAttributionState() {
    if (typeof window === 'undefined') return null
    if (_cached) return _cached

    const params = new URLSearchParams(window.location.search)
    const state = {}
    let hasAny = false

    for (const key of ATTRIBUTION_FIELDS) {
        const val = params.get(key)
        if (val) {
            state[key] = val
            hasAny = true
        }
    }

    if (hasAny && !state.click_id) {
        state.click_id = getOrCreateDirectClickId(state)
    }

    _cached = hasAny ? state : null
    return _cached
}

export function isAttributedSession() {
    const s = getAttributionState()
    return s !== null && (s.click_id || s.utm_source || s.utm_medium || s.utm_campaign)
}

export function getAttributionEntryType() {
    const state = getAttributionState()
    if (!state) return 'direct'
    if (state.slug && state.slug !== config.attribution.defaultSlug) return 'shortlink'
    return 'direct_utm'
}

export function resolveRouteContext(heuristicIsMainland) {
    const state = getAttributionState()
    if (state?.route_market === 'cn' || state?.route_market === 'global') {
        return {
            market: state.route_market,
            source: state.slug && state.slug !== config.attribution.defaultSlug
                ? 'slug'
                : 'attribution_param',
        }
    }

    const legacyMarket = state?.slug
        ? config.attribution.legacySlugMarkets[state.slug]
        : null
    if (legacyMarket) {
        return { market: legacyMarket, source: 'legacy_slug_map' }
    }

    return {
        market: heuristicIsMainland ? 'cn' : 'global',
        source: 'heuristic',
    }
}

export function getTrafficPurpose() {
    const state = getAttributionState()
    if (state?.traffic_purpose) return state.traffic_purpose
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        return 'development'
    }
    return 'production'
}

export function buildWaitlistFallbackUrl(waitlistUrl) {
    if (!waitlistUrl) return waitlistUrl
    try {
        const url = new URL(waitlistUrl)
        for (const field of WAITLIST_SYSTEM_FIELDS) {
            url.searchParams.set(`hide_${field}`, '1')
        }
        return url.toString()
    } catch {
        return waitlistUrl
    }
}

// The bridge preserves the root but owns its redirect query. Browsers carry this
// display-only choice across that redirect when the root has a different default.
function marketFragment(slug, market) {
    if (market !== 'cn' && market !== 'global') return ''
    return market === preferredInstallMarket(null, slug) ? '' : '#choice=' + market
}

/**
 * Continue a server-issued legacy Smart Link root through the backend's
 * compatibility bridge. Direct website UTM and market parameters are not a
 * canonical root and must fall back to the public destination instead of
 * presenting a browser-generated click id as server-owned identity.
 *
 * @param {'google'|'apple'|'apk'|'waitlist'|'testflight_app'|'testflight_beta'} store
 * @param {string} placement - button location identifier
 * @returns {string|null} full URL or null without canonical legacy context
 */
export function buildContinueUrl(store, placement, selectedMarket) {
    const state = getAttributionState()
    const legacyRoot = getCanonicalLegacyRoot(state)
    if (!legacyRoot) return null

    const qs = new URLSearchParams()
    qs.set('store', store)
    if (placement) qs.set('placement', placement)
    qs.set('landing_url', window.location.origin + window.location.pathname)

    for (const key of ATTRIBUTION_FIELDS) {
        if (key === 'slug') continue
        if (state[key]) qs.set(key, state[key])
    }
    qs.set('slug', legacyRoot.slug)
    if (!qs.has('traffic_purpose')) qs.set('traffic_purpose', getTrafficPurpose())

    return `${config.attribution.continueBase}/r/${encodeURIComponent(legacyRoot.slug)}/continue?${qs.toString()}${marketFragment(legacyRoot.slug, selectedMarket)}`
}

function publicInstallSlug(state, selectedMarket) {
    if (state?.slug && ATTRIBUTION_SLUG_RE.test(state.slug)) {
        const regionalRoot = Object.hasOwn(config.attribution.legacySlugMarkets, state.slug)
        if (getCanonicalLegacyRoot(state) || (!regionalRoot && state.slug !== config.attribution.defaultSlug)) return state.slug
    }
    if (selectedMarket === 'cn' || selectedMarket === 'global') {
        return Object.keys(config.attribution.legacySlugMarkets).find(slug => config.attribution.legacySlugMarkets[slug] === selectedMarket)
            || config.attribution.defaultSlug
    }
    return config.attribution.defaultSlug
}

/**
 * Route the public homepage's APK action through a server-owned install root.
 * The install page then reads the verified runtime catalog and exposes the
 * current APK metadata; the homepage never owns a mutable package URL.
 */
export function buildVerifiedApkEntryUrl(placement) {
    const state = getAttributionState()

    // A canonical legacy root can continue without creating a second click.
    if (getCanonicalLegacyRoot(state)) {
        return buildContinueUrl('apk', placement, 'cn')
    }

    const qs = new URLSearchParams()
    appendValidWebsiteEntryFields(qs, state)
    if (!qs.has('utm_source')) qs.set('utm_source', 'official_website')
    if (!qs.has('utm_medium')) qs.set('utm_medium', 'owned')
    if (!qs.has('utm_campaign')) qs.set('utm_campaign', 'android_download')
    if (placement && !qs.has('utm_content')) qs.set('utm_content', placement)
    if (!qs.has('platform')) qs.set('platform', 'website')

    const slug = publicInstallSlug(state, 'cn')
    return `${config.attribution.continueBase}/r/${encodeURIComponent(slug)}?${qs.toString()}${marketFragment(slug, 'cn')}`
}

/**
 * Build the generic website install entry used by navigation-level CTAs.
 *
 * The overseas catalog is the default for every platform. An explicit market
 * also works across devices via QR. The server creates or reuses the legacy
 * click root and then hands the visitor to the authoritative /install flow.
 * A bare /install URL is intentionally not used because it has no signed or
 * legacy attribution context and must fall back to missing-state recovery.
 */
export function buildInstallEntryUrl(placement, selectedMarket = 'global', state = getAttributionState()) {
    const slug = publicInstallSlug(state, selectedMarket)

    const qs = new URLSearchParams()
    appendValidWebsiteEntryFields(qs, state)

    // Reuse only a server-issued legacy root. Browser-generated click ids do
    // not prove a canonical root and must not be forwarded as if they did.
    const legacyRoot = getCanonicalLegacyRoot(state)
    if (legacyRoot) {
        qs.set('click_id', legacyRoot.clickId)
    }

    if (!qs.has('utm_source')) qs.set('utm_source', 'official_website')
    if (!qs.has('utm_medium')) qs.set('utm_medium', 'owned')
    if (!qs.has('utm_campaign')) qs.set('utm_campaign', 'app_download')
    if (placement && !qs.has('utm_content')) qs.set('utm_content', placement)
    if (!qs.has('platform')) qs.set('platform', 'website')

    return `${config.attribution.continueBase}/r/${encodeURIComponent(slug)}?${qs.toString()}${marketFragment(slug, selectedMarket)}`
}
