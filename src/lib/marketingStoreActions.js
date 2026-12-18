export const MARKETING_ACTION_KEYS = Object.freeze({
    APPLE_STORE: 'open_apple_store',
    GOOGLE_PLAY: 'open_google_play',
    VERIFIED_APK: 'open_verified_apk',
    EXPAND_TESTFLIGHT: 'expand_testflight',
    TESTFLIGHT_APP: 'open_testflight_app',
    TESTFLIGHT_BETA: 'open_testflight_beta',
    WECHAT_GUIDE: 'show_wechat_guide',
    INSTALL_DOCUMENTATION: 'open_install_documentation',
})

export const MARKETING_CTA_TARGETS = Object.freeze({
    [MARKETING_ACTION_KEYS.APPLE_STORE]: 'apple_app_store',
    [MARKETING_ACTION_KEYS.GOOGLE_PLAY]: 'google_play',
    [MARKETING_ACTION_KEYS.VERIFIED_APK]: 'apk',
    [MARKETING_ACTION_KEYS.TESTFLIGHT_APP]: 'testflight_app',
    [MARKETING_ACTION_KEYS.TESTFLIGHT_BETA]: 'testflight_beta',
    [MARKETING_ACTION_KEYS.WECHAT_GUIDE]: 'wechat_guide',
    [MARKETING_ACTION_KEYS.INSTALL_DOCUMENTATION]: 'install_documentation',
})

export const TESTFLIGHT_EXPANSION_SESSION_KEY = 'luta-testflight-expansion-v1'

function defaultSessionStorage() {
    try {
        return globalThis.sessionStorage || null
    } catch {
        return null
    }
}

const downloadMarketKey = 'luta-download-market'

export function readWebsiteDownloadMarket(storage = defaultSessionStorage()) {
    try {
        return storage?.getItem(downloadMarketKey) === 'cn' ? 'cn' : 'global'
    } catch {
        return 'global'
    }
}

export function saveWebsiteDownloadMarket(value, storage = defaultSessionStorage()) {
    try { storage?.setItem(downloadMarketKey, value) } catch { /* The open page retains the choice. */ }
}

export function readTestflightExpansion(pathname, storage = defaultSessionStorage()) {
    if (!storage || typeof pathname !== 'string') return false
    try {
        const saved = JSON.parse(storage.getItem(TESTFLIGHT_EXPANSION_SESSION_KEY) || 'null')
        return saved?.pathname === pathname && saved?.expanded === true
    } catch {
        return false
    }
}

export function persistTestflightExpansion(
    pathname,
    expanded,
    storage = defaultSessionStorage(),
) {
    if (!storage || typeof pathname !== 'string') return
    try {
        storage.setItem(TESTFLIGHT_EXPANSION_SESSION_KEY, JSON.stringify({
            pathname,
            expanded: expanded === true,
        }))
    } catch {
        // Presentation continuity is optional when private storage is unavailable.
    }
}

export function resolveMarketingDevice(device) {
    if (device?.isHarmonyOSNext) return 'harmonyos_next'
    if (device?.isIOS) return 'ios'
    if (device?.isAndroid) return 'android'
    if (device?.isHarmonyOS) return 'harmonyos'
    return 'desktop'
}

export function hasExplicitTestflightParam(search = '') {
    try {
        const values = new URLSearchParams(search).getAll('testflight')
        return values.length === 1 && values[0] === '1'
    } catch {
        return false
    }
}

export function buildTestflightExpansionUrl(href, expanded) {
    try {
        const url = new URL(href, 'https://lutaai.com')
        if (expanded) url.searchParams.set('testflight', '1')
        else url.searchParams.delete('testflight')
        return `${url.pathname}${url.search}${url.hash}`
    } catch {
        return href
    }
}

function actionState({
    locale,
    market,
    device,
    channel,
    status = 'ready',
    placement,
    actionKey,
}) {
    return Object.freeze({
        locale,
        market,
        device,
        channel,
        status,
        placement,
        actionKey,
    })
}

function iosActions(context, { testflightExpanded }) {
    if (context.market === 'global') {
        return [actionState({
            ...context,
            channel: 'apple_app_store',
            actionKey: MARKETING_ACTION_KEYS.APPLE_STORE,
        })]
    }

    const actions = [
        actionState({
            ...context,
            channel: 'apple_app_store',
            actionKey: MARKETING_ACTION_KEYS.APPLE_STORE,
        }),
    ]

    if (context.market !== 'cn') return actions

    actions.push(actionState({
        ...context,
        channel: 'testflight',
        actionKey: MARKETING_ACTION_KEYS.EXPAND_TESTFLIGHT,
    }))

    if (testflightExpanded) {
        actions.push(
            actionState({
                ...context,
                channel: 'testflight',
                actionKey: MARKETING_ACTION_KEYS.TESTFLIGHT_APP,
            }),
            actionState({
                ...context,
                channel: 'testflight',
                actionKey: MARKETING_ACTION_KEYS.TESTFLIGHT_BETA,
            }),
        )
    }

    return actions
}

function androidActions(context, { apkAvailable }) {
    if (context.market === 'global') {
        return [actionState({
            ...context,
            channel: 'google_play',
            actionKey: MARKETING_ACTION_KEYS.GOOGLE_PLAY,
        })]
    }

    return [actionState({
        ...context,
        channel: 'apk',
        status: apkAvailable ? 'ready' : 'disabled',
        actionKey: MARKETING_ACTION_KEYS.VERIFIED_APK,
    })]
}

/**
 * Resolve visible marketing actions without creating or exposing a destination
 * URL. Locale selects copy only; the caller supplies the resolved store market.
 */
export function getMarketingStoreActionStates({
    locale,
    market,
    device,
    placement,
    isWeChat = false,
    desktopTab = 'ios',
    testflightExpanded = false,
    apkAvailable = true,
}) {
    const context = { locale, market, device, placement }

    if (device === 'harmonyos_next') {
        return [actionState({
            ...context,
            channel: 'web_recovery',
            status: 'recovery',
            actionKey: MARKETING_ACTION_KEYS.INSTALL_DOCUMENTATION,
        })]
    }

    if (isWeChat && ['android', 'harmonyos'].includes(device)) {
        return [actionState({
            ...context,
            channel: 'browser_handoff',
            status: 'recovery',
            actionKey: MARKETING_ACTION_KEYS.WECHAT_GUIDE,
        })]
    }

    if (device === 'ios') {
        return iosActions(context, { testflightExpanded })
    }

    if (['android', 'harmonyos'].includes(device)) {
        return androidActions(context, { apkAvailable })
    }

    if (desktopTab === 'android') {
        return androidActions(context, { apkAvailable })
    }

    return iosActions(context, { testflightExpanded })
}

export function resolvePrimaryMarketingAction(states = []) {
    const readyAction = states.find(state => (
        state.status === 'ready'
        && state.actionKey !== MARKETING_ACTION_KEYS.EXPAND_TESTFLIGHT
    ))
    if (readyAction) return readyAction

    return states.find(state => (
        state.status === 'recovery'
        && !String(state.actionKey).startsWith('smart_link_retry:')
    )) || null
}
