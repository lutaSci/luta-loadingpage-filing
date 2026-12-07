import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'

import MarketingHero from '../components/marketing/MarketingHero.jsx'
import PageShell from '../components/marketing/PageShell.jsx'
import PrincipleBand from '../components/marketing/PrincipleBand.jsx'
import ProductStory from '../components/marketing/ProductStory.jsx'
import SmartLinkStoreActionGroup from '../components/marketing/SmartLinkStoreActionGroup.jsx'
import StoreActionGroup from '../components/marketing/StoreActionGroup.jsx'
import { useStoreActionAdapter } from '../components/marketing/useStoreActionAdapter.js'
import { useSmartLinkStoreActionAdapter } from '../components/marketing/useSmartLinkStoreActionAdapter.js'
import { getMarketingContent } from '../content/marketingLanding.js'
import { config } from '../config/index.js'
import { useLanguage } from '../contexts/LanguageContext.jsx'
import { useSmartLinkJourney } from '../contexts/SmartLinkJourneyContext.jsx'
import { buildInstallEntryUrl, getTrafficPurpose } from '../lib/attributionState.js'
import { detectDevice } from '../lib/deviceDetection.js'
import { resolveHandoffMarket, resolveMobileHandoff } from '../lib/mobileAppHandoff.js'
import { resolveInstallPlatformPresentation } from '../lib/installFlow.js'
import {
    hasExplicitTestflightParam,
    readWebsiteDownloadMarket,
    persistTestflightExpansion,
    readTestflightExpansion,
    resolveMarketingDevice,
} from '../lib/marketingStoreActions.js'
import {
    marketingCtaExperimentProperties,
    resolveMarketingCtaCopyExperiment,
} from '../lib/marketingCtaExperiment.js'
import { applyMarketingMetadata } from '../lib/marketingSeo.js'
import { explicitPageLanguage } from '../lib/pageLocale.js'
import '../components/marketing/marketing.css'

function LineTitle({ lines }) {
    return lines.map(line => <span key={line}>{line}</span>)
}

function getInitialStorePlatform() {
    const device = resolveMarketingDevice(detectDevice())
    return resolveInstallPlatformPresentation(device)
}

function WhyLuta({ content }) {
    const journeyTargets = ['#product-capabilities', '#product-practice', '#product-history']

    return (
        <section className="luta-marketing-why" id="why-luta" data-marketing-reveal>
            <div className="luta-marketing-container luta-marketing-why-layout">
                <h2><LineTitle lines={content.title} /></h2>
                <div className="luta-marketing-why-detail">
                    <p>
                        <span className="luta-marketing-desktop-copy">{content.description}</span>
                        <span className="luta-marketing-mobile-copy">{content.mobileDescription}</span>
                    </p>
                    <ol className="luta-marketing-journey" aria-label={content.journeyLabel}>
                        {content.journey.map((item, index) => (
                            <li key={item}>
                                <a href={journeyTargets[index]}>
                                    <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                                    <strong>{item}</strong>
                                </a>
                            </li>
                        ))}
                    </ol>
                </div>
            </div>
        </section>
    )
}

function FinalCallToAction({ content, adapter, storeActions }) {
    return (
        <section className="luta-marketing-final-cta" data-marketing-reveal>
            <div className="luta-marketing-container luta-marketing-final-layout">
                <div>
                    <h2 className="luta-marketing-desktop-copy">{content.finalCta.title}</h2>
                    <h2 className="luta-marketing-mobile-copy">
                        <LineTitle lines={content.finalCta.mobileTitle} />
                    </h2>
                    <p>{content.finalCta.description}</p>
                </div>
                {storeActions || (
                    <StoreActionGroup
                        content={content.store}
                        adapter={adapter}
                    />
                )}
            </div>
        </section>
    )
}

export default function MarketingLanding({ locale }) {
    const { pathname, search } = useLocation()
    const content = getMarketingContent(locale)
    const { controller, entry, usesHomepageSurface } = useSmartLinkJourney()
    const trafficPurpose = usesHomepageSurface
        ? controller.installContext?.trafficPurpose || 'unknown'
        : getTrafficPurpose()
    const mobileHandoffEligible = resolveMobileHandoff({
        enabled: config.mobileHandoff.enabled, pathname: window.location.pathname,
        market: resolveHandoffMarket({
            entryChoice: entry?.choice,
            campaignTargetMarket: usesHomepageSurface ? controller.installContext?.campaignTargetMarket : null,
            recommendedRegion: usesHomepageSurface ? controller.installContext?.recommendedRegion : null,
            defaultMarket: controller.preferredMarket,
        }),
        userAgent: navigator.userAgent,
        hasEntry: Boolean(entry),
        loadStatus: controller.loadStatus,
    }).eligible
    const ctaExperiment = useMemo(
        () => resolveMarketingCtaCopyExperiment({ trafficPurpose, mobileHandoffEligible }),
        [trafficPurpose, mobileHandoffEligible],
    )
    const heroAnalyticsContext = useMemo(
        () => marketingCtaExperimentProperties(ctaExperiment),
        [ctaExperiment],
    )
    const heroValueCtaCopy = ctaExperiment.useValueCopy
        ? content.hero.primaryCta
        : undefined
    const headerDownloadMarket = readWebsiteDownloadMarket()
    const headerInstallHref = usesHomepageSurface
        ? '#download-options'
        : buildInstallEntryUrl('marketing_header', headerDownloadMarket)
    const { changeLanguage } = useLanguage()
    const [desktopTab, setDesktopTab] = useState(getInitialStorePlatform)
    const [testflightExpanded, setTestflightExpanded] = useState(
        () => typeof window !== 'undefined'
            && (
                hasExplicitTestflightParam(window.location.search)
                || readTestflightExpansion(window.location.pathname)
            ),
    )
    const headerDirectStore = useStoreActionAdapter({
        locale: content.locale,
        placement: 'marketing_header',
        desktopTab,
        onDesktopTabChange: setDesktopTab,
        testflightExpanded,
        onTestflightExpandedChange: setTestflightExpanded,
    })
    const heroStore = useStoreActionAdapter({
        analyticsContext: heroAnalyticsContext,
        locale: content.locale,
        placement: 'marketing_hero',
        desktopTab,
        onDesktopTabChange: setDesktopTab,
        testflightExpanded,
        onTestflightExpandedChange: setTestflightExpanded,
    })
    const finalStore = useStoreActionAdapter({
        locale: content.locale,
        placement: 'marketing_final',
        desktopTab,
        onDesktopTabChange: setDesktopTab,
        testflightExpanded,
        onTestflightExpandedChange: setTestflightExpanded,
    })
    const headerSmartLinkStore = useSmartLinkStoreActionAdapter({
        controller,
        locale: content.locale,
        placement: 'marketing_header',
    })
    const heroSmartLinkStore = useSmartLinkStoreActionAdapter({
        analyticsContext: heroAnalyticsContext,
        controller,
        locale: content.locale,
        placement: 'marketing_hero',
    })
    const finalSmartLinkStore = useSmartLinkStoreActionAdapter({
        controller,
        locale: content.locale,
        placement: 'marketing_final',
    })
    const headerStore = usesHomepageSurface ? headerSmartLinkStore : headerDirectStore

    const handleHeaderInstall = (event) => {
        if (!headerStore.primaryAction) return
        event.preventDefault()
        headerStore.activatePrimary()
    }

    useEffect(() => {
        persistTestflightExpansion(window.location.pathname, testflightExpanded)
    }, [testflightExpanded])

    useEffect(() => {
        changeLanguage(content.languageKey, { persist: Boolean(explicitPageLanguage(pathname, search)) })
    }, [changeLanguage, content.languageKey, pathname, search])

    useEffect(() => {
        const previousScrollBehavior = document.documentElement.style.scrollBehavior

        applyMarketingMetadata(content)
        document.documentElement.style.scrollBehavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth'
        return () => {
            document.documentElement.style.scrollBehavior = previousScrollBehavior
        }
    }, [content])

    const heroSmartLinkActions = usesHomepageSurface ? (
        <SmartLinkStoreActionGroup
            adapter={heroSmartLinkStore}
            anchorId="download-options"
            content={content}
            controller={controller}
            showSupport={false}
            valueCtaCopy={heroValueCtaCopy}
        />
    ) : null
    const floatingActions = usesHomepageSurface ? (
        <SmartLinkStoreActionGroup
            adapter={heroSmartLinkStore}
            content={content}
            controller={controller}
            showSupport={false}
            presentation="persistent-mobile"
            valueCtaCopy={heroValueCtaCopy}
        />
    ) : (
        <StoreActionGroup
            content={content.store}
            adapter={heroStore}
            showSupport={false}
            presentation="persistent-mobile"
            valueCtaCopy={heroValueCtaCopy}
        />
    )
    const finalSmartLinkActions = usesHomepageSurface ? (
        <SmartLinkStoreActionGroup
            adapter={finalSmartLinkStore}
            content={content}
            controller={controller}
        />
    ) : null

    return (
        <MarketingLandingView
            content={content}
            headerInstallHref={headerInstallHref}
            handleHeaderInstall={handleHeaderInstall}
            onSupport={finalStore.openSupport}
            floatingActions={floatingActions}
            heroStore={heroStore}
            heroSmartLinkActions={heroSmartLinkActions}
            heroValueCtaCopy={heroValueCtaCopy}
            finalStore={finalStore}
            finalSmartLinkActions={finalSmartLinkActions}
        />
    )
}

// The static response and the interactive page share their content and layout.
// Only device-specific store controls and session recovery need the browser.
export function MarketingLandingView({
    content, headerInstallHref, handleHeaderInstall, onSupport, floatingActions,
    heroStore, heroSmartLinkActions, heroValueCtaCopy, finalStore, finalSmartLinkActions,
    showRecovery = true,
}) {
    return (
        <PageShell
            content={content}
            headerInstallHref={headerInstallHref}
            onHeaderInstall={handleHeaderInstall}
            onSupport={onSupport}
            showRecovery={showRecovery}
            floatingActions={floatingActions}
        >
            <MarketingHero
                content={content}
                storeAdapter={heroStore}
                storeActions={heroSmartLinkActions}
                valueCtaCopy={heroValueCtaCopy}
            />
            <WhyLuta content={content.why} />
            {content.stories.map(story => <ProductStory key={story.id} story={story} />)}
            <PrincipleBand content={content.principles} />
            <FinalCallToAction
                content={content}
                adapter={finalStore}
                storeActions={finalSmartLinkActions}
            />
        </PageShell>
    )
}
