import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guideTarget, validateGuide } from '../src/site/guide.js'

const target = { teiId: 'T08n0251', locale: 'zh-tw', path: '/global/zh-tw/sutras/heart-sutra' }
const item = {
  id: 'sample', title: '般若波羅蜜多心經', translator: '玄奘', extent: '一卷', heading: '開頭',
  teiId: target.teiId, line: '0848c05', quote: '觀自在菩薩', slug: 'heart-sutra',
}
const guide = {
  sourceNote: 'CBETA', excerpts: [item, { ...item, id: 'other' }],
  questions: [{ id: 'first', title: '甲', target: 'sample' }, { id: 'second', title: '乙', target: 'other' }],
}
test('reader links require a live book with the same script and source', () => {
  assert.equal(guideTarget(item, 'zh-tw', [target]), target)
  assert.equal(guideTarget(item, 'zh-cn', [target]), undefined)
  assert.equal(guideTarget({ ...item, teiId: 'T08n0250' }, 'zh-tw', [target]), undefined)
  assert.equal(guideTarget(item, 'zh-tw', []), undefined)
})
test('guide questions lead to distinct, sourced local extracts', () => {
  validateGuide(guide)
  for (const change of [{ line: '' }, { quote: '' }, { teiId: 'x' }, { id: 'other' }]) {
    assert.throws(() => validateGuide({ ...guide, excerpts: [{ ...item, ...change }, guide.excerpts[1]] }))
  }
  assert.throws(() => validateGuide({ ...guide, questions: guide.questions.map(q => ({ ...q, target: 'missing' })) }))
})
