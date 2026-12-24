import { once } from 'node:events'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { exportHeart } from '../../scripts/website/export-heart.mjs'
import { createWebsite } from '../../dist-website-ssr/server.js'

export async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port
}

export function fixture() {
  const { entry, book } = exportHeart()
  const read = name => JSON.parse(readFileSync(new URL('../../src/site/books/' + name + '.json', import.meta.url)))
  const catalog = [entry, ...read('catalog')]
  return {
    revision: 1, catalog,
    books: Object.fromEntries(catalog.map(e => [e.pageId, e === entry ? book : read(e.pageId)])),
  }
}

export async function start(t, data = fixture(), timeout = 150) {
  const requests = []
  const api = createServer((req, res) => {
    requests.push(req.url)
    const match = req.url.match(/^\/api\/v1\/website\/readings(?:\/([a-z0-9-]+))?$/)
    const slug = match?.[1]
    const { revision, catalog, books, status, contentRevision = 'a'.repeat(64) } = data
    const missing = slug && !catalog.some(e => e.pageId === slug)
    if (data.timeout) return
    res.writeHead(status || (missing || !match ? 404 : 200), { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ revision, catalog, ...(slug && { book: books[slug], contentRevision }) }))
  })
  const apiBase = await listen(api)
  const site = createWebsite({ apiBase, timeout })
  const origin = await listen(site)
  t.after(() => { site.close(); site.closeAllConnections(); api.close(); api.closeAllConnections() })
  return { data, origin, requests, apiBase, get: (path, options) => fetch(origin + path, options) }
}
