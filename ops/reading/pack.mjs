// Run outside the publish job. Input and output must remain in private storage.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { digest, editionDigest, publicAssets, validateEdition } from '../../scripts/reading-contract.mjs'
import { verifyArtifact } from '../../scripts/reading-artifact.mjs'
import { editions } from '../../src/site/edition.js'

const [previewRoot, workspace, tasks, out, mode, previousDir, approvalFile] = process.argv.slice(2)
assert.ok(process.argv.length === 6 || (mode === '--extend' && process.argv.length === 9),
  'PREVIEW OPERATIONS TASKS OUTPUT [--extend PREVIOUS APPROVAL]')
const load = p => JSON.parse(fs.readFileSync(p))
const grouped = fs.existsSync(path.join(previewRoot, 'src/site/books/catalog.json'))
const queue = fs.readFileSync(path.join(workspace, 'reading-production-automation.md'), 'utf8')
const batch = mode ? load(approvalFile) : null
const dates = /^\| (\d{4}-\d\d-\d\d) (\d\d:\d\d) \| (P\d+)／/
const pending = /^\| (\d{4}-\d\d-\d\d) (\d\d:\d\d) \| (P\d+)／.*?\| [^|]*(TASK-\d+)\/(user-approval[\w-]+\.json) \| — \|$/
const lines = queue.split(/\r?\n/).filter(line => dates.test(line))
const approved = new Map()
const rows = []
const verifiedSnapshots = new Set()
const slugs = new Set(editions.map(book => book.path.split('/').pop()))
fs.mkdirSync(out, { mode: 0o700 })

// Carry forward immutable evidence and content. Never edit or link to an active batch.
function archive(expected, source) {
  assert.match(expected, /^[a-f0-9]{64}$/)
  const dest = path.join(out, expected)
  if (fs.existsSync(dest)) return fs.readFileSync(dest)
  assert.ok(fs.lstatSync(source).isFile(), 'expected regular file')
  const bytes = fs.readFileSync(source)
  assert.equal(digest(bytes), expected, 'previous bundle changed')
  fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL | fs.constants.COPYFILE_FICLONE)
  assert.equal(digest(fs.readFileSync(dest)), expected)
  return bytes
}
if (mode) {
  assert.equal(batch.schema, 2)
  assert.equal(batch.status, 'approved')
  assert.equal(typeof batch.batch, 'string')
  assert.match(batch.batch, /^[a-z0-9][a-z0-9-]{0,63}$/)
  assert.ok(batch.pages.length)
  const previous = hash => archive(hash, path.join(previousDir, hash))
  let prior = JSON.parse(archive(batch.previous, path.join(previousDir, 'manifest.json')))
  let lastPlan = Number(prior.items.at(-1).plan.slice(1))
  let lastTime = Date.parse(prior.items.at(-1).slot)
  const ids = new Set([batch.batch])
  while (true) {
    for (const item of prior.items) {
      slugs.add(item.slug)
      previous(item.contents)
      for (const baseline of Object.values(item.baselines)) {
        for (const hash of Object.values(baseline.assets)) previous(hash)
      }
    }
    if (!prior.previous) break
    assert.ok(!ids.has(prior.batch), 'repeated batch')
    ids.add(prior.batch)
    prior = JSON.parse(previous(prior.previous))
  }
  for (const page of batch.pages) {
    assert.equal(page.plan, 'P' + (++lastPlan))
    assert.ok(!slugs.has(page.slug), 'already in catalogue')
    slugs.add(page.slug)
    const matches = lines.filter(line => dates.exec(line)[3] === page.plan)
    assert.equal(matches.length, 1, 'ambiguous plan')
    const match = pending.exec(matches[0])
    assert.ok(match, 'queue row already released or missing approval receipt')
    const [, date, time, plan, task, file] = match
    assert.equal(file, page.receipt)
    assert.equal(lines.filter(line => line.startsWith('| ' + date + ' ' + time + ' |')).length, 1, 'slot collision')
    assert.equal(page.slot, date + 'T' + time + ':00+08:00')
    const stamp = Date.parse(page.slot)
    assert.equal(new Date(stamp + 8 * 3600000).toISOString().slice(0, 16), date + 'T' + time)
    assert.ok(stamp >= lastTime + 30 * 60000, 'overlapping slot')
    lastTime = stamp
    approved.set(plan, page)
    rows.push({ slot: page.slot, plan, task, filename: file })
  }
} else {
  for (const day of ['11', '12']) {
    const approval = load(path.join(workspace, 'reading-approval-2026-12-' + day + '.json'))
    for (const row of approval.pages) approved.set(row.plan, { ...row, day })
  }
  for (const line of lines) {
    const match = pending.exec(line)
    if (!match) continue
    const [, date, time, plan, task, filename] = match
    assert.match(time, /^(08|22):00$/)
    assert.equal(plan, 'P' + String(8 + rows.length).padStart(2, '0'))
    rows.push({ slot: date + 'T' + time + ':00+08:00', plan, task, filename })
  }
  assert.equal(rows.length, 23)
}
const items = []
for (const { slot, plan, task, filename } of rows) {
  const preview = grouped ? previewRoot : path.join(previewRoot, plan)
  const { loadEdition } = await import(pathToFileURL(path.join(preview, 'src/site/edition.js')))
  const catalogue = load(path.join(preview, 'src/site/books/catalog.json'))
  const approval = approved.get(plan)
  const { slug, task: owner, editionHashes, assetHashes, day } = approval
  assert.equal(owner, task)
  assert.match(slug, /^[a-z0-9-]+$/)
  const dirs = fs.readdirSync(tasks).filter(d => d.startsWith(task + '-'))
  assert.equal(dirs.length, 1)
  const receipt = load(path.join(tasks, dirs[0], filename))
  if (mode) {
    assert.equal(receipt.checksPassed, true)
    assert.equal(receipt.pages.length, 2)
    assert.deepEqual(receipt.exceptions, approval.exceptions)
    assert.ok(Array.isArray(receipt.exceptions))
    assert.match(approval.snapshot, /^[\w-]+\.json$/)
    const snapshot = load(path.join(tasks, dirs[0], approval.snapshot))
    assert.equal(snapshot.artifactSha256, approval.artifactSha256)
    assert.equal(receipt.artifactSha256, approval.artifactSha256)
    const key = preview + ':' + snapshot.artifactSha256
    if (!verifiedSnapshots.has(key)) {
      await verifyArtifact(path.join(preview, 'dist'), snapshot)
      verifiedSnapshots.add(key)
    }
  }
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
    let edition = await loadEdition(url)
    const hash = editionDigest(edition)
    assert.equal(hash, editionHashes[locale], plan + ' ' + locale)
    assert.equal(hash, receipt.pages.find(row => row.path === url).editionHash)
    assert.deepEqual(publicAssets(edition).sort(), Object.keys(assetHashes).sort())
    if (mode) {
      assert.equal(edition.pageId, slug)
      assert.equal(edition.version, receipt.version)
      assert.equal(digest(fs.readFileSync(path.join(preview, 'dist/documents', url + '.html'))),
        receipt.pages.find(row => row.path === url).htmlSha256)
    }
    // Recreate the loader's order. A guide without contentVersion gets it on
    // the catalogue summary, before hydration appends the guide payload.
    if (edition.contentKind === 'guide') {
      const summary = { ...book, ...release }
      const localized = locale === 'zh-cn' ? summary.localized[locale] : {}
      const assembled = { ...summary, ...localized, locale, path: url, guide: edition.guide }
      assert.deepEqual(assembled, { ...edition, ...release })
      edition = assembled
    } else {
      edition = { ...edition, ...release }
    }
    const baseline = {
      editionSha256: editionDigest(edition), reviewedPreviewSha256: hash,
      reviewEvidence: mode ? batch.batch + ' ' + plan + ' ' + approval.artifactSha256 : 'REQ-015 ' + plan + ' approved 2026-12-' + day,
      assets: assetHashes,
    }
    if (edition.contentKind === 'guide') {
      assert.ok(mode, 'Guides require a verified review snapshot')
      assert.deepEqual(approval.exceptions, [], 'Unexpected guide exception')
      baseline.contentKind = 'guide'
      baseline.excerptCount = edition.guide.excerpts.length
      baseline.anchor = edition.guide.excerpts[0].id
    } else {
      Object.assign(baseline, {
        anchor: edition.paragraphs[0].id, paragraphCount: edition.paragraphs.length,
        reviewedGaps: {}, deferredMaterials: [], materialDecision: 'Keep approved same-edition coverage only',
      })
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
      if (mode) {
        const gaps = ['plain', 'audio'].filter(key => baseline.reviewedGaps[key].length)
        if (baseline.coverOrigin === 'generated') gaps.push('cover')
        assert.deepEqual(gaps.sort(), [...approval.exceptions].sort(), 'material exception not approved')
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
const manifest = mode ? { schema: 2, batch: batch.batch, previous: batch.previous, items } : { items }
const data = JSON.stringify(manifest, null, 2)
fs.writeFileSync(path.join(out, 'manifest.json'), data, { flag: 'wx' })
console.log('Manifest SHA-256', digest(data))
