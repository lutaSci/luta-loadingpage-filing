import scriptureText from './heart-sutra.json' with { type: 'json' }
import media from './heart-sutra-media.json' with { type: 'json' }
import { MARKETING_ORIGIN } from '../lib/marketingSeo.js'

export const libraryPath = '/global/zh-tw/sutras'
export const tabaoEntry = 'https://link.lutaai.com/l/lnk_ea1a0923382db2d7c3f51b08'
export const sutra = {
  ...scriptureText,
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
      '免費閱讀唐玄奘譯《般若波羅蜜多心經》全文，逐段看白話、聽朗讀、切換繁簡。點選經句可核對 CBETA T0251 行號，進度保存在這個瀏覽器。',
  },
  outline: [
    ['text', '經文'],
    ['verse-source', '經句與出處'],
    ['editions', '兩種譯本'],
    ['first-reading', '初次閱讀'],
    ['prefaces', '兩篇序文'],
  ],
}
export const editions = [sutra]
export const bookPath = sutra.path
export const quoteId = (paragraph, index) => paragraph.id + '-s' + (index + 1)
export const textSource = (line, edition = sutra) =>
  'https://cbetaonline.dila.edu.tw/zh/' + edition.teiId + '_p' + line

export function bookSchema(edition) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Book',
    name: edition.title,
    alternateName: edition.alternateName,
    inLanguage: 'zh-Hant',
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
  ...Object.fromEntries(editions.map((edition) => [edition.path, edition.seo])),
}

const sizeKey = 'luta.read.font-size'
const scriptKey = 'luta.read.script'
export function readScript() {
  try {
    return localStorage.getItem(scriptKey) === 'hans' ? 'hans' : 'hant'
  } catch {
    return 'hant'
  }
}
export function writeScript(script) {
  try {
    localStorage.setItem(scriptKey, script)
  } catch {
    /* The current page can still use the selected script. */
  }
}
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
