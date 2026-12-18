import { useCallback, useMemo, useRef } from 'react'

import { config } from '../../config/index.js'
import { trackWebsiteEvent } from '../../lib/analytics.js'
import { getInstallChoicePresentation } from '../../lib/installPresentation.js'
import { resolvePrimaryMarketingAction } from '../../lib/marketingStoreActions.js'

function openExternal(url) {
    if (!url) return
    window.open(url, '_blank', 'noopener,noreferrer')
}

const EMPTY_ANALYTICS_CONTEXT = Object.freeze({})

export function useSmartLinkStoreActionAdapter({
    controller,
    locale,
    placement,
    analyticsContext = EMPTY_ANALYTICS_CONTEXT,
}) {
    const viewedOptions = useRef(new Set())

    const states = useMemo(() => {
        if (controller.loadStatus === 'loading') {
            return [{
                actionKey: `smart_link_loading:${placement}`,
                channel: 'web',
                copy: {
                    label: controller.copy.loading,
                    description: controller.copy.pageDescription,
                },
                device: controller.displayOs,
                locale,
                market: controller.installContext?.campaignTargetMarket || 'unknown',
                placement,
                status: 'loading',
            }]
        }

        if (controller.isTerminalState) {
            return [{
                actionKey: `smart_link_retry:${placement}`,
                channel: 'web_recovery',
                copy: {
                    label: controller.copy.retry,
                    description: controller.copy.terminalDescription,
                },
                device: controller.displayOs,
                locale,
                market: controller.installContext?.campaignTargetMarket || 'unknown',
                placement,
                status: controller.hasEntry ? 'recovery' : 'disabled',
            }]
        }

        return controller.directChoices.map(choice => {
            const presentation = getInstallChoicePresentation(
                controller.copy,
                choice,
                controller.locale,
            )
            return {
                actionKey: `smart_link_option:${choice.option.optionId}`,
                channel: choice.option.channel,
                choice,
                copy: {
                    label: presentation.title,
                    description: choice.option.routeAvailable === false
                        ? controller.copy.channelTemporarilyUnavailable
                        : presentation.subtitle,
                },
                device: controller.displayOs,
                iconKey: presentation.iconKey,
                locale,
                market: choice.region || 'unknown',
                optionId: choice.option.optionId,
                placement,
                status: controller.busyOptionId === choice.option.optionId
                    ? 'loading'
                    : choice.option.routeAvailable === false
                        ? 'recovery'
                        : 'ready',
            }
        })
    }, [controller, locale, placement])

    const recordVisibleOption = useCallback((state, seen = viewedOptions.current) => {
        if (!state.optionId) return
        const signature = `${state.locale}:${state.market}:${state.placement}:smart:${state.optionId}`
        if (seen.has(signature)) return
        seen.add(signature)
        trackWebsiteEvent('website_download_option_viewed', {
            ...analyticsContext,
            click_id: controller.installContext?.clickId,
            cta_target: state.channel,
            entry_type: 'shortlink',
            link_id: controller.installContext?.linkId,
            locale: state.locale,
            option_id: state.optionId,
            placement: state.placement,
            route_market: state.market,
            route_market_source: 'smart_link_context',
            traffic_purpose: controller.installContext?.trafficPurpose || 'unknown',
        })
    }, [analyticsContext, controller.installContext])

    const activate = useCallback(actionKey => {
        const state = states.find(candidate => candidate.actionKey === actionKey)
        if (!state || ['disabled', 'loading'].includes(state.status)) return
        if (actionKey.startsWith('smart_link_retry:')) {
            controller.reloadOptions()
            return
        }
        if (!state.choice) return
        trackWebsiteEvent('website_download_cta_clicked', {
            ...analyticsContext,
            click_id: controller.installContext?.clickId,
            cta_target: state.channel,
            entry_type: 'shortlink',
            link_id: controller.installContext?.linkId,
            locale,
            option_id: state.optionId,
            placement,
            route_market: state.market,
            route_market_source: 'smart_link_context',
            traffic_purpose: controller.installContext?.trafficPurpose || 'unknown',
        })
        controller.selectChoice(state.choice)
    }, [analyticsContext, controller, locale, placement, states])

    const primaryAction = useMemo(
        // Keep the selected button in place during handoff. Promoting a ready
        // alternative would expose a market the visitor never expanded.
        () => states.find(state => state.optionId && state.optionId === controller.busyOptionId)
            ?? resolvePrimaryMarketingAction(states),
        [states, controller.busyOptionId],
    )

    const activatePrimary = useCallback(() => {
        if (!primaryAction) return false
        activate(primaryAction.actionKey)
        return true
    }, [activate, primaryAction])

    const openSupport = useCallback(() => {
        trackWebsiteEvent('website_download_cta_clicked', {
            click_id: controller.installContext?.clickId,
            cta_target: 'install_documentation',
            entry_type: 'shortlink',
            link_id: controller.installContext?.linkId,
            locale,
            placement: `${placement}_help`,
            route_market: controller.installContext?.campaignTargetMarket || 'unknown',
            route_market_source: 'smart_link_context',
            traffic_purpose: controller.installContext?.trafficPurpose || 'unknown',
        })
        openExternal(config.downloads.installDoc)
    }, [controller.installContext, locale, placement])

    return {
        activate,
        activatePrimary,
        changeDesktopTab: controller.switchPlatform,
        closeTestflightConfirm: () => {},
        closeWechatGuide: () => {},
        confirmTestflightApp: () => {},
        desktopTab: controller.activePlatform,
        device: controller.deviceOs,
        isDesktop: controller.deviceOs === 'desktop',
        market: controller.installContext?.campaignTargetMarket || 'unknown',
        openSupport,
        platformSelectable: controller.platformSelectable,
        primaryAction,
        recordVisibleOption,
        selectedPlatform: controller.activePlatform,
        states,
        testflightConfirmVisible: false,
        testflightExpanded: false,
        wechatGuideVisible: false,
    }
}
