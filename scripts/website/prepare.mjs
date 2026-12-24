// Build only the UI and independent documents. Never copy reading HTML,
// data, media, or the old discovery directory into the web root.
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { MARKETING_CONTENT } from '../../src/content/marketingLanding.js'
import { STANDALONE_DOCUMENT_SEO } from '../../src/lib/marketingSeo.js'
import { buildSitemapXml, escapeHtml, renderSeoBlock, SEO_BLOCK_PATTERN } from '../marketing-seo.mjs'
import { renderDocument } from '../../dist-website-ssr/server.js'

const edge = 'dist-website'
const server = 'dist-website-ssr'
const shell = await readFile(edge + '/index.html', 'utf8')
const manifest = JSON.parse(await readFile(edge + '/.vite/manifest.json', 'utf8'))
const site = Object.values(manifest).find(chunk => chunk.name === 'Website')
const rootMarker = '<div id="root"></div>'
if (!site?.css?.length || !shell.includes(rootMarker) || !SEO_BLOCK_PATTERN.test(shell)) {
  throw new Error('Missing website styles, mount point or SEO placeholder')
}
if (Object.keys(manifest).some(name => /^src\/site\/(edition\.js|books\/|heart-sutra)/.test(name))) {
  throw new Error('Bundled reading data in dynamic website')
}
const styles = site.css.map(file => '<link rel="stylesheet" href="/' + escapeHtml(file) + '" />').join('\n')
await writeFile(server + '/template.html', shell.replace('</head>', styles + '\n</head>'))
await writeFile(server + '/sitemap.xml', buildSitemapXml(await readFile('public/sitemap.xml', 'utf8'), []))
await rename(edge + '/index.html', edge + '/app-shell.html')
await rm(edge + '/.vite', { recursive: true })
for (const name of await readdir('public')) {
  if (name === 'site-media' || /^(?:[a-f0-9]{32}\.txt|robots\.txt|favicon\.png|luta-social-card-v1\.jpg|twitter_meta_img\.png)$/.test(name)) {
    await cp('public/' + name, edge + '/' + name, {
      recursive: true, filter: path => !/\/T(?:0251|08n0251)/.test(path),
    })
  }
}
for (const [path, seo] of Object.entries(STANDALONE_DOCUMENT_SEO)) {
  const content = MARKETING_CONTENT[seo.lang.toLowerCase()]
  const html = shell.replace(/<html lang="[^"]+">/, '<html lang="' + seo.lang + '">')
    .replace(SEO_BLOCK_PATTERN, () => renderSeoBlock(content, path, seo))
    .replace(rootMarker, () => '<div id="root">' + renderDocument(path) + '</div>')
  const destination = edge + '/documents' + path + '.html'
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(destination, html)
}
