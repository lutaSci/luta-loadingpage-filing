import scriptureText from './heart-sutra.json' with { type: 'json' }
import media from './heart-sutra-media.json' with { type: 'json' }
import { MARKETING_ORIGIN } from '../lib/marketingSeo.js'

export const libraryPath = '/global/zh-tw/sutras'
export const tabaoEntry = 'https://link.lutaai.com/l/lnk_ea1a0923382db2d7c3f51b08'
export const sutra = {
  ...scriptureText,
  locale: 'zh-tw',
  path: libraryPath + '/heart-sutra',
  alternateName: '心經',
  translatorName: '玄奘',
  volumeLabel: '大正藏第八冊',
  teiId: 'T08n0251',
  catalogUUID: media.id === scriptureText.id ? media.catalogUUID : null,
  titleLine: '0848c05',
  resources:
    media.id === scriptureText.id && media.cbetaSha256 === scriptureText.sourceSha256 ? media : null,
  introduction: '《心經》從「觀自在菩薩」起，正文共七段，可免費讀原文、逐段對照白話，或聽約一分半鐘的朗讀。兩篇序文收在正文後。',
  topics: [
    ['five-aggregates', '五蘊指什麼？'],
    ['verse-source', '「色即是空」出自哪裡？'],
  ],
  editionDetails: 'editions',
  seo: {
    title: '心經全文、白話與朗讀｜玄奘譯《般若波羅蜜多心經》｜汝塔',
    description:
      '免費閱讀唐玄奘譯《般若波羅蜜多心經》全文，逐段看白話、聽朗讀、切換繁簡。點選經句可核對 CBETA T0251 行號，進度儲存在這個瀏覽器。',
  },
  outline: [
    ['text', '經文'],
    ['verse-source', '經句與出處'],
    ['editions', '兩種譯本'],
    ['first-reading', '初次閱讀'],
    ['prefaces', '兩篇序文'],
  ],
}
export function readingPathFor(path, locale) {
  return path.replace(/^\/global\/zh-(?:tw|cn)(?=\/|$)/, '/global/' + locale)
}

export const bookPath = sutra.path
const cnSutra = {
  ...sutra,
  locale: 'zh-cn',
  path: readingPathFor(bookPath, 'zh-cn'),
  title: media.simplified.title,
  translator: media.simplified.translator,
  alternateName: '心经',
  volumeLabel: '大正藏第八册',
  introduction: '《心经》从「观自在菩萨」开始，共七段。可以免费读原文、逐段对照白话，或听约一分半钟的朗读。两篇序文收在正文之后。',
  outline: [['text', '经文'], ['verse-source', '经句与出处'], ['editions', '两种译本'], ['first-reading', '初次阅读'], ['prefaces', '两篇序文']],
  topics: [['five-aggregates', '五蕴指什么？'], ['verse-source', '「色即是空」出自哪里？']],
  seo: {
    title: '心经全文、白话与朗读｜玄奘译《般若波罗蜜多心经》｜汝塔',
    description: '免费阅读唐玄奘译《般若波罗蜜多心经》全文，逐段看白话、听朗读、切换繁简。点选经句可核对 CBETA T0251 行号，进度保存在当前浏览器。',
  },
}
export const editions = [sutra, cnSutra]
export const readingAlternates = (path) => ['zh-TW', 'zh-CN'].map(hreflang => ({
  hreflang, href: MARKETING_ORIGIN + readingPathFor(path, hreflang.toLowerCase()),
}))
export const quoteId = (paragraph, index) => paragraph.id + '-s' + (index + 1)
export const textSource = (line, edition = sutra) =>
  'https://cbetaonline.dila.edu.tw/zh/' + edition.teiId + '_p' + line

export function bookSchema(edition) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Book',
    name: edition.title,
    alternateName: edition.alternateName,
    inLanguage: edition.locale === 'zh-cn' ? 'zh-Hans' : 'zh-Hant',
    translator: { '@type': 'Person', name: edition.translatorName },
    identifier: 'CBETA ' + edition.teiId,
    url: MARKETING_ORIGIN + edition.path,
    isAccessibleForFree: true,
    isBasedOn: textSource(edition.paragraphs[0].line, edition),
  }
}

export const readingPages = {
  [libraryPath]: {
    title: '佛經線上閱讀｜汝塔閱讀專區',
    description: '免費線上閱讀 CBETA 佛教經典。從玄奘譯《心經》開始，在這個瀏覽器接著上次的段落讀。',
  },
  [readingPathFor(libraryPath, 'zh-cn')]: {
    title: '佛经在线阅读｜汝塔阅读专区',
    description: '免费在线阅读 CBETA 佛教经典，从玄奘译《心经》开始，在这个浏览器接着上次的段落读。',
  },
  ...Object.fromEntries(editions.map((edition) => [edition.path, edition.seo])),
}

const sizeKey = 'luta.read.font-size'
const progressKey = (edition) => 'luta.read.' + edition.id + '.' + edition.version
const paragraphIds = new Map(
  editions.map((edition) => [edition, new Set(edition.paragraphs.map((p) => p.id))])
)
export function readProgress(edition) {
  try {
    const id = localStorage.getItem(progressKey(edition))
    return paragraphIds.get(edition)?.has(id) ? id : null
  } catch {
    return null
  }
}
export function writeProgress(edition, id) {
  try {
    if (paragraphIds.get(edition)?.has(id)) localStorage.setItem(progressKey(edition), id)
  } catch {
    /* Readers can continue with browser storage disabled. */
  }
}
export function readSize() {
  try {
    const saved = Number(localStorage.getItem(sizeKey) ?? 1)
    return Number.isInteger(saved) && saved >= 0 && saved <= 4 ? saved : 1
  } catch {
    return 1
  }
}
export function writeSize(size) {
  try {
    localStorage.setItem(sizeKey, String(size))
  } catch {
    /* Use the current page setting. */
  }
}
