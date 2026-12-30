import assert from 'node:assert/strict'
import { test } from 'node:test'
import { start } from './mock.mjs'

const library = '/global/zh-tw/sutras'
const heart = library + '/heart-sutra'
const json = '/reading-data/books/heart-sutra.json'
const origin = 'https://lutaai.com'

test('SSR, metadata, compatible JSON and discovery use one published revision', async t => {
  const { get, data, requests } = await start(t)
  const paths = data.catalog.flatMap(e => [e.path, e.path.replace('zh-tw', 'zh-cn')])
  for (const path of ['/', '/global/zh-tw', '/global/zh-cn', library, library.replace('tw', 'cn'), heart, heart.replace('tw', 'cn')]) {
    const response = await get(path)
    const html = await response.text()
    assert.equal(response.status, 200, path)
    assert.ok(html.includes('<meta name="website-revision" content="1"'))
    assert.ok(html.includes('<link rel="canonical" href="' + origin + path + '"'))
    assert.ok(html.includes('hreflang="x-default"'))
    assert.doesNotMatch(html, /<meta[^>]*noindex|<!--\$!-->/)
    if (path === '/' || /^\/global\/zh-(tw|cn)$/.test(path)) {
      const locale = path.split('/')[2] || 'zh-tw'
      const directory = html.match(/<section id="reading-directory".*?<\/section>/s)?.[0]
      assert.equal((directory.match(/<h3>/g) || []).length, 3)
      assert.ok(directory.includes('href="/global/' + locale + '/sutras"'))
      assert.ok(html.includes('class="footer-more" href="/global/' + locale + '/sutras"'))
    }
    if (path.endsWith('/sutras')) {
      for (const url of paths.filter(url => url.startsWith(path + '/'))) assert.ok(html.includes('href="' + url + '"'))
    }
    if (path.endsWith('heart-sutra')) {
      assert.ok(html.includes('<meta name="reading-revision" content="' + 'a'.repeat(64) + '"'))
      assert.equal((html.match(/data-sutra-paragraph/g) || []).length, 7)
      assert.ok(html.includes('id="reading-schema"'))
      assert.ok(html.includes('id="preface-2"'))
      assert.equal(requests.at(-1), '/api/v1/website/readings/heart-sutra')
    }
  }
  const map = await (await get('/sitemap.xml')).text()
  const llms = await (await get('/llms.txt')).text()
  for (const path of paths) {
    assert.ok(map.includes('<loc>' + origin + path + '</loc>'))
    assert.ok(llms.includes(path.slice(1)))
  }
  assert.ok(map.includes(origin + '/tw/terms'))
  assert.equal((await (await get('/.well-known/ard.json')).json()).entries.length, data.catalog.length)
  assert.deepEqual(await (await get('/reading-data/catalog.json')).json(), data.catalog.slice(1))
  assert.deepEqual(await (await get(json)).json(), data.books['heart-sutra'])
})

test('withdrawal or API failure wins over a cached document and a matching ETag', async t => {
  const { get, data } = await start(t)
  const result = await get(heart)
  const etag = result.headers.get('etag')
  assert.ok(etag)
  const check = p => get(p, { headers: { 'If-None-Match': etag } })
  assert.equal((await check(heart)).status, 304)
  for (const failure of [503, 502, 401]) {
    data.status = failure
    for (const path of [heart, '/', '/sitemap.xml', json]) {
      const r = await check(path)
      assert.equal(r.status, 503)
      assert.match(r.headers.get('cache-control'), /no-store/)
    }
  }
  data.status = 410
  assert.equal((await check(heart)).status, 410)
  assert.equal((await get('/')).status, 503)
  data.status = null
  data.timeout = true
  assert.equal((await check(heart)).status, 503)
  data.timeout = false
  data.catalog.shift()
  data.revision++
  for (const path of [heart, json, library + '/future', '/documents' + heart + '.html', '/index.html', '/global/zh-tw.html', '/root-zh-tw.html']) {
    const r = await check(path)
    assert.equal(r.status, 404)
    assert.match(r.headers.get('cache-control'), /no-store/)
  }
  for (const path of ['/', library, '/sitemap.xml', '/llms.txt', '/.well-known/ard.json']) {
    const r = await get(path)
    assert.equal(r.status, 200)
    assert.doesNotMatch(await r.text(), /\/heart-sutra/)
  }
})

test('separate locale, revision and request states, no preview parameters forwarded', async t => {
  const { get, data, requests } = await start(t)
  const roots = await Promise.all([get('/', { headers: { 'Accept-Language': 'zh-CN' } }),
    get('/', { headers: { Cookie: 'luta_language=zh-tw' } }), get('/?locale=zh-cn&state=SECRET&preview=1')])
  for (const [i, root] of roots.entries()) {
    assert.match(root.headers.get('cache-control'), /no-store/)
    assert.match(root.headers.get('vary'), /Accept-Language, Cookie/)
    const body = await root.text()
    assert.ok(body.includes('<html lang="' + (i === 1 ? 'zh-TW' : 'zh-CN') + '">'))
    assert.doesNotMatch(body, /SECRET/)
  }
  assert.deepEqual(requests, Array(3).fill('/api/v1/website/readings'))
  const first = await get(heart)
  const etag = first.headers.get('etag')
  data.contentRevision = 'b'.repeat(64)
  const second = await get(heart, { headers: { 'If-None-Match': etag } })
  assert.equal(second.status, 200)
  assert.notEqual(second.headers.get('etag'), etag)
  data.revision++
  data.catalog[0].seo.description = '</script><script>INJECTED</script>'
  const third = await get(heart)
  assert.equal(third.status, 200)
  assert.doesNotMatch(await third.text(), /<script>INJECTED/)
  data.books['heart-sutra'] = null
  assert.equal((await get(heart)).status, 503)
  data.catalog.push({ ...data.catalog[1], reviewStatus: 'scheduled' })
  assert.equal((await get('/')).status, 503)
})

test('published slugs become discoverable after earlier 404s without rebuilding the template', async t => {
  const { get, data } = await start(t)
  const slug = 'new-public-edition'
  const path = library + '/' + slug
  const oldPage = await (await get(heart)).text()
  assert.ok(!oldPage.includes(path))
  assert.equal((await get(path + '?preview=true')).status, 404)
  const sample = data.catalog.find(b => b.pageId === 'rebirth-dharani')
  data.books[slug] = data.books[sample.pageId]
  data.catalog.push({ ...sample, pageId: slug, path })
  data.revision++
  const targets = ['/', library, heart, path, '/sitemap.xml', '/.well-known/ard.json', '/llms.txt']
  const pages = await Promise.all(targets.map(async url => {
    const r = await get(url)
    assert.equal(r.status, 200, url)
    assert.equal(r.headers.get('x-website-revision'), '2')
    return r.text()
  }))
  assert.ok(pages.every(body => body.includes(path.slice(1))))
  const page = pages[3]
  assert.ok(page.includes('data-sutra-paragraph'))
  assert.ok(page.includes('href="https://lutaai.com' + path.replace('tw', 'cn') + '"'))
  assert.ok(!oldPage.includes(path))
})

test('HEAD and readiness check the public service and never accept a missing directory', async t => {
  const { get, data } = await start(t)
  const head = await get(heart, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.ok(Number(head.headers.get('content-length')) > 0)
  assert.equal(await head.text(), '')
  assert.equal((await get('/readyz')).status, 200)
  data.status = 404
  assert.equal((await get('/readyz')).status, 503)
  assert.equal((await get('/healthz')).status, 200)
  assert.equal((await get(heart, { method: 'POST' })).status, 405)
})

test('both scripts share thumbnails by published art, with lazy loading beyond the first two books', async t => {
  const { data, get } = await start(t)
  const cdn = 'https://static.lutaai.co/website-reading/media/'
  const diamond = data.catalog.find(book => book.pageId === 'diamond-sutra')
  diamond.resources.catalog.cover = cdn + '9c509aa2c6b68a8d703cbb8f321d1831765a8dd646cbe380a81522a54393a13a.png'
  for (const locale of ['zh-cn', 'zh-tw']) {
    const home = (await (await get('/global/' + locale)).text()).split('id="reading-directory"')[1].split('</section>')[0]
    const shelf = await (await get('/global/' + locale + '/sutras')).text()
    const images = [...shelf.matchAll(/class="catalog-cover".*?(<img [^>]+>)/gs)].map(m => m[1])
    assert.equal(images.length, data.catalog.length)
    for (const [i, image] of images.entries()) {
      assert.equal(image.includes('loading="lazy"'), i >= 2)
      if (i < 2) {
        const src = image.match(/src="([^"]+)"/)[1]
        assert.match(src, /^\/assets\/.+\.webp$/)
        assert.ok(home.includes(src))
      }
    }
  }
  data.revision++
  const changed = cdn + 'a'.repeat(64) + '.png'
  diamond.resources.catalog.cover = changed
  assert.ok((await (await get(library)).text()).includes('src="' + changed + '"'))
})

test('about routes render localized product facts without requesting a book', async t => {
  const { get, requests } = await start(t)
  const map = await (await get('/sitemap.xml')).text()
  assert.equal(map.match(/\/about-luta<\/loc>/g)?.length, 2)
  for (const locale of ['zh-tw', 'zh-cn']) {
    const path = '/global/' + locale + '/about-luta'
    assert.ok(map.includes('<loc>' + origin + path + '</loc>'))
    for (const suffix of ['', '/']) {
      const response = await get(path + suffix)
      assert.equal(response.status, 200)
      const html = await response.text()
      assert.equal(html.match(/<h1\b/g)?.length, 1)
      assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'))
      assert.equal(html.match(/hreflang="/g)?.length, 3)
      assert.doesNotMatch(html, /<meta[^>]*noindex|id="reading-schema"|Plus|同行[權权]益|[會会][員员]|[訂订][閱阅]/)
      assert.match(html, /<time datetime="2026-12-30">[資资]料更新：2026年12月30日<\/time>/i)
      assert.match(html, /智慧珠/)
      assert.match(html, /部分中文[介界]面/)
      const schema = JSON.parse(html.match(/id="about-schema">([^<]+)/)[1])
      assert.equal(schema['@type'], 'WebPage')
      assert.equal(schema.about['@type'], 'SoftwareApplication')
      assert.equal(schema.dateModified, '2026-12-30')
      assert.equal(schema.url, origin + path)
      assert.ok(html.includes(schema.about.description))
      for (const url of schema.about.downloadUrl) assert.ok(html.includes('href="' + url + '"'))
    }
  }
  assert.ok(requests.every(path => path === '/api/v1/website/readings'))
})
