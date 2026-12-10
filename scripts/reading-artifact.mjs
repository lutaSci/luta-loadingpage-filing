import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
export async function artifactFiles(directory) {
  const files = {}
  async function visit(relative = '') {
    for (const entry of (await readdir(path.join(directory, relative), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      const name = path.posix.join(relative, entry.name)
      assert.ok(!entry.isSymbolicLink(), `Artifact contains symlink: ${name}`)
      if (entry.isDirectory()) await visit(name)
      else files[name] = hash(await readFile(path.join(directory, name)))
    }
  }
  await visit()
  assert.ok(Object.keys(files).length, 'Empty artifact')
  return files
}
export async function verifyArtifact(directory, receipt) {
  assert.equal(receipt.schemaVersion, 1)
  assert.equal(hash(JSON.stringify(receipt.files)), receipt.artifactSha256, 'Receipt checksum invalid')
  assert.deepEqual(await artifactFiles(directory), receipt.files, 'Artifact changed since review snapshot; re-review affected changes')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [action, receiptPath, directory = 'dist'] = process.argv.slice(2)
  assert.ok(['snapshot', 'verify'].includes(action) && receiptPath, 'Usage: node scripts/reading-artifact.mjs snapshot|verify <receipt.json> [dist]')
  if (action === 'snapshot') {
    const files = await artifactFiles(directory)
    const receipt = {
      schemaVersion: 1, state: 'pending_review',
      createdAt: new Date().toISOString(),
      sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      sourceDirty: Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()),
      artifactSha256: hash(JSON.stringify(files)), files,
    }
    await writeFile(receiptPath, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' })
    console.log('Review snapshot saved; pending human review, not release approval: ' + receiptPath)
  } else {
    await verifyArtifact(directory, JSON.parse(await readFile(receiptPath, 'utf8')))
    console.log('Artifact matches the review snapshot. This check does not grant content or release approval.')
  }
}
