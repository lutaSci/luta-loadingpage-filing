import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Keep all optional imports, rendering and writes away from the tested dist.
// The scheduled publisher and normal image builder both export only dist/.
function install() {
  let temp
  try {
    temp = mkdtempSync('.llms-')
    const staged = join(temp, 'candidate')
    const original = join(temp, 'original')
    const result = spawnSync(process.execPath, [
      '--max-old-space-size=192', 'scripts/generate-llms.mjs', staged,
    ], { timeout: 10000, killSignal: 'SIGKILL', encoding: 'utf8' })
    if (result.error) throw result.error
    if (result.status !== 0 || result.stdout !== 'ready' || !statSync(join(staged, 'llms.txt')).size) {
      throw new Error(result.stderr?.trim().slice(0, 300) || 'incomplete candidate')
    }

    // A clean exit alone cannot prove that every page and asset made it across.
    const expected = readdirSync('dist', { recursive: true }).concat('llms.txt')
    assert.deepEqual(readdirSync(staged, { recursive: true }).sort(), expected.sort(), 'Incomplete site tree')
    renameSync('dist', original)
    try {
      renameSync(staged, 'dist')
    } catch (error) {
      renameSync(original, 'dist')
      throw error
    }
    console.log('[llms] installed directory and discovery links')
  } finally {
    // Keep the original recoverable if even restoring dist failed.
    if (temp && existsSync('dist')) rmSync(temp, { recursive: true, force: true })
  }
}

if (process.env.LUTA_LLMS_ENABLED === 'false') {
  console.log('[llms] disabled')
} else {
  try {
    install()
  } catch (error) {
    if (!existsSync('dist/index.html')) throw error
    console.warn('[llms] skipped:', error.message)
  }
}
