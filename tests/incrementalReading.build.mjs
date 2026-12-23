import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const hasPython3 = spawnSync('python3', ['--version'], { stdio: 'ignore' }).status === 0

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function prepareIncrementalFixture(work) {
  const booksDir = path.join(work, 'books')
  mkdirSync(booksDir, { recursive: true })

  const baseCatalog = JSON.parse(readFileSync(path.join(repoRoot, 'src/site/books/catalog.json'), 'utf8'))
  for (const item of baseCatalog) {
    copyFileSync(
      path.join(repoRoot, 'src/site/books', `${item.pageId}.json`),
      path.join(booksDir, `${item.pageId}.json`),
    )
  }
  const cat1Path = path.join(work, 'catalog-1.json')
  writeFileSync(cat1Path, JSON.stringify(baseCatalog, null, 2))

  // Add a brand-new sutra backed by external content-addressed static.lutaai.co URLs.
  const template = structuredClone(baseCatalog.find(item => item.pageId === 'rebirth-dharani'))
  const sampleBook = JSON.parse(readFileSync(path.join(repoRoot, 'src/site/books/rebirth-dharani.json'), 'utf8'))
  const slug = 'oss-decoupled-sutra'
  const fakeXmlSha = sha256(Buffer.from('<TEI/>'))
  const fakeCoverSha = sha256(Buffer.from('fake-jpg'))
  const fakeXmlUrl = `https://static.lutaai.co/website-reading/sources/${fakeXmlSha}.xml`
  const fakeCoverUrl = `https://static.lutaai.co/website-reading/media/${fakeCoverSha}.jpg`

  const added = {
    ...template,
    pageId: slug,
    path: `/global/zh-tw/sutras/${slug}`,
    reviewStatus: 'approved',
    sourceDownload: fakeXmlUrl,
    sourceSha256: fakeXmlSha,
    resources: {
      ...template.resources,
      catalog: {
        ...template.resources.catalog,
        cover: fakeCoverUrl,
      },
    },
  }
  writeFileSync(path.join(booksDir, `${slug}.json`), JSON.stringify(sampleBook))
  const cat2Path = path.join(work, 'catalog-2.json')
  writeFileSync(cat2Path, JSON.stringify([...baseCatalog, added], null, 2))

  return { baseCatalog, booksDir, cat1Path, cat2Path, slug, fakeXmlUrl }
}

function assertRenderedRelease(liveDir, r1Dir, r2Dir, slug, fakeXmlUrl) {
  const twHtml = readFileSync(path.join(liveDir, `documents/global/zh-tw/sutras/${slug}.html`), 'utf8')
  const cnHtml = readFileSync(path.join(liveDir, `documents/global/zh-cn/sutras/${slug}.html`), 'utf8')
  assert.ok(twHtml.includes(`rel="canonical" href="https://lutaai.com/global/zh-tw/sutras/${slug}"`))
  assert.ok(cnHtml.includes(`rel="canonical" href="https://lutaai.com/global/zh-cn/sutras/${slug}"`))
  assert.ok(twHtml.includes(fakeXmlUrl))
  assert.ok(!existsSync(path.join(liveDir, 'reading-media')))
  assert.ok(!existsSync(path.join(liveDir, 'reading-sources')))

  const sitemap = readFileSync(path.join(liveDir, 'sitemap.xml'), 'utf8')
  assert.ok(sitemap.includes(`https://lutaai.com/global/zh-tw/sutras/${slug}</loc>`))
  assert.ok(sitemap.includes(`https://lutaai.com/global/zh-cn/sutras/${slug}</loc>`))
  const llms = readFileSync(path.join(liveDir, 'llms.txt'), 'utf8')
  assert.ok(llms.includes(`global/zh-tw/sutras/${slug}`))

  // Verify historical book JSONs share the exact same inode across rev-1 and rev-2 (zero duplication).
  const r1Book = lstatSync(path.join(r1Dir, 'reading-data/books/diamond-sutra.json'))
  const r2Book = lstatSync(path.join(r2Dir, 'reading-data/books/diamond-sutra.json'))
  assert.equal(r1Book.ino, r2Book.ino)
}

test('incremental-reading renders a brand-new OSS-backed sutra without vite build and hardlinks immutable books', () => {
  const work = mkdtempSync(path.join(os.tmpdir(), 'luta-inc-node-'))
  try {
    const store = path.join(work, 'content-store')
    const editionsStore = path.join(store, 'editions')
    const r1Dir = path.join(store, 'releases', 'rev-1')
    const r2Dir = path.join(store, 'releases', 'rev-2')
    mkdirSync(path.join(store, 'releases'), { recursive: true })
    const { baseCatalog, booksDir, cat1Path, cat2Path, slug, fakeXmlUrl } = prepareIncrementalFixture(work)

    const runRender = (catalogPath, outRelease) => {
      const res = spawnSync(
        process.execPath,
        [
          path.join(repoRoot, 'scripts/incremental-reading.mjs'),
          '--program-dir', repoRoot,
          '--catalog', catalogPath,
          '--books-dir', booksDir,
          '--editions-store', editionsStore,
          '--out-release', outRelease,
        ],
        { cwd: repoRoot, encoding: 'utf8' },
      )
      assert.equal(res.status, 0, res.error?.message || res.stderr || res.stdout)
      return JSON.parse(res.stdout)
    }

    const r1 = runRender(cat1Path, r1Dir)
    assert.equal(r1.catalogCount, baseCatalog.length)

    const r2 = runRender(cat2Path, r2Dir)
    assert.equal(r2.catalogCount, baseCatalog.length + 1)

    assertRenderedRelease(r2Dir, r1Dir, r2Dir, slug, fakeXmlUrl)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
})

test(
  'incremental_publish CLI promotes a brand-new OSS-backed sutra, prunes old releases, and rolls back atomically',
  { skip: hasPython3 ? false : 'python3 not installed in minimal Node build environment' },
  () => {
    const work = mkdtempSync(path.join(os.tmpdir(), 'luta-inc-e2e-'))
    try {
      const store = path.join(work, 'content-store')
      const { baseCatalog, booksDir, cat1Path, cat2Path, slug, fakeXmlUrl } = prepareIncrementalFixture(work)

      const runPub = (args) => {
        const res = spawnSync('python3', ['-B', path.join(repoRoot, 'ops/reading/incremental_publish.py'), ...args], {
          cwd: repoRoot,
          encoding: 'utf8',
        })
        assert.equal(res.status, 0, res.error?.message || res.stderr || res.stdout)
        return JSON.parse(res.stdout)
      }

      const r1 = runPub([
        'publish',
        '--program-dir', repoRoot,
        '--content-store', store,
        '--catalog', cat1Path,
        '--books-dir', booksDir,
        '--release-id', 'rev-1',
        '--keep-releases', '2',
      ])
      assert.equal(r1.releaseId, 'rev-1')
      assert.equal(r1.catalogCount, baseCatalog.length)
      assert.equal(readlinkSync(path.join(store, 'current')), 'releases/rev-1')

      const r2 = runPub([
        'publish',
        '--program-dir', repoRoot,
        '--content-store', store,
        '--catalog', cat2Path,
        '--books-dir', booksDir,
        '--release-id', 'rev-2',
        '--keep-releases', '2',
      ])
      assert.equal(r2.releaseId, 'rev-2')
      assert.equal(r2.previous, 'rev-1')
      assert.equal(r2.catalogCount, baseCatalog.length + 1)
      assert.equal(readlinkSync(path.join(store, 'current')), 'releases/rev-2')

      assertRenderedRelease(
        path.join(store, 'current'),
        path.join(store, 'releases/rev-1'),
        path.join(store, 'releases/rev-2'),
        slug,
        fakeXmlUrl,
      )

      // Verify rev-3 prunes rev-1 under keep-releases=2, and atomic rollback restores rev-2.
      const r3 = runPub([
        'rebuild-shell',
        '--program-dir', repoRoot,
        '--content-store', store,
        '--release-id', 'rev-3',
        '--keep-releases', '2',
      ])
      assert.deepEqual(r3.pruned, ['rev-1'])
      assert.ok(!existsSync(path.join(store, 'releases/rev-1')))
      assert.equal(readlinkSync(path.join(store, 'current')), 'releases/rev-3')

      const rb = runPub(['rollback', '--content-store', store])
      assert.equal(rb.current, 'rev-2')
      assert.equal(readlinkSync(path.join(store, 'current')), 'releases/rev-2')
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  },
)
