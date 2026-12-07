import { useCallback, useEffect, useState } from 'react'
import { resolveRouteContext } from '../lib/attributionState.js'
import { detectDevice, fetchNetworkStoreMarket } from '../lib/deviceDetection.js'
import { resolveHandoffMarket } from '../lib/mobileAppHandoff.js'

const preferenceKey = 'luta-download-market'

function savedMarket() {
  try {
    const value = window.sessionStorage.getItem(preferenceKey)
    return value === 'cn' || value === 'global' ? value : null
  } catch {
    return null
  }
}

export function useWebsiteDownloadRegion({ entry, controller, usesHomepageSurface }) {
  const route = resolveRouteContext(false)
  const routeMarket = route.source === 'heuristic' ? null : route.market
  const linkMarket = usesHomepageSurface ? resolveHandoffMarket({
    entryChoice: controller.selectedRegion || entry?.choice,
    campaignTargetMarket: controller.installContext?.campaignTargetMarket,
    recommendedRegion: controller.installContext?.recommendedRegion,
    defaultMarket: routeMarket,
  }) : routeMarket
  const [manualMarket, setManualMarket] = useState(savedMarket)
  // undefined means no answer yet; null means the public endpoint could not identify the network.
  const [networkMarket, setNetworkMarket] = useState(undefined)
  const [requested, setRequested] = useState(() => detectDevice().isMobile)
  const prepare = useCallback(() => setRequested(true), [])
  const resolved = linkMarket || manualMarket || networkMarket
  const fetchNeeded = requested && !linkMarket && !manualMarket && networkMarket === undefined
    && (!usesHomepageSurface || controller.loadStatus === 'ready')

  useEffect(() => {
    if (!fetchNeeded) return
    let active = true
    const request = new AbortController()
    const timeout = window.setTimeout(() => request.abort(), 2000)
    fetchNetworkStoreMarket(request.signal).then(market => {
      window.clearTimeout(timeout)
      if (active) setNetworkMarket(market)
    })
    return () => {
      active = false
      window.clearTimeout(timeout)
      request.abort()
    }
  }, [fetchNeeded])

  function selectMarket(value) {
    if (linkMarket || (value !== 'cn' && value !== 'global')) return
    setManualMarket(value)
    try { window.sessionStorage.setItem(preferenceKey, value) } catch { /* The current page still remembers. */ }
  }

  return {
    market: resolved || 'global',
    confirmed: Boolean(resolved),
    pending: !resolved && networkMarket === undefined,
    canSelect: !usesHomepageSurface && !linkMarket,
    prepare,
    selectMarket,
  }
}
