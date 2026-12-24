import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const config = readFileSync(new URL('../ops/website/nginx.conf', import.meta.url), 'utf8')
// Nginx tests regex locations in order against the decoded URI.
const locations = [...config.matchAll(/^    location ~ ([^ "]+) \{([\s\S]*?)\}/gm)]
  .map(([, pattern, action]) => ({ regex: new RegExp(pattern), action }))
const match = path => locations.find(({ regex }) => regex.test(decodeURIComponent(path)))?.action

test('private staging paths cannot reach the site or the legacy asset root', () => {
  for (const prefix of ['', '/assets', '/site-media', '/reading-media', '/reading-sources']) {
    for (const suffix of ['/.staging/file.jpg', '/%2estaging/file.xml', '/nested/.private/cover.png', '/.hidden.mp3']) {
      assert.match(match(prefix + suffix) || '', /return 404/, prefix + suffix)
    }
  }
})

test('the public discovery endpoint and regular versioned assets still work', () => {
  assert.match(match('/.well-known/ard.json'), /renderer/)
  for (const path of ['/assets/site.v2.js', '/site-media/photos/1.webp', '/reading-media/voice.mp3', '/reading-sources/text.xml']) {
    assert.match(match(path), /try_files \$uri @old_asset/)
  }
})
