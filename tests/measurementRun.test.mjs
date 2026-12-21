import { test } from 'node:test'
import assert from 'node:assert/strict'
import { consumeRun, testProperties } from '../src/lib/measurementRun.js'

const time = 1797841200000
const run = time + '-cafe1300cefa0000'
function browser(hash = '#luta-test=' + run) {
  const items = new Map()
  const w = {
    location: new URL('https://lutaai.com/?utm_source=organic' + hash),
    history: { state: {}, replaceState(_, __, path) { w.location = new URL(path, w.location) } },
    sessionStorage: {
      getItem: k => items.get(k),
      setItem: (k, v) => items.set(k, v),
      removeItem: k => items.delete(k),
    },
  }
  return w
}

test('a bounded run survives navigation but never enters attribution or another clean tab', () => {
  const w = browser()
  assert.equal(consumeRun(w, time), 'active')
  assert.equal(w.location.href, 'https://lutaai.com/?utm_source=organic')
  assert.deepEqual(testProperties(w, time), { is_test_traffic: true, test_run_id: run })
  assert.equal(consumeRun(w, time + 300000), 'normal')
  assert.deepEqual(testProperties(w, time + 899999), { is_test_traffic: true, test_run_id: run })
  assert.deepEqual(testProperties(browser(''), time), {})
  assert.deepEqual(testProperties(w, time + 900000), {})
  assert.deepEqual(testProperties(w, time + 15000), {})
})
test('explicit end clears the run without starting a visit', () => {
  const w = browser()
  consumeRun(w, time)
  w.location.hash = '#luta-test=off'
  assert.equal(consumeRun(w, time + 3000), 'ended')
  assert.deepEqual(testProperties(w, time + 3100), {})
})
test('reject expired, malformed, future, or non-production activation and unavailable storage', () => {
  for (const v of ['private',run+'?state=opaque', (time-120000)+'-deadbeef12345678', (time+99999)+'-deadbeef12345678']) {
    const w = browser('#luta-test=' + v)
    assert.equal(consumeRun(w, time), 'invalid')
    assert.deepEqual(testProperties(w, time), {})
  }
  const w = browser()
  w.location.hostname = 'qa.lutaai.com'
  assert.equal(consumeRun(w, time), 'invalid')
  const denied = browser()
  Object.defineProperty(denied,'sessionStorage',{ get() { throw Error('denied') } })
  assert.equal(consumeRun(denied, time), 'invalid')
  assert.deepEqual(testProperties(denied, time), {})
})
test('ordinary anchors remain untouched', () => {
  const w = browser('#download-app')
  assert.equal(consumeRun(w, time), 'normal')
  assert.equal(w.location.hash, '#download-app')
  assert.deepEqual(testProperties(w, time), {})
})
