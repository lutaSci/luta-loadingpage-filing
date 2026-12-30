import { MARKETING_ORIGIN } from '../lib/marketingSeo.js'

export function readingEntryTitle(book, name = book.alternateName) {
  if (book.contentKind === 'chapter' || book.contentKind === 'sutra') return '《' + book.title + '》'
  return book.motherTitle && book.contentKind !== 'dharani' && book.titleBrackets !== 'book'
    ? '〈' + name + '〉' : '《' + name + '》'
}

export const libraryPath = '/global/zh-tw/sutras'
export const tabaoEntry = 'https://link.lutaai.com/l/lnk_ea1a0923382db2d7c3f51b08'
export function readingPathFor(path, locale) {
  return path.replace(/^\/global\/zh-(?:tw|cn)(?=\/|$)/, '/global/' + locale)
}

export const readingAlternates = (path) => ['zh-TW', 'zh-CN', 'x-default'].map(hreflang => ({
  hreflang, href: MARKETING_ORIGIN + readingPathFor(path, hreflang === 'x-default' ? 'zh-tw' : hreflang.toLowerCase()),
}))
export const quoteId = (paragraph, index) => paragraph.phrases[index]?.id || paragraph.id + '-s' + (index + 1)
export const textSource = (line, edition = { teiId: 'T08n0251' }) =>
  'https://cbetaonline.dila.edu.tw/zh/' + edition.teiId + '_p' + line

export function bookSchema(edition) {
  if (edition.contentKind === 'guide') return {
    '@context': 'https://schema.org', '@type': 'Article', headline: edition.title, identifier: edition.pageId,
    inLanguage: edition.locale === 'zh-cn' ? 'zh-Hans' : 'zh-Hant', url: MARKETING_ORIGIN + edition.path,
    description: edition.seo.description, isAccessibleForFree: true,
  }
  const audio = edition.resources?.audio
  const hasAudio = audio?.src && Number.isFinite(audio.duration) && audio.duration > 0
  return {
    '@context': 'https://schema.org',
    '@type': 'Book',
    name: edition.title,
    alternateName: edition.alternateName,
    inLanguage: edition.locale === 'zh-cn' ? 'zh-Hans' : 'zh-Hant',
    translator: { '@type': 'Person', name: edition.translatorName },
    identifier: edition.sourceParts?.map(part => 'CBETA ' + part.teiId) || 'CBETA ' + edition.teiId,
    url: MARKETING_ORIGIN + edition.path,
    isAccessibleForFree: true,
    ...(hasAudio && { audio: {
      '@type': 'AudioObject',
      name: edition.title,
      contentUrl: new URL(audio.src, MARKETING_ORIGIN).href,
      duration: 'PT' + audio.duration + 'S',
    } }),
    isBasedOn: edition.sourceParts?.map(part => textSource(part.start, part)) || textSource(edition.sourceRange?.start || edition.paragraphs[0].line, edition),
    ...(edition.motherTitle && { isPartOf: { '@type': 'Book', name: edition.motherTitle, identifier: 'CBETA ' + edition.teiId } }),
  }
}

export const libraryPages = {
  [libraryPath]: {
    title: '佛經線上閱讀｜汝塔閱讀專區',
    description: '免費線上閱讀 CBETA 佛教經典。從玄奘譯《心經》開始，在這個瀏覽器接著上次的段落讀。',
  },
  [readingPathFor(libraryPath, 'zh-cn')]: {
    title: '佛经在线阅读｜汝塔阅读专区',
    description: '免费在线阅读 CBETA 佛教经典，从玄奘译《心经》开始，在这个浏览器接着上次的段落读。',
  },
}

const sizeKey = 'luta.read.font-size'
// The original Heart Sutra was published without a pageId.
const progressKey = edition => 'luta.read.' + (edition.pageId && edition.pageId !== 'heart-sutra'
  ? edition.pageId : edition.id + '.' + edition.version)
export function matchesProgressKey(edition, key) {
  const current = progressKey(edition)
  return key === null || key === current ||
    (Boolean(edition.pageId) && typeof key === 'string' && key.startsWith(current + '.'))
}
const paragraphIds = new WeakMap()
function hasParagraph(edition, id) {
  const { paragraphs } = edition
  if (!paragraphs) return false
  if (!paragraphIds.has(paragraphs)) paragraphIds.set(paragraphs, new Set(paragraphs.map(p => p.id)))
  return paragraphIds.get(paragraphs).has(id)
}
function progressCandidates(edition) {
  try {
    const key = progressKey(edition)
    const prefix = key + '.'
    const legacy = edition.pageId ? Object.keys(localStorage)
      .filter(item => item.startsWith(prefix) && /^zh-(?:tw|cn)\./.test(item.slice(prefix.length)))
      .sort((a, b) => b.slice(prefix.length + 6).localeCompare(a.slice(prefix.length + 6), 'en', { numeric: true })
        || Number(b.startsWith(prefix + edition.locale)) - Number(a.startsWith(prefix + edition.locale))) : []
    return [key, ...legacy].map(item => localStorage.getItem(item)).filter(Boolean)
  } catch {
    return []
  }
}
export function hasStoredProgress(edition) {
  return progressCandidates(edition).length > 0
}
export function readProgress(edition) {
  const id = progressCandidates(edition).find(value => hasParagraph(edition, value))
  if (id) writeProgress(edition, id)
  return id || null
}
export function writeProgress(edition, id) {
  try {
    if (hasParagraph(edition, id)) localStorage.setItem(progressKey(edition), id)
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
