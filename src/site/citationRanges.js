import { quoteId } from './editionShared.js'

// The Heart Sutra has a custom notes layout; the other editions carry these links in their questions.
export function citationQuestions(edition) {
  if (edition.questions) return edition.questions
  if (edition.id !== 'T0251') return []
  const simplified = edition.locale === 'zh-cn'
  return [
    { id: 'form-and-emptiness', target: quoteId(edition.paragraphs[1], 3),
      quote: simplified ? '色不异空，空不异色，色即是空，空即是色' : '色不異空，空不異色，色即是空，空即是色' },
    { id: 'five-aggregates', target: quoteId(edition.paragraphs[0], 1),
      quote: simplified ? '照见五蕴皆空' : '照見五蘊皆空' },
  ]
}

export function citesEditionTitle(edition, question) {
  return question.line === edition.titleLine && question.quote === edition.title
}

// A question's original anchor may point to the key words inside its quotation.
// Only match an occurrence that overlaps that anchor, even for repeated verses.
export function citationRanges(edition) {
  const phrases = []
  const anchors = new Map()
  let source = ''
  for (const p of edition.paragraphs) {
    const hans = edition.locale === 'zh-cn' && edition.resources?.paragraphs?.[p.id]?.simplified
    for (const [i, phrase] of p.phrases.entries()) {
      const start = source.length
      source += hans?.[i] || phrase.text
      const id = quoteId(p, i)
      anchors.set(id, phrases.length)
      phrases.push({ p, i, id, start, end: source.length })
    }
  }
  return citationQuestions(edition).flatMap(question => {
    if (citesEditionTitle(edition, question)) return []
    const pivot = anchors.get(question.target)
    if (pivot === undefined) return []
    const target = phrases[pivot]
    // A full-width separator in a displayed mantra represents its source line break.
    const quote = question.quote.includes('\u3000') && !source.includes(question.quote)
      ? question.quote.replaceAll('\u3000', '') : question.quote
    if (!quote) return []
    const start = source.indexOf(quote, Math.max(0, target.start - quote.length + 1))
    if (start < 0 || start >= target.end) return []
    const end = start + quote.length
    let first = pivot
    while (first > 0 && phrases[first - 1].end > start) first--
    const pieces = new Map()
    let lastId
    for (let j = first; j < phrases.length && phrases[j].start < end; j++) {
      const part = phrases[j]
      pieces.set(part.id, {
        from: Math.max(0, start - part.start),
        to: Math.min(end, part.end) - part.start,
      })
      lastId = part.id
    }
    return [{ p: phrases[first].p, i: phrases[first].i, pieces, lastId,
      anchor: 'cite-' + question.id, quote: question.quote }]
  })
}

// Only explicitly reviewed questions can show plain text. A partial
// translation would make a multi-paragraph quotation misleading.
export function citationPlain(edition, question, ranges) {
  if (!question.showPlain) return null
  const range = ranges.find(item => item.anchor === 'cite-' + question.id)
  if (!range || range.quote !== question.quote) return null
  const script = edition.locale === 'zh-cn' ? 'hans' : 'hant'
  const lines = []
  for (const paragraph of edition.paragraphs) {
    if (!paragraph.phrases.some((_, index) => range.pieces.has(quoteId(paragraph, index)))) continue
    const text = edition.resources?.paragraphs?.[paragraph.id]?.plain?.[script]
    if (!text?.trim()) return null
    lines.push(text)
  }
  return lines.length ? lines.join('\n') : null
}
