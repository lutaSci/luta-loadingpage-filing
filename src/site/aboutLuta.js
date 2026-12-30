import { MARKETING_ORIGIN } from '../lib/marketingSeo.js'

export const ABOUT_PATHS = {
  'zh-tw': '/global/zh-tw/about-luta',
  'zh-cn': '/global/zh-cn/about-luta',
}
export const aboutPathFor = locale => ABOUT_PATHS[locale.toLowerCase()]
export const isAboutPath = path => Object.values(ABOUT_PATHS).includes(path.replace(/\/$/, ''))
export const aboutAlternates = ['zh-TW', 'zh-CN', 'x-default'].map(hreflang => ({
  hreflang, href: MARKETING_ORIGIN + aboutPathFor(hreflang === 'x-default' ? 'zh-tw' : hreflang),
}))

export const aboutCopy = {
  'zh-tw': {
    title: '關於汝塔 LUTA｜佛經閱讀與修學輔助工具',
    description: '了解汝塔 LUTA 的佛典閱讀、白話解說、聽經、塔寶 AI、修學計畫與紀錄，以及免費閱讀、付費服務和官方下載方式。',
    intro: '從經文原典出發，讓佛典閱讀、理解與日常修學更容易持續。汝塔 LUTA 提供經典閱讀、AI 輔助理解、修學計畫與修學歷程紀錄。',
    lang: 'zh-TW',
    alternates: aboutAlternates,
    ogLocaleAlternates: ['zh_CN'],
  },
  'zh-cn': {
    title: '关于汝塔 LUTA｜佛经阅读与修学辅助工具',
    description: '了解汝塔 LUTA 的佛典阅读、白话解说、听经、塔宝 AI、修学计划与记录，以及免费阅读、付费服务和官方下载方式。',
    intro: '从经文原典出发，让佛典阅读、理解与日常修学更容易持续。汝塔 LUTA 提供经典阅读、AI 辅助理解、修学计划与修学历程记录。',
    lang: 'zh-CN',
    alternates: aboutAlternates,
    ogLocaleAlternates: ['zh_TW'],
  },
}

export const ABOUT_LAST_UPDATED_ISO = '2026-12-30'
export const ABOUT_LAST_UPDATED_LABEL = {
  'zh-tw': '資料更新：2026年12月30日',
  'zh-cn': '资料更新：2026年12月30日',
}

export const storeUrls = ['https://apps.apple.com/app/id6778084383', 'https://play.google.com/store/apps/details?id=com.luta.reader']

export function aboutSchemaFor(locale) {
  const { title, description, intro, lang } = aboutCopy[locale.toLowerCase()]
  const url = MARKETING_ORIGIN + aboutPathFor(locale)
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': url + '#webpage',
    url, name: title, description, inLanguage: lang, dateModified: ABOUT_LAST_UPDATED_ISO,
    about: {
      '@type': 'SoftwareApplication', '@id': MARKETING_ORIGIN + '/#app',
      name: '汝塔 LUTA', alternateName: 'LUTA', applicationCategory: 'ReferenceApplication',
      operatingSystem: 'iOS, Android', url, description: intro, downloadUrl: storeUrls,
    },
  }
}
