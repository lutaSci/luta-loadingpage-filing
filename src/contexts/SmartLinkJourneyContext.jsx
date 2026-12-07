import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { config } from '../config/index.js'
import { useInstallJourneyController } from '../hooks/useInstallJourneyController.js'
import { trackWebsitePageView } from '../lib/analytics.js'
import { legacyHandoffReturn, readHandoff } from '../lib/mobileAppHandoff.js'
import { isMarketingPath } from '../lib/marketingLocales.js'
import {
    captureSmartLinkEntry,
    clearSmartLinkEntrySession,
    hasSmartLinkBearer,
    parseSmartLinkEntry,
    persistSmartLinkEntry,
    resolveSmartLinkCleanupLocation,
    updateSmartLinkEntryChoice,
} from '../lib/smartLinkEntry.js'

const SmartLinkJourneyContext = createContext(null)

function safelyCaptureEntry(search, hash, website) {
    try {
        // A malformed inbound bearer must fail closed instead of silently
        // resuming a different journey from session storage.
        if (hasSmartLinkBearer(search)) {
            const inbound = parseSmartLinkEntry(search, hash, { website })
            if (!inbound) clearSmartLinkEntrySession()
            return inbound ? persistSmartLinkEntry(inbound) : null
        }
        return captureSmartLinkEntry({ search, hash })
    } catch {
        return null
    }
}

function WebsiteAnalyticsObserver({ controller, entry, usesHomepageSurface }) {
    const location = useLocation()

    useEffect(() => {
        if (hasSmartLinkBearer(location.search)) return undefined

        const isInstallJourney = Boolean(
            entry && (location.pathname === '/install' || usesHomepageSurface),
        )
        if (
            isInstallJourney
            && (controller.loadStatus === 'idle' || controller.loadStatus === 'loading')
        ) return undefined

        // Allow route metadata effects to settle before reading document.title.
        // The analytics module deduplicates consecutive views of the same path.
        const timeoutId = window.setTimeout(() => {
            trackWebsitePageView({
                page_path: location.pathname,
                ...(isInstallJourney ? {
                    click_id: controller.installContext?.clickId,
                    entry_type: 'shortlink',
                    link_id: controller.installContext?.linkId,
                    route_market: controller.installContext?.campaignTargetMarket || 'unknown',
                    route_market_source: 'smart_link_context',
                    traffic_purpose: controller.installContext?.trafficPurpose || 'unknown',
                } : {}),
            })
        }, 0)
        return () => window.clearTimeout(timeoutId)
    }, [
        controller.installContext,
        controller.loadStatus,
        entry,
        location.pathname,
        location.search,
        usesHomepageSurface,
    ])

    return null
}

export function SmartLinkJourneyProvider({ children }) {
    const location = useLocation()
    const navigate = useNavigate()
    const [legacyReturn] = useState(() => {
        if (!config.mobileHandoff.enabled) return null
        try {
            return legacyHandoffReturn({
                search: window.location.search, pathname: window.location.pathname,
                record: readHandoff(window.sessionStorage),
                navigationType: performance.getEntriesByType('navigation')[0]?.type,
            })
        } catch { return null }
    })
    // Preserve the bounded fallback signal before URL cleanup or a lazy page
    // can suspend. Never retain the raw inbound URL in the handoff component.
    const [handoffReturned, setHandoffReturned] = useState(() => (
        new URLSearchParams(window.location.search).get('app_handoff') === 'returned' || Boolean(legacyReturn)
    ))
    useEffect(() => {
        if (new URLSearchParams(location.search).get('app_handoff') === 'returned') {
            setHandoffReturned(true)
        }
    }, [location.search])
    const homepageSurfaceEnabled = config.smartLink.homepageSurfaceEnabled
    const websiteEntry = homepageSurfaceEnabled && isMarketingPath(location.pathname)
    const entryEligiblePath = location.pathname === '/install' || websiteEntry
    const [entry, setEntry] = useState(() => (
        entryEligiblePath
            ? safelyCaptureEntry(window.location.search, window.location.hash, websiteEntry)
            : null
    ))

    useEffect(() => {
        if (!entryEligiblePath) return
        const nextEntry = safelyCaptureEntry(location.search, location.hash, websiteEntry)
        setEntry(previous => (
            previous?.mode === nextEntry?.mode
            && previous?.stateToken === nextEntry?.stateToken
            && previous?.legacyEntry?.legacySlug === nextEntry?.legacyEntry?.legacySlug
            && previous?.legacyEntry?.clickId === nextEntry?.legacyEntry?.clickId
            && previous?.choice === nextEntry?.choice
                ? previous : nextEntry
        ))
    }, [entryEligiblePath, websiteEntry, location.hash, location.search])

    const usesHomepageSurface = Boolean(
        homepageSurfaceEnabled
        && entry
        && (location.pathname === '/install' || isMarketingPath(location.pathname)),
    )

    useEffect(() => {
        const safeLocation = resolveSmartLinkCleanupLocation({
            pathname: location.pathname,
            search: location.search,
            hash: location.hash || '',
            homepageSurfaceEnabled,
        })
        if (safeLocation) navigate(safeLocation, { replace: true })
        else if (legacyReturn === 'neutral') {
            const params = new URLSearchParams(location.search)
            if (params.get('smart_link_status') === 'invalid_request') {
                params.delete('smart_link_status')
                const search = params.toString()
                navigate(`${location.pathname}${search ? `?${search}` : ''}${location.hash}`, { replace: true })
            }
        }
    }, [
        homepageSurfaceEnabled,
        legacyReturn,
        location.hash,
        location.pathname,
        location.search,
        navigate,
    ])

    const handleChoiceChange = useCallback(choice => {
        if (!entry) return
        updateSmartLinkEntryChoice(entry, choice)
    }, [entry])

    const exitJourney = useCallback(() => {
        clearSmartLinkEntrySession()
        setEntry(null)
        if (location.pathname === '/install') navigate('/', { replace: true })
    }, [location.pathname, navigate])

    const controller = useInstallJourneyController({
        entry,
        missingStateIsTerminal: location.pathname === '/install' && !usesHomepageSurface,
        surface: usesHomepageSurface ? 'official_homepage' : 'install_gate',
        pagePath: usesHomepageSurface ? '/' : '/install',
        onChoiceChange: handleChoiceChange,
        onExitJourney: exitJourney,
    })

    const value = useMemo(() => ({
        controller,
        entry,
        exitJourney,
        homepageSurfaceEnabled,
        handoffReturned,
        neutralHandoffReturn: legacyReturn === 'neutral',
        isSmartLinkEntry: Boolean(entry),
        usesHomepageSurface,
    }), [
        controller,
        entry,
        exitJourney,
        homepageSurfaceEnabled,
        handoffReturned,
        legacyReturn,
        usesHomepageSurface,
    ])

    return (
        <SmartLinkJourneyContext.Provider value={value}>
            <WebsiteAnalyticsObserver
                controller={controller}
                entry={entry}
                usesHomepageSurface={usesHomepageSurface}
            />
            {children}
        </SmartLinkJourneyContext.Provider>
    )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSmartLinkJourney() {
    const value = useContext(SmartLinkJourneyContext)
    if (!value) {
        throw new Error('useSmartLinkJourney must be used within SmartLinkJourneyProvider')
    }
    return value
}
