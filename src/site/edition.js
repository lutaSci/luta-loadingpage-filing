import scriptureText from './heart-sutra.json' with { type: 'json' }
import media from './heart-sutra-media.json' with { type: 'json' }
import catalog from './books/catalog.json' with { type: 'json' }
import { MARKETING_ORIGIN } from '../lib/marketingSeo.js'

export function readingEntryTitle(book, name = book.alternateName) {
  if (book.contentKind === 'chapter' || book.contentKind === 'sutra') return '《' + book.title + '》'
  return book.motherTitle && book.contentKind !== 'dharani' && book.titleBrackets !== 'book'
    ? '〈' + name + '〉' : '《' + name + '》'
}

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
      '免費閱讀唐玄奘譯《般若波羅蜜多心經》全文，逐段看白話、切換繁簡。免登入即可聽全文朗讀，約 1 分 36 秒。點選經句可核對 CBETA T0251 行號，進度儲存在這個瀏覽器。',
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
    description: '免费阅读唐玄奘译《般若波罗蜜多心经》全文，逐段看白话、切换繁简。无需登录即可听全文朗读，约 1 分 36 秒。点选经句可核对 CBETA T0251 行号，进度保存在当前浏览器。',
  },
}
const bookFiles = {

  'amitabha-sutra': () => import('./books/amitabha-sutra.json', { with: { type: 'json' } }),
  'medicine-buddha-sutra': () => import('./books/medicine-buddha-sutra.json', { with: { type: 'json' } }),
  'great-compassion-dharani': () => import('./books/great-compassion-dharani.json', { with: { type: 'json' } }),
  'rebirth-dharani': () => import('./books/rebirth-dharani.json', { with: { type: 'json' } }),
  'ksitigarbha-sutra': () => import('./books/ksitigarbha-sutra.json', { with: { type: 'json' } }),
  'diamond-sutra': () => import('./books/diamond-sutra.json', { with: { type: 'json' } }),
  'lotus-universal-gate': () => import('./books/lotus-universal-gate.json', { with: { type: 'json' } }),
}
let runtimeBookLoader = null
let activeCatalog = [...catalog]
let activeCatalogJson = JSON.stringify(activeCatalog)
let catalogVersion = 0

function expandEditions(entries) {
  return [sutra, cnSutra, ...entries.flatMap(book => [
    book, { ...book, ...book.localized['zh-cn'], locale: 'zh-cn', path: readingPathFor(book.path, 'zh-cn') },
  ])]
}

export const editions = expandEditions(activeCatalog)
const loadedEditions = new Map([[sutra.path, sutra], [cnSutra.path, cnSutra]])
const pendingBooks = new Map()
let catalogLoadPromise = null

function syncReadingPages(list) {
  for (const key of Object.keys(readingPages)) {
    if (key !== libraryPath && key !== readingPathFor(libraryPath, 'zh-cn')) delete readingPages[key]
  }
  for (const edition of list) readingPages[edition.path] = edition.seo
}

export function getCatalogEntries() {
  return activeCatalog
}

export function setRuntimeBookLoader(loader) {
  runtimeBookLoader = loader || null
  catalogVersion += 1
  loadedEditions.clear()
  loadedEditions.set(sutra.path, sutra)
  loadedEditions.set(cnSutra.path, cnSutra)
  pendingBooks.clear()
}

export function applyRuntimeCatalog(entries) {
  if (!Array.isArray(entries)) return editions
  catalogVersion += 1
  activeCatalog = [...entries]
  activeCatalogJson = JSON.stringify(activeCatalog)
  const expanded = expandEditions(activeCatalog)
  editions.length = 0
  editions.push(...expanded)
  loadedEditions.clear()
  loadedEditions.set(sutra.path, sutra)
  loadedEditions.set(cnSutra.path, cnSutra)
  pendingBooks.clear()
  syncReadingPages(editions)
  return editions
}

export async function loadCatalog(url = '/reading-data/catalog.json') {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return editions
  if (!catalogLoadPromise) {
    catalogLoadPromise = fetch(url, { cache: 'no-cache' })
      .then(async (response) => {
        if (!response.ok) return editions
        const entries = await response.json()
        if (!Array.isArray(entries)) return editions
        if (JSON.stringify(entries) === activeCatalogJson) return editions
        return applyRuntimeCatalog(entries)
      })
      .catch(() => editions)
  }
  return catalogLoadPromise
}

export function loadedEdition(pathname) {
  return loadedEditions.get(pathname)
}

async function fetchBookPayload(pageId) {
  if (runtimeBookLoader) return runtimeBookLoader(pageId)
  if (bookFiles[pageId]) return (await bookFiles[pageId]()).default
  if (typeof fetch !== 'function') throw new Error(`Book payload unavailable: ${pageId}`)
  const response = await fetch(`/reading-data/books/${encodeURIComponent(pageId)}.json`, { cache: 'no-cache' })
  if (!response.ok) throw new Error(`Failed to fetch book ${pageId}: HTTP ${response.status}`)
  return response.json()
}

export function loadEdition(pathname) {
  if (loadedEditions.has(pathname)) return Promise.resolve(loadedEditions.get(pathname))
  const book = editions.find(item => item.path === pathname)
  if (!book) return Promise.resolve(null)
  if (!pendingBooks.has(pathname)) {
    const version = catalogVersion
    const pending = fetchBookPayload(book.pageId).then((data) => {
      if (version !== catalogVersion) return loadEdition(pathname)
      // Both scripts share the same passages and media. A script change needs no further network request.
      for (const summary of editions.filter(item => item.pageId === book.pageId)) {
        if (loadedEditions.has(summary.path)) continue
        if (summary.contentKind === 'guide') {
          loadedEditions.set(summary.path, { ...summary, guide: data[summary.locale] })
          continue
        }
        loadedEditions.set(summary.path, {
          ...summary, sourceNote: data.sourceNote, outline: data.outline, questions: data.questions, notes: data.notes,
          ...data.localized[summary.locale], paragraphs: data.paragraphs,
          resources: { ...summary.resources, audio: data.audio, audioPreface: data.audioPreface, paragraphs: data.materials },
        })
      }
      return loadedEditions.get(pathname)
    }).finally(() => {
      if (pendingBooks.get(pathname) === pending) pendingBooks.delete(pathname)
    })
    pendingBooks.set(pathname, pending)
  }
  return pendingBooks.get(pathname)
}
export const readingAlternates = (path) => ['zh-TW', 'zh-CN', 'x-default'].map(hreflang => ({
  hreflang, href: MARKETING_ORIGIN + readingPathFor(path, hreflang === 'x-default' ? 'zh-tw' : hreflang.toLowerCase()),
}))
export const quoteId = (paragraph, index) => paragraph.phrases[index]?.id || paragraph.id + '-s' + (index + 1)
export const textSource = (line, edition = sutra) =>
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
const progressKey = (edition) => 'luta.read.' + (edition.pageId || edition.id + '.' + edition.version)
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
