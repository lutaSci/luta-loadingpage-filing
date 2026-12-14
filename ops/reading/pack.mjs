// Run outside the publish job. Input and output must remain in private storage.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { digest, editionDigest, publicAssets, validateEdition } from '../../scripts/reading-contract.mjs'

const [preview, workspace, tasks, out] = process.argv.slice(2)
const load = p => JSON.parse(fs.readFileSync(p))
const { loadEdition } = await import(pathToFileURL(path.join(preview, 'src/site/edition.js')))
const catalogue = load(path.join(preview, 'src/site/books/catalog.json'))
const queue = fs.readFileSync(path.join(workspace, 'reading-production-automation.md'), 'utf8')
const approved = new Map()
for (const day of ['11', '12']) {
  const approval = load(path.join(workspace, 'reading-approval-2026-12-' + day + '.json'))
  for (const row of approval.pages) approved.set(row.plan, { ...row, day })
}
fs.mkdirSync(out, { mode: 0o700 })
const items = []
for (const match of queue.matchAll(/^\| (\d{4}-\d\d-\d\d) (08|22):00 \| (P\d\d)／.*?\| [^|]*(TASK-\d+)\/(user-approval[\w-]+\.json) \| — \|$/gm)) {
  const [, date, hour, plan, task, filename] = match
  const { slug, task: owner, editionHashes, assetHashes, day } = approved.get(plan)
  assert.equal(owner, task)
  assert.match(slug, /^[a-z0-9-]+$/)
  const dirs = fs.readdirSync(tasks).filter(d => d.startsWith(task + '-'))
  assert.equal(dirs.length, 1)
  const receipt = load(path.join(tasks, dirs[0], filename))
  const slot = date + 'T' + hour + ':00:00+08:00'
  assert.equal(receipt.targetPublishAt, slot)
  assert.equal(receipt.state, 'user_approved_scheduled')
  assert.equal(receipt.published, false)
  assert.deepEqual(receipt.assetHashes, assetHashes)
  const book = structuredClone(catalogue.find(b => b.pageId === slug))
  const version = receipt.version.replace('-preview-', '-').replace('-app-plain-', '-')
  const release = { version, contentVersion: version, reviewStatus: 'approved' }
  const baselines = {}
  for (const locale of ['zh-cn', 'zh-tw']) {
    const url = '/global/' + locale + '/sutras/' + slug
    const edition = await loadEdition(url)
    const hash = editionDigest(edition)
    assert.equal(hash, editionHashes[locale], plan + ' ' + locale)
    assert.equal(hash, receipt.pages.find(row => row.path === url).editionHash)
    assert.deepEqual(publicAssets(edition).sort(), Object.keys(assetHashes).sort())
    Object.assign(edition, release)
    const baseline = {
      editionSha256: editionDigest(edition), reviewedPreviewSha256: hash,
      reviewEvidence: 'REQ-015 ' + plan + ' approved 2026-12-' + day,
      anchor: edition.paragraphs[0].id, paragraphCount: edition.paragraphs.length, assets: assetHashes,
      reviewedGaps: {}, deferredMaterials: [], materialDecision: 'Keep approved same-edition coverage only',
    }
    if (edition.resources.catalog.coverOrigin === 'generated') {
      baseline.coverOrigin = 'generated'
      baseline.coverDecision = 'Individual cover approved with page'
    }
    for (const key of ['plain', 'audio']) {
      const missing = edition.paragraphs.filter(p => !edition.resources.paragraphs[p.id][key]).map(p => p.id)
      baseline.reviewedGaps[key] = missing
      if (missing.length === edition.paragraphs.length && !(key === 'audio' && edition.resources.audio?.src)) {
        baseline.deferredMaterials.push(key)
      }
    }
    validateEdition(edition, baseline)
    baselines[url] = baseline
  }
  for (const [asset, hash] of Object.entries(assetHashes)) {
    assert.match(asset, /^\/reading-(media|sources)\/[\w.-]+\.(jpg|png|mp3|xml)$/)
    const data = fs.readFileSync(path.join(preview, 'public', asset))
    assert.equal(digest(data), hash, asset)
    fs.writeFileSync(path.join(out, hash), data)
  }
  const contents = fs.readFileSync(path.join(preview, 'src/site/books', slug + '.json'))
  fs.writeFileSync(path.join(out, digest(contents)), contents)
  items.push({ plan, slot, slug, book: Object.assign(book, release), contents: digest(contents), baselines })
  console.log(plan, slot, slug, version)
}
assert.equal(items.length, 23)
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ items }, null, 2))
