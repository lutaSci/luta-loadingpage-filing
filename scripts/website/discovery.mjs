import { descriptions, intro, shortcuts } from '../llms-copy.mjs'

// Only reviewed summaries are needed here. Don't load every article to build
// this index. Reviewed fragment shortcuts apply to their exact edition only.
export function renderLlms(editions) {
  const sections = [intro]
  const safe = value => String(value).replace(/[\r\n<>[\]\\]/g, ' ')
  for (const locale of ['zh-tw', 'zh-cn']) {
    const traditional = locale === 'zh-tw'
    const links = []
    const fragments = []
    for (const book of editions.filter(book => book.locale === locale)) {
      const line = (label, note, suffix = '') => '- [' + safe(label) + ' · ' + (traditional ? '繁體' : '简体') +
        '](' + book.path.slice(1) + suffix + '): ' + safe(note)
      if (book.contentKind === 'guide') {
        links.push(line(book.title, book.introduction))
        continue
      }
      const copy = descriptions[book.pageId]
      const current = copy && copy.version === book.version && copy.teiId === book.teiId
      const [label, note] = current ? copy[locale] : [book.title, book.seo.description]
      const ids = book.sourceParts?.map(part => part.teiId) ?? [book.teiId]
      links.push(line(label, 'CBETA ' + ids.join('、') + ' · ' + note))
      const shortcut = current && shortcuts[book.pageId]
      if (shortcut) fragments.push(line(shortcut[locale][0], shortcut[locale][1], '#' + shortcut.id))
    }
    if (fragments.length) sections.push((traditional ? '## 繁體｜經句、譯本與底本' : '## 简体｜经句、译本与底本') +
      '\n\n' + fragments.join('\n'))
    if (links.length) sections.push((traditional ? '## 繁體｜經典、章品與咒文' : '## 简体｜经典、章品与咒文') +
      '\n\n' + links.join('\n'))
  }
  return sections.join('\n\n') + '\n'
}
