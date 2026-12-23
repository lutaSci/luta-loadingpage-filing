export function guideTarget(item, locale, editions) {
  if (!item.slug) return
  return editions.find(book => book.locale === locale && book.contentKind !== 'guide' &&
    book.teiId === item.teiId && book.path === '/global/' + locale + '/sutras/' + item.slug)
}

export function validateGuide({ excerpts, questions, sourceNote }) {
  const ids = new Set()
  const add = id => {
    if (!/^[a-z][a-z0-9-]*$/.test(id || '') || ids.has(id)) throw Error('Invalid or duplicate guide anchor')
    ids.add(id)
  }
  if (!sourceNote?.trim() || !excerpts?.length || !(questions?.length >= 2)) throw Error('Incomplete guide')
  for (const item of excerpts) {
    add(item.id)
    if (!/^T\d+n\d+[a-z]?$/.test(item.teiId) || !/^\d{4}[abc]\d\d$/.test(item.line) ||
        ![item.title, item.translator, item.extent, item.heading, item.quote].every(s => s?.trim())) {
      throw Error('Missing guide excerpt or source')
    }
  }
  for (const question of questions) {
    add(question.id)
    if (!question.title?.trim() || !excerpts.some(item => item.id === question.target)) throw Error('Missing guide target')
  }
  return ids
}
