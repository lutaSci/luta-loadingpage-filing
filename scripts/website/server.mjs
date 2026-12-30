import { aboutCopy, aboutSchemaFor } from '../../src/site/aboutLuta.js'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MARKETING_CONTENT } from '../../src/content/marketingLanding.js'
import chineseLocale from '../../src/lib/chineseLocale.js'
import { bookSchema, readingAlternates } from '../../src/site/editionShared.js'
import { createSnapshot } from '../../src/site/websiteSnapshot.js'
import { renderView } from '../render-view.jsx'
import { buildSitemapXml, discoveryDirectory, renderSeoBlock, SEO_BLOCK_PATTERN } from '../marketing-seo.mjs'
import { renderLlms } from './discovery.mjs'
export { renderDocument } from '../render-view.jsx'

const program = fileURLToPath(import.meta.url)
const scriptJson = value => JSON.stringify(value).replaceAll('<', '\\u003c')
const digest = input => createHash('sha256').update(input).digest('hex')
const types = {
  '/sitemap.xml': 'application/xml', '/.well-known/ard.json': 'application/json',
  '/llms.txt': 'text/plain', '/reading-data/catalog.json': 'application/json',
}

function route(url, headers) {
  if (url.pathname === '/' || url.pathname === '/readyz') {
    const cookie = headers.cookie?.match(/(?:^|;\s*)luta_language=([^;]+)/)?.[1]
    const locale = chineseLocale.rootLocale({
      variables: { cookie_luta_language: cookie, arg_locale: url.searchParams.get('locale') },
      headersIn: { 'Accept-Language': headers['accept-language'] },
    })
    return { path: '/', locale, type: 'text/html' }
  }
  if (types[url.pathname]) return { path: url.pathname, type: types[url.pathname] }
  const book = url.pathname.match(/^\/reading-data\/books\/([a-z0-9-]+)\.json$/)
  if (book) return { path: url.pathname, type: 'application/json', slug: book[1] }
  const about = url.pathname.match(/^\/global\/(zh-tw|zh-cn)\/about-luta\/?$/)
  if (about) return { path: url.pathname.replace(/\/$/, ''), locale: about[1], page: 'about', type: 'text/html' }
  const page = url.pathname.match(/^\/global\/(zh-tw|zh-cn)(?:\/sutras(?:\/([a-z0-9-]+))?)?\/?$/)
  if (page) return { path: url.pathname.replace(/\/$/, ''), locale: page[1], slug: page[2], type: 'text/html' }
}

function render(template, baseMap, target, data, snapshot) {
  const { path, slug, locale, type } = target
  const { revision, catalog, book, contentRevision } = data
  const { readingPages, editions } = snapshot
  if (path === '/sitemap.xml') return buildSitemapXml(baseMap, Object.keys(readingPages))
  if (path === '/.well-known/ard.json') return JSON.stringify(discoveryDirectory(editions, bookSchema))
  if (path === '/llms.txt') return renderLlms(editions)
  // Previous browser builds already prepend their own Heart Sutra.
  if (path === '/reading-data/catalog.json') return JSON.stringify(catalog.filter(e => e.pageId !== 'heart-sutra'))
  if (type === 'application/json') return JSON.stringify(book)

  const content = MARKETING_CONTENT[locale]
  const page = slug ? 'reader' : readingPages[path] ? 'library' : target.page || 'home'
  const markup = renderView(content, path, page, null, snapshot)
  // renderToString can swallow an exception inside a Suspense boundary.
  if (markup.includes('<!--$!-->') || !markup.includes('data-page="' + page + '"') ||
      (slug && !markup.includes('id="text"'))) throw Error('Incomplete page')
  let meta = '<meta name="website-revision" content="' + revision + '" />' +
    '<link rel="describedby" href="/llms.txt" />'
  if (page === 'about') {
    meta += '<script type="application/ld+json" id="about-schema">' + scriptJson(aboutSchemaFor(locale)) + '</script>'
  }
  if (slug) {
    meta += '<meta name="reading-revision" content="' + contentRevision + '" />' +
      '<script type="application/ld+json" id="reading-schema">' +
      scriptJson(bookSchema(snapshot.loadedEdition(path))) + '</script>'
  }
  const state = scriptJson({ path, revision, catalog, ...(slug && { contentRevision, book }) })
  return template.replace(/<html lang="[^"]+">/, '<html lang="' + content.locale + '">')
    .replace(SEO_BLOCK_PATTERN, () => renderSeoBlock(content, path, page === 'about' ? aboutCopy[locale] : readingPages[path], readingPages, readingAlternates))
    .replace('</head>', () => meta + '\n</head>')
    .replace('<div id="root"></div>', () => '<div id="root">' + markup + '</div>' +
      '<script type="application/json" id="website-snapshot">' + state + '</script>')
}

// Per process (and therefore per template). Only successful bytes, bounded
// by total size. A render hit never bypasses the public visibility read.
function renderCache(limit = 32 * 1024 * 1024) {
  let bytes = 0
  const cache = new Map()
  return (key, build) => {
    let record = cache.get(key)
    if (record) {
      cache.delete(key)
      cache.set(key, record)
      return record
    }
    const { html, revision, contentRevision } = build()
    const body = Buffer.from(html)
    record = { body, revision, contentRevision, etag: 'W/"' + digest(body) + '"' }
    cache.set(key, record)
    bytes += body.length
    while (bytes > limit) {
      const oldest = cache.keys().next().value
      bytes -= cache.get(oldest).body.length
      cache.delete(oldest)
    }
    return record
  }
}

function failure(res, status) {
  const unavailable = status === 503
  res.writeHead(status, {
    'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8',
    ...(unavailable ? { 'Retry-After': '30' } : { 'X-Robots-Tag': 'noindex' }),
  })
  res.end('<!doctype html><html lang="zh-TW"><meta charset="utf-8"><title>汝塔</title><main><h1>' +
    (unavailable ? '暫時無法載入，請稍後重試' : '找不到這一頁') +
    '</h1><a href="/global/zh-tw/sutras">前往閱讀專區</a> · <a href="/">回首頁</a></main></html>')
}

export function createWebsite({ apiBase = process.env.WEBSITE_CONTENT_URL, timeout = 3500 } = {}) {
  const api = new URL(apiBase)
  if (!['http:', 'https:'].includes(api.protocol) || api.username || api.password ||
      api.search || api.hash || api.pathname !== '/') throw Error('Expected WEBSITE_CONTENT_URL origin')
  const endpoint = api.origin + '/api/v1/website/readings'
  const template = readFileSync(join(dirname(program), 'template.html'), 'utf8')
  const baseMap = readFileSync(join(dirname(program), 'sitemap.xml'), 'utf8')
  const cached = renderCache()

  return createServer(async (req, res) => {
    try {
      if (req.method !== 'HEAD' && req.method !== 'GET') return failure(res, 405)
      const url = new URL(req.url, 'http://website')
      if (url.pathname === '/healthz') return res.end('ok\n')
      const target = route(url, req.headers)
      if (!target) return failure(res, 404)
      const { slug, path, locale, type } = target
      const upstream = await fetch(endpoint + (slug ? '/' + slug : ''), {
        cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeout),
      })
      if (upstream.status !== 200) {
        await upstream.body?.cancel()
        return failure(res, slug && [404, 410].includes(upstream.status) ? upstream.status : 503)
      }
      const raw = await upstream.text()
      // Includes directory and content revisions, even when the slug is
      // unchanged. The synchronous miss path publishes its result before
      // the next request can enter, so equal results are rendered once.
      const key = [path, locale, digest(raw)].join('|')
      const { etag, body, revision, contentRevision } = cached(key, () => {
        const { revision, catalog, book, contentRevision } = JSON.parse(raw)
        if (!/^\d{1,20}$/.test(String(revision)) ||
            (slug && (typeof contentRevision !== 'string' || !/^[a-f0-9]{64}$/.test(contentRevision)))) {
          throw Error('Invalid published revision')
        }
        const data = { revision, catalog, book, contentRevision }
        const snapshot = createSnapshot(data, slug)
        const html = render(template, baseMap, target, data, snapshot)
        return { html, revision, contentRevision }
      })
      if (url.pathname === '/readyz') {
        res.setHeader('Cache-Control', 'no-store')
        return res.end('ready\n')
      }
      const privatePage = path === '/' || path === '/llms.txt' || url.search
      res.setHeader('Cache-Control', privatePage ? 'private, no-store' : 'private, no-cache, must-revalidate')
      res.setHeader('X-Website-Revision', String(revision))
      if (slug) res.setHeader('X-Reading-Revision', contentRevision)
      if (path === '/') res.setHeader('Vary', 'Accept-Language, Cookie')
      if (!privatePage) {
        res.setHeader('ETag', etag)
        if (req.headers['if-none-match'] === etag) {
          res.writeHead(304)
          return res.end()
        }
      }
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Content-Length': body.length })
      res.end(body)
    } catch (error) {
      // Do not log request URLs, query strings, response payloads or user input.
      console.error('Website rendering unavailable', error.name)
      failure(res, 503)
    }
  })
}

if (process.argv[1] === program) {
  const server = createWebsite()
  server.listen(Number(process.env.PORT || 3000), '0.0.0.0')
  process.on('SIGTERM', () => server.close())
}
