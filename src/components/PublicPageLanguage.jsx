import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext.jsx'
import { explicitPageLanguage } from '../lib/pageLocale.js'
import { isMarketingPath } from '../lib/marketingLocales.js'

export function PublicPageLanguage() {
  const { pathname, search } = useLocation()
  const { changeLanguage } = useLanguage()
  useEffect(() => {
    if (isMarketingPath(pathname)) return
    const language = explicitPageLanguage(pathname, search)
    if (language) changeLanguage(language, { persist: false })
  }, [pathname, search, changeLanguage])
  return null
}

export function PageLoading() {
  const { currentLanguage } = useLanguage()
  return <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-center text-slate-700" role="status">{currentLanguage === 'zhTW' ? '正在準備頁面…' : '正在准备页面…'}</div>
}
