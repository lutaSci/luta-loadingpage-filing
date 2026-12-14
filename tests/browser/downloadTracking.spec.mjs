import { expect, test } from '@playwright/test'
import { config } from '../../src/config/index.js'

const heart = '/global/zh-tw/sutras/heart-sutra'
const home = '/global/zh-cn'
const ios = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 Version/17.6 Mobile/15E148 Safari/604.1'
const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'
const origin = 'https://lutaai.com'
const fallback = '.download-fallback'
const dialog = 'dialog.download-modal[open]'
const apple = config.downloads.appStoreGlobal
const google = config.downloads.googlePlay

test.use({ offline: true, serviceWorkers: 'block' })

// Simulate the production origin using only the build on disk. No external requests.
async function openPage(page, path, scripts = true) {
  let resume
  const gate = new Promise(resolve => { resume = resolve })
  await page.context().route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === path) {
      const folder = path === heart ? 'dist/documents' : 'dist'
      return route.fulfill({ path: folder + path + '.html', contentType: 'text/html; charset=utf-8' })
    }
    if (!/^\/assets\/[\w.-]+\.(js|css)$/.test(url.pathname)) return route.abort()
    if (/\/DownloadDialog-.*\.js$/.test(url.pathname)) await gate
    return route.fulfill({ path: 'dist' + url.pathname })
  })
  await page.addInitScript(() => {
    window.handoffs = []
    window.open = url => { window.handoffs.push(url) }
    // Observe whether the application kept native navigation before blocking it here.
    window.addEventListener('click', event => {
      const link = event.target.closest('a[href]')
      if (!link || link.getAttribute('href').startsWith('#')) return
      if (!event.defaultPrevented) window.handoffs.push(link.href)
      event.preventDefault()
    })
  })
  await page.goto(origin + path + '?probe=private-marker', { waitUntil: 'domcontentloaded' })
  if (scripts) await page.waitForFunction(() => window.dataLayer?.some(e => e[1] === 'page_view'))
  return resume
}

const launch = page => page.locator('a[href="#download-app"]:visible').first().click()

async function check(page, path, expected) {
  const { clicks, handoffs } = await page.evaluate(() => ({
    clicks: window.dataLayer.filter(e => e[0] === 'event' && e[1] === 'website_download_cta_clicked').map(e => e[2]),
    handoffs: window.handoffs,
  }))
  expect(handoffs).toEqual(expected.map(([, href]) => href))
  expect(clicks).toHaveLength(expected.length)
  for (const [index, [target]] of expected.entries()) {
    const event = clicks[index]
    expect(event).toMatchObject({
      send_to: 'G-5QE6T3L0LD', cta_target: target, placement: 'website_download',
      locale: path === heart ? 'zh-TW' : 'zh-CN', page_location: origin + path,
    })
    expect(Object.keys(event).every(key => [
      'send_to', 'page_location', 'page_path', 'locale', 'cta_target',
      'placement', 'entry_type', 'route_market', 'device_os',
    ].includes(key))).toBe(true)
    expect(JSON.stringify(event)).not.toContain('private-marker')
  }
}

for (const path of [heart, home]) {
  test.describe(path, () => {
    if (path === heart) test.use({ userAgent: ios })
    test('store links track once during loading and after the dialog takes over', async ({ page }) => {
      const resume = await openPage(page, path)
      const expected = []
      const choose = async (element, target, url, keyboard = false) => {
        if (keyboard) await element.press('Enter')
        else await element.click()
        expected.push([target, url])
        await check(page, path, expected)
      }
      const pending = page.locator(fallback)
      try {
        await launch(page)
        await expect(pending).toBeVisible()
        await check(page, path, expected)
        for (let i = 0; i < 3; i++) {
          await choose(pending.locator('.site-action'), 'apple_store', apple, i === 1)
          await choose(pending.locator('.soft-action'), 'google_play', google, i === 1)
        }
      } finally {
        resume()
      }
      const ready = page.locator(dialog)
      await expect(ready).toBeVisible()
      await expect(pending).toBeHidden()
      await check(page, path, expected)
      for (let i = 0; i < 3; i++) {
        await choose(ready.locator('.site-action'), 'apple_store', apple, i === 1)
      }
      if (path === home) {
        await ready.getByText('Android', { exact: true }).click()
        await check(page, path, expected)
        for (let i = 0; i < 3; i++) {
          await choose(ready.locator('.site-action'), 'google_play', google, i === 1)
        }
      }
      await ready.locator('.site-close').click()
      await expect(ready).toBeHidden()
      await check(page, path, expected)
    })
  })
}

test.describe('Android', () => {
  test.use({ userAgent: android })
  test('the reader shortcut opens Google Play once', async ({ page }) => {
    const resume = await openPage(page, heart)
    resume()
    await launch(page)
    await check(page, heart, [['google_play', google]])
  })
})

test('a click at the loading boundary is never replayed by the dialog', async ({ page }) => {
  const resume = await openPage(page, home)
  await page.exposeFunction('resumeDialog', resume)
  try {
    await launch(page)
    const link = page.locator(fallback + ' .soft-action')
    await link.evaluate(a => a.addEventListener('click', () => window.resumeDialog(), { once: true }))
    await link.click()
    await expect(page.locator(dialog)).toBeVisible()
    await check(page, home, [['google_play', google]])
  } finally {
    resume()
  }
})

test('switching markets records only the final APK selection', async ({ page }) => {
  const resume = await openPage(page, home)
  resume()
  await launch(page)
  const ready = page.locator(dialog)
  await ready.getByText('Android', { exact: true }).click()
  await ready.locator('summary').click()
  await ready.getByRole('button', { name: /中国大陆/ }).first().click()
  await check(page, home, [])
  await ready.getByRole('button', { name: /官方 Android 安装包/ }).first().click()
  await check(page, home, [['apk', expect.stringContaining('utm_campaign=android_download')]])
})

test('source XML is not an app download', async ({ page }) => {
  const resume = await openPage(page, heart)
  resume()
  await page.locator('a[download][href$=".xml"]').first().click()
  await expect.poll(() => page.evaluate(() => window.handoffs)).toEqual([expect.stringMatching(/\.xml$/)])
  expect(await page.evaluate(() => window.dataLayer.filter(e => e[1] === 'website_download_cta_clicked'))).toHaveLength(0)
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false })
  test('both native links remain reachable', async ({ page }) => {
    const resume = await openPage(page, heart, false)
    resume()
    await launch(page)
    await expect(page.locator(fallback)).toBeVisible()
    await expect(page.locator(fallback + ' .site-action')).toHaveAttribute('href', apple)
    await expect(page.locator(fallback + ' .soft-action')).toHaveAttribute('href', google)
  })
})
