import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from '@playwright/test'
import { start } from './mock.mjs'

const library = '/global/zh-tw/sutras'
const heart = library + '/heart-sutra'

let browser
test.before(async () => { browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || undefined }) })
test.after(async () => browser?.close())

async function open(t, width, javaScriptEnabled = true) {
  const app = await start(t)
  const context = await browser.newContext({
    javaScriptEnabled, locale: 'zh-TW', serviceWorkers: 'block', viewport: { width, height: 860 },
  })
  t.after(() => context.close())
  const errors = [], json = []
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== app.origin) return route.abort()
    if (url.pathname.startsWith('/reading-data/')) json.push(url.pathname)
    if (/^\/(assets|reading-media|reading-sources|site-media)\//.test(url.pathname)) {
      const built = 'dist-website' + url.pathname
      return route.fulfill({ path: existsSync(built) ? built : 'public' + url.pathname })
    }
    return route.continue()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', message => {
    if (/hydration|Minified React error/i.test(message.text())) errors.push(message.text())
  })
  return { ...app, page, errors, json }
}

for (const width of [390, 1280]) {
  test('hydrate, search, open and switch scripts from a single revision at width ' + width, async t => {
    const { page, origin, data, errors, json } = await open(t, width)
    const count = data.catalog.length
    await page.goto(origin + '/')
    await page.getByRole('button', { name: '僅必要', exact: true }).click()
    assert.equal(await page.locator('#reading-directory a').count(), 2 * count)
    if (width < 500) {
      await page.locator('.site-menu-button').click()
      await page.locator('.site-mobile-menu .all-readings').click()
    } else {
      await page.getByRole('button', { name: '經書選單' }).press('Enter')
      await page.locator('#site-book-links .all-readings').click()
    }
    await page.waitForURL(origin + library)
    await page.getByRole('searchbox').fill('心經')
    await page.locator('.library-count').getByText(/1 筆/).waitFor()
    await page.locator('.library-photo').click()
    await page.locator('.reader-toolbar-slot[style]').waitFor()
    assert.equal(page.url(), origin + heart)
    assert.equal(await page.locator('[data-sutra-paragraph]').count(), 7)
    await page.getByRole('button', { name: '白話', exact: true }).click()
    assert.equal(await page.locator('.plain-text:visible').count(), 7)
    await page.locator('#listen').click()
    await page.waitForFunction(() => document.querySelector('audio').currentTime > 0)
    data.status = 503
    await page.locator('.script-switch').click()
    await page.waitForURL(origin + heart.replace('tw', 'cn') + '#*')
    await page.waitForFunction(() => document.documentElement.lang === 'zh-CN')
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://lutaai.com' + heart.replace('tw', 'cn'))
    assert.equal(await page.locator('.plain-text:visible').count(), 7)
    assert.equal(await page.locator('audio').evaluate(a => a.paused), false)
    assert.deepEqual(json, [])
    assert.deepEqual(errors, [])
    data.status = null
    data.catalog.shift()
    data.revision++
    assert.equal((await page.reload()).status(), 404)
    assert.equal(await page.locator('[data-sutra-paragraph]').count(), 0)
  })
}

test('one click retries failed audio when paused is false', async t => {
  const { page, origin, data, errors } = await open(t, 390)
  const url = origin + data.books['heart-sutra'].audio.src
  await page.route(url, route => route.abort(), { times: 1 })
  await page.goto(origin + heart)
  await page.getByRole('button', { name: '僅必要', exact: true }).click()
  await page.locator('#listen').click()
  await page.locator('.reading-player [role=status]').waitFor()

  // WebKit can leave paused false after a failed initial load.
  const audio = page.locator('audio')
  await audio.evaluate(el => Object.defineProperty(el, 'paused', { configurable: true, value: false }))
  await Promise.all([
    page.waitForRequest(url),
    page.getByRole('button', { name: '播放朗讀' }).click(),
  ])
  await audio.evaluate(el => delete el.paused)
  await page.waitForFunction(() => {
    const el = document.querySelector('audio')
    return !el.paused && el.currentTime > 0
  })
  assert.deepEqual(errors, [])
})

test('links, paragraph anchors and text work without JavaScript', async t => {
  const { page, origin, data } = await open(t, 390, false)
  await page.goto(origin + '/?locale=zh-cn')
  assert.equal(await page.locator('#reading-directory a').count(), data.catalog.length * 2)
  await page.locator('#reading-directory a[href="' + heart + '"]').click()
  assert.equal(await page.locator('[data-sutra-paragraph]').count(), 7)
  assert.equal(await page.locator('#preface-2').count(), 1)
})

test('unusable snapshot preserves server text and links', async t => {
  const { page, origin, errors } = await open(t, 1280)
  await page.route(origin + heart, async route => {
    const response = await route.fetch()
    const body = (await response.text()).replace('name="website-revision" content="1"', 'name="website-revision" content="0"')
    await route.fulfill({ response, body })
  })
  await page.goto(origin + heart, { waitUntil: 'networkidle' })
  assert.equal(await page.locator('[data-sutra-paragraph]').count(), 7)
  assert.equal(await page.locator('.reader-toolbar-slot[style]').count(), 0)
  assert.ok(await page.locator('.site-footer a[href="' + library + '/diamond-sutra"]').count())
  assert.deepEqual(errors, [])
})

test('shared sentence opens on a fresh document and the download dialog stays accessible', async t => {
  const { page, origin, errors } = await open(t, 1280)
  await page.goto(origin + heart)
  await page.getByRole('button', { name: '僅必要', exact: true }).click()
  const source = page.locator('.sutra-text [aria-pressed]').nth(3)
  const id = await source.getAttribute('id')
  await source.click()
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async text => { window.copiedQuote = text },
    } })
  })
  await page.getByRole('button', { name: '更多選句操作', exact: true }).click()
  await page.getByRole('button', { name: '複製經句連結', exact: true }).click()
  const link = await page.evaluate(() => window.copiedQuote)
  assert.ok(link.includes(heart + '#' + id))
  const recipient = await page.context().newPage()
  await recipient.goto(origin + heart + '#' + id)
  await recipient.locator('.reader-toolbar-slot[style]').waitFor()
  await recipient.locator('#' + id + '[aria-pressed="true"]').waitFor()
  await recipient.locator('.site-header-end .site-action').click()
  await recipient.locator('#handoff-title').waitFor()
  await recipient.locator('button.site-close').click()
  assert.deepEqual(errors, [])
})
