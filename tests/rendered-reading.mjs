import assert from 'node:assert/strict'
import { quoteId } from '../src/site/edition.js'

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#x27;')
const hasText = (html, text, label) => assert.ok(text && html.includes(escape(text)), `Missing rendered ${label}`)

// Check the generated document against the independently locked edition data.
// These bounded elements contain text/inline markup, not nested same-name sections.
export function validateRenderedReading(html, edition) {
  const simplified = edition.locale === 'zh-cn'
  const spans = new Map()
  for (const match of html.matchAll(/<span id="([^"]+)"[^>]*>([\s\S]*?)<\/span>/g)) {
    assert.ok(!spans.has(match[1]), `Duplicate rendered sentence ${match[1]}`)
    spans.set(match[1], match[2])
  }
  const paragraphs = new Map([...html.matchAll(/<div id="([^"]+)" data-sutra-paragraph[^>]*>([\s\S]*?)<\/div>/g)].map(m => [m[1], m[2]]))
  for (const paragraph of edition.paragraphs) {
    const material = edition.resources.paragraphs[paragraph.id]
    paragraph.phrases.forEach((phrase, index) => {
      const id = quoteId(paragraph, index)
      assert.ok(spans.has(id), `Missing rendered sentence ${id}`)
      assert.equal(spans.get(id).replace(/<br\s*\/?\s*>/g, ''), escape(simplified ? material.simplified[index] : phrase.text), `Rendered sentence changed: ${id}`)
    })
    const body = paragraphs.get(paragraph.id) || ''
    const plain = body.match(/<p class="plain-text"[^>]*>[\s\S]*?<\/small>([\s\S]*?)<\/p>/)?.[1]
    const expectedPlain = material.plain?.[simplified ? 'hans' : 'hant']
    assert.equal(plain, expectedPlain ? escape(expectedPlain) : undefined, `Rendered plain text changed: ${paragraph.id}`)
  }
  const sections = new Map([...html.matchAll(/<section id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)].map(m => [m[1], m[2]]))
  const notes = edition.notes
  if (notes) {
    for (const [id, values] of [
      ['verse-source', (edition.questions || []).flatMap(q => [q.title, q.quote, q.answer])],
      ['edition-source', [notes.editions.title, notes.editions.description, ...notes.editions.cards.flatMap(c => [c.label, c.title, c.description])]],
      ['first-reading', [notes.firstReading.title, notes.firstReading.description]],
      ['supplementary', [notes.supplementary.title, notes.supplementary.description, ...(notes.materialCredit ? [notes.materialCredit] : [])]],
    ]) for (const value of values) hasText(sections.get(id) || '', value, id)
    for (const link of notes.supplementary.links || []) {
      const section = sections.get('supplementary')
      assert.ok(section.includes(`href="${escape(link.href)}"`), `Missing supplementary link: ${link.href}`)
      hasText(section, link.label, 'supplementary link label')
    }
  }
  const expected = notes ? notes.supplementary.items : edition.prefaces.map((item, i) => ({
    id: 'preface-' + (i + 1),
    title: simplified ? edition.resources.simplified.prefaces[i].title : item.title,
    paragraphs: [simplified ? edition.resources.simplified.prefaces[i].text : item.text],
  }))
  const details = [...(sections.get(notes ? 'supplementary' : 'prefaces') || '').matchAll(/<details class="preface" id="([^"]+)"[^>]*>([\s\S]*?)<\/details>/g)]
  assert.equal(details.length, expected.length, 'Missing rendered supplementary items')
  for (const item of expected) {
    const detail = details.find(m => m[1] === item.id)?.[2] || ''
    for (const value of [item.title, ...item.paragraphs]) hasText(detail, value, `supplementary ${item.id}`)
  }
}
