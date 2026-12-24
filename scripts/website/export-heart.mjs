// A one-time, offline conversion of the already public edition. No approval
// or publication is implied. Keep the approved identifiers and links intact.
import { fileURLToPath } from 'node:url'
import { editions, sutra, quoteId } from '../../src/site/edition.js'

export function exportHeart() {
  const cn = editions.find(entry => entry.id === sutra.id && entry.locale === 'zh-cn')
  const { paragraphs, prefaces, outline, resources, ...summary } = sutra
  const { audio, paragraphs: materials, simplified, ...meta } = resources
  const { prefaces: simplifiedPrefaces, ...short } = simplified
  const fields = ['title', 'translator', 'alternateName', 'volumeLabel', 'introduction', 'topics', 'seo']
  const entry = {
    ...summary, pageId: 'heart-sutra', contentVersion: summary.version, sourceDownload: '/site-media/T08n0251.xml',
    sourceRange: { start: paragraphs[0].line, end: paragraphs.at(-1).phrases.at(-1).line },
    citationAnchor: quoteId(paragraphs[0], 1),
    resources: { ...meta, simplified: short },
    localized: { 'zh-cn': Object.fromEntries(fields.map(field => [field, cn[field]])) },
  }
  const book = {
    paragraphs, prefaces, outline, audio, materials, simplifiedPrefaces,
    localized: { 'zh-cn': { outline: cn.outline } },
  }
  return { entry, book }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(exportHeart()) + '\n')
}
