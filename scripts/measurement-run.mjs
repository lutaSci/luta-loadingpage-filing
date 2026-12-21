// Generate a short-lived marker locally. Do not pass bearer URLs or user identifiers.
import { randomBytes } from 'node:crypto'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { url: { type: 'string', default: 'https://lutaai.com/' } } })
const target = new URL(values.url)
if (target.origin !== 'https://lutaai.com' || target.hash || target.username || target.password
    || target.searchParams.has('state') || target.searchParams.has('traffic_purpose')) {
    throw Error('Use a public HTTPS website link without credentials, signed state, traffic overrides or fragments')
}
const run = Date.now() + '-' + randomBytes(8).toString('hex')
target.hash = 'luta-test=' + run
console.log(JSON.stringify({ run, start: target.href, end: 'https://lutaai.com/#luta-test=off',
    startWithinSeconds: 120, expiresAt: new Date(Number(run.slice(0, 13)) + 900000).toISOString() }))
