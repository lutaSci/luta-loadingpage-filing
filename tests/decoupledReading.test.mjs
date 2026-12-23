import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  applyRuntimeCatalog,
  editions,
  getCatalogEntries,
  loadEdition,
  readingPages,
  setRuntimeBookLoader,
} from '../src/site/edition.js'
import { isExternalAsset, validateExternalAssetUrl } from '../scripts/reading-contract.mjs'

const VALID_SHA = 'a'.repeat(64)

test('external OSS/CDN reading asset contract accepts content-addressed static.lutaai.co and rejects raw OSS domains', () => {
  const mp3Url = `https://static.lutaai.co/website-reading/media/${VALID_SHA}.mp3`
  const xmlUrl = `https://static.lutaai.co/website-reading/sources/${VALID_SHA}.xml`
  assert.equal(isExternalAsset(mp3Url), true)
  assert.equal(isExternalAsset('/reading-media/diamond-sutra.mp3'), false)

  assert.deepEqual(validateExternalAssetUrl(mp3Url, VALID_SHA), { kind: 'media', digest: VALID_SHA, ext: 'mp3' })
  assert.deepEqual(validateExternalAssetUrl(xmlUrl, VALID_SHA), { kind: 'sources', digest: VALID_SHA, ext: 'xml' })

  assert.throws(
    () => validateExternalAssetUrl(`https://luta-public.oss-cn-beijing.aliyuncs.com/website-reading/media/${VALID_SHA}.mp3`, VALID_SHA),
    /attachment/,
  )
  assert.throws(
    () => validateExternalAssetUrl(`https://static.lutaai.co/website-reading/media/${'b'.repeat(64)}.mp3`, VALID_SHA),
    /digest/,
  )
  assert.throws(
    () => validateExternalAssetUrl(`https://example.com/website-reading/media/${VALID_SHA}.mp3`, VALID_SHA),
    /content-addressed/,
  )
})

test('runtime catalog and book loader hydrate an incrementally added sutra without compile-time bookFiles entry', async (t) => {
  const originalCatalog = structuredClone(getCatalogEntries())
  t.after(() => {
    setRuntimeBookLoader(null)
    applyRuntimeCatalog(originalCatalog)
  })

  const template = structuredClone(originalCatalog.find(item => item.pageId === 'rebirth-dharani'))
  const samplePayload = JSON.parse(readFileSync(new URL('../src/site/books/rebirth-dharani.json', import.meta.url), 'utf8'))
  const dynamicSlug = 'dynamic-sutra-sample'
  const dynamicEntry = {
    ...template,
    pageId: dynamicSlug,
    path: `/global/zh-tw/sutras/${dynamicSlug}`,
    title: '動態增量測試經',
    localized: {
      ...template.localized,
      'zh-cn': {
        ...template.localized['zh-cn'],
        title: '动态增量测试经',
      },
    },
  }

  applyRuntimeCatalog([...originalCatalog, dynamicEntry])
  assert.ok(editions.some(item => item.path === `/global/zh-tw/sutras/${dynamicSlug}`))
  assert.ok(editions.some(item => item.path === `/global/zh-cn/sutras/${dynamicSlug}`))
  assert.ok(readingPages[`/global/zh-tw/sutras/${dynamicSlug}`])

  // Exercise the HTTP runtime fetch fallback for slugs outside compile-time bookFiles.
  const originalFetch = globalThis.fetch
  const requested = []
  globalThis.fetch = async (url) => {
    requested.push(String(url))
    return {
      ok: true,
      status: 200,
      async json() {
        return samplePayload
      },
    }
  }
  t.after(() => {
    globalThis.fetch = originalFetch
  })

  const loadedTw = await loadEdition(`/global/zh-tw/sutras/${dynamicSlug}`)
  const loadedCn = await loadEdition(`/global/zh-cn/sutras/${dynamicSlug}`)
  assert.equal(loadedTw.title, '動態增量測試經')
  assert.equal(loadedCn.title, '动态增量测试经')
  assert.deepEqual(requested, [`/reading-data/books/${dynamicSlug}.json`])
})

test('nginx.conf routes decoupled content-store with bundled fallback and caches local mp3/xml without caching sitemap', () => {
  const nginx = readFileSync(new URL('../nginx.conf', import.meta.url), 'utf8')
  assert.match(nginx, /root \/usr\/share\/nginx\/content-store\/current;/)
  assert.match(nginx, /location \^~ \/reading-data\/ \{/)
  assert.match(nginx, /location @bundled_html \{/)
  assert.match(nginx, /location = \/sitemap\.xml \{[\s\S]*?no-cache/)
  assert.match(nginx, /location \^~ \/reading-sources\/ \{[\s\S]*?immutable/)
  assert.match(nginx, /woff2\?\|mp3\)\$/)
})

test('a mounted edition replaces a loaded built-in book even when the catalogue is unchanged', async t => {
  const runtime = await import('../src/site/edition.js?mounted')
  const list = runtime.getCatalogEntries()
  const book = list.find(item => item.pageId === 'diamond-sutra')
  const original = await runtime.loadEdition(book.path)
  const updated = JSON.parse(readFileSync(new URL('../src/site/books/diamond-sutra.json', import.meta.url)))
  updated.questions = []
  const prior = globalThis.window
  t.after(() => { if (prior === undefined) delete globalThis.window
    else globalThis.window = prior })
  globalThis.window = {}
  t.mock.method(globalThis, 'fetch', async url => {
    if (url === '/reading-data/catalog.json') return Response.json(list)
    assert.equal(url, '/reading-data/books/diamond-sutra.json')
    return Response.json(updated)
  })
  await runtime.loadCatalog()
  assert.notDeepEqual(original.questions, updated.questions)
  assert.deepEqual((await runtime.loadEdition(book.path)).questions, [])
})

test('scheduled deployments never serve the legacy catalogue on a failed pointer lookup', () => {
  const config = readFileSync(new URL('../nginx.conf', import.meta.url), 'utf8')
  for (const fallback of ['html', 'reading_data', 'root', 'ard', 'sitemap']) {
    const block = config.split('location @bundled_' + fallback + ' {')[1].split('\n    }')[0]
    assert.ok(block.includes('content-store/scheduled'), fallback)
  }
})
