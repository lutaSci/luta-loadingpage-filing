#!/usr/bin/env node
/**
 * Decoupled incremental reading renderer (zero `vite build`, zero media copying).
 *
 * Uses a pinned website program build (`--program-dir`, containing
 * `dist/app-shell.html`, `dist/.vite/manifest.json`, `dist-ssr/render-marketing.js`,
 * and base `dist/sitemap.xml`) plus an external catalog & book directory to emit
 * a lightweight pure-HTML/JSON content release tree.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, linkSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { MARKETING_CONTENT, MARKETING_LOCALES } from '../src/content/marketingLanding.js'
import { MARKETING_ORIGIN } from '../src/lib/marketingSeo.js'
import { buildSitemapXml, discoveryDirectory, escapeHtml, renderSeoBlock, SEO_BLOCK_PATTERN } from './marketing-seo.mjs'
import { generateLlmsDirectory } from './generate-llms.mjs'
import { isExternalAsset, publicAssets, validateExternalAssetUrl } from './reading-contract.mjs'

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function parseArgs(argv) {
  const args = {
    fetchCards: false,
    llms: true,
    requireExternalMedia: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    if (flag === '--program-dir') args.programDir = path.resolve(argv[++i])
    else if (flag === '--catalog') args.catalog = path.resolve(argv[++i])
    else if (flag === '--books-dir') args.booksDir = path.resolve(argv[++i])
    else if (flag === '--editions-store') args.editionsStore = path.resolve(argv[++i])
    else if (flag === '--out-release') args.outRelease = path.resolve(argv[++i])
    else if (flag === '--fetch-cards') args.fetchCards = true
    else if (flag === '--no-llms') args.llms = false
    else if (flag === '--require-external-media') args.requireExternalMedia = true
    else throw new Error(`Unknown argument: ${flag}`)
  }
  for (const key of ['programDir', 'catalog', 'booksDir', 'editionsStore', 'outRelease']) {
    if (!args[key]) throw new Error(`Missing required flag for ${key}`)
  }
  return args
}

function storeImmutableBook(editionsStore, slug, rawBytes) {
  const digest = sha256(rawBytes)
  const dir = path.join(editionsStore, slug, digest)
  const target = path.join(dir, 'book.json')
  mkdirSync(dir, { recursive: true })
  if (existsSync(target)) {
    const existing = readFileSync(target)
    assert.equal(sha256(existing), digest, `immutable edition store mismatch for ${slug}/${digest}`)
  } else {
    const tmp = target + '.tmp.' + process.pid
    writeFileSync(tmp, rawBytes, { flag: 'wx' })
    linkSync(tmp, target)
    rmSync(tmp, { force: true })
  }
  return { digest, dir, target }
}

async function resolveEditionCards(edition, locale, editionDir, fetchCards, fetchEditionCards) {
  if (!edition?.catalogUUID) return null
  const cacheFile = path.join(editionDir, `cards-${locale.toLowerCase()}.json`)
  if (existsSync(cacheFile)) {
    return JSON.parse(readFileSync(cacheFile, 'utf8'))
  }
  if (!fetchCards) return null
  try {
    const data = await fetchEditionCards(edition, { locale, signal: AbortSignal.timeout(9000) })
    const payload = { ...data, locale }
    writeFileSync(cacheFile, JSON.stringify(payload))
    return payload
  } catch {
    return null
  }
}

export async function renderIncrementalRelease(options) {
  const {
    programDir,
    catalog: catalogPath,
    booksDir,
    editionsStore,
    outRelease,
    fetchCards = false,
    llms = true,
    requireExternalMedia = false,
  } = options

  const distDir = path.join(programDir, 'dist')
  const ssrEntry = path.join(programDir, 'dist-ssr', 'render-marketing.js')
  const appShellPath = path.join(distDir, 'app-shell.html')
  const manifestPath = path.join(distDir, '.vite', 'manifest.json')
  assert.ok(existsSync(ssrEntry), `Missing SSR bundle: ${ssrEntry}`)
  assert.ok(existsSync(appShellPath), `Missing app shell: ${appShellPath}`)
  assert.ok(existsSync(manifestPath), `Missing Vite manifest: ${manifestPath}`)

  const ssr = await import(pathToFileURL(ssrEntry).href + `?t=${Date.now()}`)
  const catalogEntries = JSON.parse(await readFile(catalogPath, 'utf8'))
  assert.ok(Array.isArray(catalogEntries), 'catalog.json must be an array')

  const storedBooks = new Map()
  for (const entry of catalogEntries) {
    const slug = entry.pageId
    assert.match(slug, /^[a-z0-9-]+$/, `invalid slug: ${slug}`)
    const srcFile = path.join(booksDir, `${slug}.json`)
    assert.ok(existsSync(srcFile), `Missing book JSON: ${srcFile}`)
    const raw = readFileSync(srcFile)
    const stored = storeImmutableBook(editionsStore, slug, raw)
    storedBooks.set(slug, { ...stored, data: JSON.parse(raw.toString('utf8')) })
  }

  ssr.setRuntimeBookLoader(async (slug) => {
    const record = storedBooks.get(slug)
    if (!record) throw new Error(`Book not found in incremental release: ${slug}`)
    return record.data
  })
  ssr.applyRuntimeCatalog(catalogEntries)

  const builtIndex = await readFile(appShellPath, 'utf8')
  assert.ok(SEO_BLOCK_PATTERN.test(builtIndex), 'app-shell.html missing LUTA SEO block')
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const siteChunk = Object.values(manifest).find(chunk => chunk.name === 'Website')
  assert.ok(siteChunk?.css?.length, 'Missing website stylesheet in Vite manifest')
  const styleLinks = siteChunk.css.map(file => `<link rel="stylesheet" href="/${escapeHtml(file)}" />`).join('\n')
  const rootMarker = '<div id="root"></div>'
  assert.ok(builtIndex.includes(rootMarker), 'Missing React mount point in app-shell.html')

  const stageDir = llms ? `${outRelease}.pre-llms` : outRelease
  await mkdir(path.join(stageDir, 'global'), { recursive: true })
  await mkdir(path.join(stageDir, '.well-known'), { recursive: true })
  await mkdir(path.join(stageDir, 'reading-data', 'books'), { recursive: true })

  // 1. Write decoupled runtime catalog and hardlink immutable book JSON payloads (0 extra bytes).
  await writeFile(path.join(stageDir, 'reading-data', 'catalog.json'), JSON.stringify(catalogEntries))
  for (const [slug, stored] of storedBooks.entries()) {
    const dest = path.join(stageDir, 'reading-data', 'books', `${slug}.json`)
    if (existsSync(dest)) rmSync(dest)
    linkSync(stored.target, dest)
  }

  // 2. Render ARD catalog.
  const ard = discoveryDirectory(ssr.editions, ssr.bookSchema)
  await writeFile(path.join(stageDir, '.well-known', 'ard.json'), JSON.stringify(ard))

  // 3. Render homepage & localized marketing entry shells.
  for (const [localeKey, pathname] of MARKETING_LOCALES.flatMap(locale => [
    [locale, '/'], [locale, MARKETING_CONTENT[locale].path],
  ])) {
    const content = MARKETING_CONTENT[localeKey]
    const html = builtIndex
      .replace(/<html lang="[^"]+">/, `<html lang="${escapeHtml(content.locale)}">`)
      .replace(SEO_BLOCK_PATTERN, () => renderSeoBlock(content, pathname, null, ssr.readingPages, ssr.readingAlternates))
      .replace('</head>', `${styleLinks}\n</head>`)
      .replace(rootMarker, () => `<div id="root">${ssr.renderMarketing(content, pathname)}</div>`)
    const destination = pathname === '/'
      ? path.join(stageDir, `root-${localeKey}.html`)
      : path.join(stageDir, 'global', `${localeKey}.html`)
    await writeFile(destination, html)
    if (pathname === '/' && localeKey === 'zh-tw') {
      await writeFile(path.join(stageDir, 'index.html'), html)
    }
  }

  // 4. Render reading library & edition HTML pages.
  const readingPaths = Object.keys(ssr.readingPages)
  for (const [pathname, seo] of Object.entries(ssr.readingPages)) {
    const content = MARKETING_CONTENT[pathname.split('/')[2]]
    const page = pathname.endsWith('/sutras') ? 'library' : 'reader'
    const edition = await ssr.loadEdition(pathname)
    if (edition && requireExternalMedia && edition.pageId) {
      for (const asset of publicAssets(edition)) {
        assert.ok(isExternalAsset(asset), `${pathname}: local reading asset forbidden in external-media mode: ${asset}`)
        const match = /([a-f0-9]{64})\.[a-z0-9]+$/.exec(asset)
        assert.ok(match, `${pathname}: missing content digest in asset URL: ${asset}`)
        validateExternalAssetUrl(asset, match[1], pathname)
      }
    }
    const editionDir = edition?.pageId ? storedBooks.get(edition.pageId)?.dir : path.join(editionsStore, 'heart-sutra')
    if (editionDir) mkdirSync(editionDir, { recursive: true })
    const cards = edition
      ? await resolveEditionCards(edition, content.locale, editionDir, fetchCards, ssr.fetchEditionCards)
      : null
    const cardScript = cards?.items?.length
      ? '<script type="application/json" id="book-card-summaries">' + JSON.stringify(cards).replaceAll('<', '\\u003c') + '</script>'
      : ''
    const schema = edition
      ? '<script type="application/ld+json" id="reading-schema">' + JSON.stringify(ssr.bookSchema(edition)).replaceAll('<', '\\u003c') + '</script>'
      : ''
    const html = builtIndex
      .replace(/<html lang="[^"]+">/, `<html lang="${content.locale}">`)
      .replace(SEO_BLOCK_PATTERN, () => renderSeoBlock(content, pathname, seo, ssr.readingPages, ssr.readingAlternates))
      .replace('</head>', () => styleLinks + schema + '\n</head>')
      .replace(rootMarker, () => '<div id="root">' + ssr.renderMarketing(content, pathname, page, cards) + '</div>' + cardScript)
    const destination = path.join(stageDir, 'documents', pathname + '.html')
    await mkdir(path.dirname(destination), { recursive: true })
    await writeFile(destination, html)
  }

  // 5. Render sitemap.xml.
  const baseSitemapPath = existsSync(path.join(distDir, 'sitemap.xml'))
    ? path.join(distDir, 'sitemap.xml')
    : path.join(programDir, 'public', 'sitemap.xml')
  const baseSitemap = existsSync(baseSitemapPath)
    ? await readFile(baseSitemapPath, 'utf8')
    : `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${MARKETING_ORIGIN}/</loc></url>\n  <url><loc>${MARKETING_ORIGIN}/global/zh-tw</loc></url>\n  <url><loc>${MARKETING_ORIGIN}/global/zh-cn</loc></url>\n</urlset>\n`
  await writeFile(path.join(stageDir, 'sitemap.xml'), buildSitemapXml(baseSitemap, readingPaths))

  // 6. Generate llms.txt & discovery links via hardlink staging.
  if (llms) {
    generateLlmsDirectory(stageDir, outRelease, ssr.editions)
    rmSync(stageDir, { recursive: true, force: true })
  }

  // Verify hardlinks to immutable book store survived staging.
  for (const [slug, stored] of storedBooks.entries()) {
    const published = path.join(outRelease, 'reading-data', 'books', `${slug}.json`)
    assert.equal(lstatSync(published).ino, lstatSync(stored.target).ino, `book JSON not hardlinked: ${slug}`)
  }

  return {
    editionsCount: ssr.editions.length,
    catalogCount: catalogEntries.length,
    readingRoutes: readingPaths.length,
    llmsGenerated: llms,
    outRelease,
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const options = parseArgs(process.argv.slice(2))
  const result = await renderIncrementalRelease(options)
  process.stdout.write(JSON.stringify(result) + '\n')
}
