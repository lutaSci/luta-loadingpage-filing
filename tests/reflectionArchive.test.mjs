import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchBookCards } from '../src/site/reflectionArchive.js'

const bookId = '5d4c0229-074e-46bd-b08c-4bbf8b1f0ae0'
const card = { id: '3107fabc-cdff-4316-9052-847a2b71d17f', date: '2020-01-02', quote: '經文', plain: '白話' }

test('edition archive uses an exact cursor for cards sharing a business day', async (t) => {
  const cursor = card.date + '~' + card.id
  const result = { bookId, items: [card], nextCursor: cursor, total: 8 }
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 0, data: result }))
  assert.deepEqual(await fetchBookCards(bookId), result)
  await fetchBookCards(bookId, { cursor })
  const url = request.mock.calls[1].arguments[0]
  assert.equal(url.searchParams.get('includeLegacy'), 'true')
  assert.equal(url.searchParams.get('cursor'), cursor)
  result.nextCursor = card.date + '~bad'
  await assert.rejects(fetchBookCards(bookId), /Invalid archive page/)
})

test('archived cards allow an explicitly absent observation and reject missing or blank fields', async (t) => {
  const data = { ...card, bookId, reflection: null }
  t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 0, data }))
  const open = () => fetchBookCards(bookId, { cardId: card.id })
  assert.deepEqual(await open(), data)
  data.reflection = '當時收錄的觀照'
  assert.deepEqual(await open(), data)
  data.reflection = ' '
  await assert.rejects(open(), /Incomplete card/)
  delete data.reflection
  await assert.rejects(open(), /Incomplete card/)
})
