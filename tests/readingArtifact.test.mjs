import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { artifactFiles, verifyArtifact } from '../scripts/reading-artifact.mjs'

test('reviewed artifact rejects changed, missing and extra files', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'reading-artifact-test-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const original = '<p>固定的審閱內容</p>'
  await writeFile(path.join(directory, 'page.html'), original)
  const files = await artifactFiles(directory)
  const receipt = { schemaVersion: 1, files, artifactSha256: createHash('sha256').update(JSON.stringify(files)).digest('hex') }
  await verifyArtifact(directory, receipt)
  await writeFile(path.join(directory, 'page.html'), '<p>未審改寫</p>')
  await assert.rejects(verifyArtifact(directory, receipt), /Artifact changed/)
  await writeFile(path.join(directory, 'page.html'), original)
  await writeFile(path.join(directory, 'unreviewed.html'), 'new page')
  await assert.rejects(verifyArtifact(directory, receipt), /Artifact changed/)
  await rm(path.join(directory, 'page.html'))
  await assert.rejects(verifyArtifact(directory, receipt), /Artifact changed/)
})
