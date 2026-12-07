import { useState } from 'react'
import { readWebsiteDownloadMarket, saveWebsiteDownloadMarket } from '../lib/marketingStoreActions.js'

export function useWebsiteDownloadRegion({ controller, usesHomepageSurface }) {
  const [manualMarket, setManualMarket] = useState(readWebsiteDownloadMarket)

  function selectMarket(value) {
    if (usesHomepageSurface || (value !== 'cn' && value !== 'global')) return
    setManualMarket(value)
    saveWebsiteDownloadMarket(value)
  }

  return {
    market: usesHomepageSurface ? controller.preferredMarket : manualMarket,
    canSelect: !usesHomepageSurface,
    selectMarket,
  }
}
