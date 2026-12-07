import { isActiveMarketingLanguage } from './marketingLocales.js'
import chineseLocale from './chineseLocale.js'

const MAINLAND_TIME_ZONES = new Set([
    'asia/shanghai',
    'asia/chongqing',
    'asia/urumqi',
    'asia/harbin',
    'asia/chungking',
    'prc',
])

export function resolvePreferredLanguage({
    explicitLanguage,
    savedLanguage,
    browserLanguages,
    browserLanguage,
    timeZone,
} = {}) {
    if (isActiveMarketingLanguage(explicitLanguage)) return explicitLanguage
    if (isActiveMarketingLanguage(savedLanguage)) return savedLanguage

    const preference = chineseLocale.preferred(browserLanguages) || chineseLocale.preferred(browserLanguage)
    if (preference) return preference === 'zh-tw' ? 'zhTW' : 'zh'
    // Generic Chinese and unsupported languages carry no script preference.
    const isMainland = MAINLAND_TIME_ZONES.has(String(timeZone || '').trim().toLowerCase())
    return isMainland ? 'zh' : 'zhTW'
}

export function saveLanguagePreference(language) {
    if (!isActiveMarketingLanguage(language)) return
    try { localStorage.setItem('preferred-language', language) } catch { /* Storage is optional. */ }
    try {
        document.cookie = 'luta_language=' + (language === 'zhTW' ? 'zh-tw' : 'zh-cn') + '; Path=/; Max-Age=31536000; SameSite=Lax'
    } catch { /* The explicit locale URL also works without cookies. */ }
}
