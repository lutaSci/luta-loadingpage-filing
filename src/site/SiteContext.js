import { createContext, useContext, useSyncExternalStore } from 'react'

const subscribe = () => () => {}
// Use the build-time snapshot only while React is attaching to the existing HTML.
export function useHydrating() {
  return useSyncExternalStore(subscribe, () => false, () => true)
}

export function BrowserOnly({ children }) {
  return useHydrating() ? null : children
}

export const SiteContext = createContext(null)
export function useSite() {
  return useContext(SiteContext)
}

// Supplied per render. Standalone legal pages have no reading routes.
export const ReadingContext = createContext({ readingPages: {} })
export function useReadings() {
  return useContext(ReadingContext)
}
