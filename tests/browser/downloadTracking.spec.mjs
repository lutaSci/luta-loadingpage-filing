import { readFileSync } from 'node:fs'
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
const viewed = 'website_download_option_viewed'
const clicked = 'website_download_cta_clicked'
const pathEnabled = process.env.VITE_POSTHOG_DOWNLOAD_PATH === 'true'
const posthogStub = `
  let clean
  export default {
    init(_, options) { clean = options.before_send },
    capture(event, properties) { window.observed.push(clean({ event, properties })) },
  }
`

const events = (page, name) => page.evaluate(event => window.observed
  .filter(row => row.event === event)
  .map(row => [row.properties.cta_target, row.properties.download_path ?? null]), name)
const pair = (target, path) => [target, pathEnabled ? path : null]
const afterPaint = page => page.evaluate(() => new Promise(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))

test.use({ offline: true, serviceWorkers: 'block' })

// Simulate the production origin using only the build on disk. No external requests.
async function openPage(page, path, scripts = true, query = '?probe=private-marker') {
  const manifest = JSON.parse(readFileSync('dist/.vite/manifest.json', 'utf8'))
  const sdk = '/' + manifest['node_modules/posthog-js/dist/module.js'].file
  let resume
  const gate = new Promise(resolve => { resume = resolve })
  await page.context().route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === sdk) return route.fulfill({ body: posthogStub, contentType: 'text/javascript' })
    if (url.pathname === path) {
      const folder = path === heart || path.endsWith('/about-luta') ? 'dist/documents' : 'dist'
      return route.fulfill({ path: folder + path + '.html', contentType: 'text/html; charset=utf-8' })
    }
    if (!/^\/assets\/[\w.-]+\.(js|css)$/.test(url.pathname)) return route.abort()
    if (/\/DownloadDialog-.*\.js$/.test(url.pathname)) await gate
    return route.fulfill({ path: 'dist' + url.pathname })
  })
  await page.addInitScript(() => {
    window.observed = []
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
  await page.goto(origin + path + query, { waitUntil: 'domcontentloaded' })
  if (scripts) {
    // Analytics initializes without a paint. Poll even when WebKit stops requesting frames.
    await page.waitForFunction(() => window.dataLayer?.some(e => e[1] === 'page_view')
      && window.observed.some(e => e.event === 'website_page_viewed'), null, { polling: 100, timeout: 6000 })
    if (!query.endsWith('#download-app')) expect(await events(page, viewed)).toEqual([])
    expect(await page.evaluate(() => window.observed[0].properties.download_path)).toBeUndefined()
  }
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
  await expect.poll(async () => (await events(page, clicked)).map(row => row[0]))
    .toEqual(expected.map(([target]) => target))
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
        await expect.poll(async () => (await events(page, viewed)).sort()).toEqual([
          pair('apple_app_store', 'fallback'), pair('google_play', 'fallback'),
        ])
        await check(page, path, expected)
        for (let i = 0; i < 3; i++) {
          await choose(pending.locator('.site-action'), 'apple_app_store', apple, i === 1)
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
        await choose(ready.locator('.site-action'), 'apple_app_store', apple, i === 1)
      }
      if (path === home) {
        await ready.getByText('Android', { exact: true }).click()
        await check(page, path, expected)
        for (let i = 0; i < 3; i++) {
          await choose(ready.locator('.site-action'), 'google_play', google, i === 1)
        }
      }
      // Moving the same options to the dialog does not start another round.
      await afterPaint(page)
      expect((await events(page, viewed)).sort()).toEqual([
        pair('apple_app_store', 'fallback'), pair('google_play', 'fallback'),
      ])
      expect(await events(page, clicked)).toEqual(expected.map(([target], i) =>
        pair(target, i < 6 ? 'fallback' : 'dialog')))
      await ready.locator('.site-close').click()
      await expect(ready).toBeHidden()
      await check(page, path, expected)
      await launch(page)
      await expect(ready).toBeVisible()
      await expect.poll(() => events(page, viewed)).toHaveLength(3)
      expect((await events(page, viewed)).at(-1)).toEqual(pair('apple_app_store', 'dialog'))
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
    await afterPaint(page)
    expect(await events(page, viewed)).toEqual([])
    expect(await events(page, clicked)).toEqual([pair('google_play', 'direct')])
  })
})

for (const stage of ['loading', 'ready']) {
  test(`closing #download-app while ${stage} releases the page without a click`, async ({ page }) => {
    const resume = await openPage(page, home, true, '?probe=private-marker#download-app')
    try {
      await expect.poll(() => events(page, viewed)).toHaveLength(2)
      if (stage === 'ready') resume()
      const panel = page.locator(stage === 'ready' ? dialog : fallback)
      await expect(panel).toBeVisible()
      await expect(page.locator('html')).toHaveCSS('overflow', 'hidden')
      await panel.locator('.site-close').click()
    } finally {
      resume()
    }
    await expect(page).toHaveURL(origin + home + '?probe=private-marker')
    await expect(page.locator(dialog)).toBeHidden()
    await expect(page.locator(fallback)).toBeHidden()
    await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden')
    await afterPaint(page)
    expect(await events(page, viewed)).toHaveLength(2)
    await check(page, home, [])
    await launch(page)
    await expect(page.locator(dialog)).toBeVisible()
    await expect.poll(() => events(page, viewed)).toHaveLength(3)
    await check(page, home, [])
  })
}

test('an interrupted dialog keeps the article and retries without replaying the native click', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  let interrupt
  const pending = new Promise(resolve => { interrupt = resolve })
  await page.route('**/assets/DownloadDialog-*.js', async route => {
    await pending
    await route.abort('aborted')
  }, { times: 1 })
  const resume = await openPage(page, heart, true, '#download-app')
  const panel = page.locator(fallback)
  try {
    await expect.poll(() => events(page, viewed)).toHaveLength(2)
    await panel.locator('.site-action').click()
    await check(page, heart, [['apple_app_store', apple]])
  } finally {
    interrupt()
    resume()
  }
  const retry = panel.getByRole('button', { name: '再試一次' })
  await expect(retry).toBeVisible()
  await expect(page.locator('main')).toBeVisible()
  await expect(panel.locator('.site-action')).toHaveAttribute('href', apple)
  await retry.click()
  await expect(page.locator(dialog)).toBeVisible()
  await afterPaint(page)
  expect(await events(page, viewed)).toHaveLength(2)
  await check(page, heart, [['apple_app_store', apple]])
  await page.locator(dialog + ' .site-close').click()
  await expect(panel).toBeHidden()
  await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden')
  expect(errors).toEqual([])
})

test('failed loads stay closable and never expose global links in a restricted market', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('luta-download-market', 'cn'))
  const resume = await openPage(page, home)
  resume()
  await page.route('**/assets/DownloadDialog-*.js', route => route.abort('aborted'), { times: 2 })
  await launch(page)
  const panel = page.locator(fallback)
  const retry = panel.getByRole('button', { name: '重试' })
  await expect(retry).toBeVisible()
  await retry.click()
  await expect(retry).toBeVisible()
  await expect(panel.locator('.site-action')).toBeHidden()
  await panel.locator('.site-close').click()
  await expect(panel).toBeHidden()
  expect(await events(page, viewed)).toEqual([])
  await launch(page)
  await expect(page.locator(dialog)).toBeVisible()
  await check(page, home, [])
})

test('retrying an interrupted ask action preserves intent and hides store shortcuts', async ({ page }) => {
  const resume = await openPage(page, home)
  resume()
  // Chrome on Android can cache a rejected import for the lifetime of the page.
  let blocked
  await page.route('**/assets/DownloadDialog-*.js', route => {
    blocked ??= route.request().url()
    return route.request().url() === blocked ? route.fulfill({ status: 503 }) : route.fallback()
  })
  await page.locator('#scene-panel-3').click()
  await page.locator('#scenes a.slip.on').click()
  const panel = page.locator(fallback)
  await expect(panel).toBeVisible()
  await expect(panel.locator('.modal-actions a')).toHaveCount(0)
  expect(await events(page, viewed)).toEqual([])
  await panel.getByRole('button', { name: '重试' }).click()
  await expect(page.getByRole('dialog', { name: '在 App 问塔宝' })).toBeVisible()
  await check(page, home, [])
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
  expect(await events(page, clicked)).toEqual([pair('apk', 'dialog')])
})

test('source XML is not an app download', async ({ page }) => {
  const resume = await openPage(page, heart)
  resume()
  await page.locator('a[download][href$=".xml"]').first().click()
  expect(await events(page, clicked)).toEqual([])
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
    await page.locator(fallback + ' .site-close').click()
    await expect(page.locator(fallback)).toBeHidden()
    await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden')
  })
})

test('loading-only context hides fallback links, folded choices wait for expansion', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('luta-download-market', 'cn'))
  const resume = await openPage(page, home)
  try {
    await launch(page)
    await expect(page.locator('.download-fallback-status')).toBeVisible()
    await expect(page.locator(fallback + ' .site-action')).toBeHidden()
    await afterPaint(page)
    expect(await events(page, viewed)).toEqual([])
  } finally {
    resume()
  }
  const ready = page.locator(dialog)
  await expect(ready).toBeVisible()
  await expect.poll(() => events(page, viewed)).toEqual([pair('apple_app_store', 'dialog')])
  await ready.locator('summary').click()
  await ready.locator('details .modal-actions button').first().click()
  await expect.poll(async () => (await events(page, viewed)).sort()).toEqual([
    pair('apple_app_store', 'dialog'), pair('testflight_app', 'dialog'), pair('testflight_beta', 'dialog'),
  ])
  await ready.locator('summary').click()
  await ready.locator('summary').click()
  await afterPaint(page)
  expect(await events(page, viewed)).toHaveLength(3)
  await check(page, home, [])
})

test('foreground restoration observes visible options without IntersectionObserver', async ({ page }) => {
  await page.addInitScript(() => {
    delete window.IntersectionObserver
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
  })
  const resume = await openPage(page, home)
  try {
    await launch(page)
    await expect(page.locator(fallback)).toBeVisible()
    await afterPaint(page)
    expect(await events(page, viewed)).toEqual([])
    await page.evaluate(() => {
      delete document.visibilityState
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect.poll(() => events(page, viewed)).toHaveLength(2)
  } finally {
    resume()
  }
  await expect(page.locator(dialog)).toBeVisible()
  await afterPaint(page)
  expect(await events(page, viewed)).toHaveLength(2)
})

test.describe('Android with a saved mainland market', () => {
  test.use({ userAgent: android })
  test('the APK shortcut and manual picker keep their own paths', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('luta-download-market', 'cn'))
    const resume = await openPage(page, home)
    resume()
    const apk = ['apk', expect.stringContaining('utm_campaign=android_download')]
    await launch(page)
    await check(page, home, [apk])
    expect(await events(page, viewed)).toEqual([])
    await page.locator('#download-options').click()
    await expect.poll(() => events(page, viewed)).toEqual([pair('apk', 'dialog')])
    await page.locator(dialog + ' .site-action').click()
    await check(page, home, [apk, apk])
    expect(await events(page, clicked)).toEqual([pair('apk', 'direct'), pair('apk', 'dialog')])
  })
})

test('a throwing Google tag cannot prevent the store handoff or replay a click', async ({ page }) => {
  const resume = await openPage(page, home)
  resume()
  await launch(page)
  const ready = page.locator(dialog)
  await expect(ready).toBeVisible()
  await page.evaluate(() => { window.gtag = () => { throw Error('tag blocked') } })
  await ready.locator('.site-action').click()
  await expect.poll(() => events(page, clicked)).toEqual([pair('apple_app_store', 'dialog')])
  expect(await page.evaluate(() => window.handoffs)).toEqual([apple])
})

test('clipped option crosses the half-area threshold without a synthetic view on click', async ({ page }) => {
  const resume = await openPage(page, home)
  // Keep exactly 49px of a 100px link inside a clipping ancestor, then expose one more pixel.
  await page.addStyleTag({ content: `
    .download-fallback .modal-actions {
      position: relative; width: 100px; height: 100px; padding: 0; overflow: hidden;
    }
    .download-fallback .modal-actions .site-action {
      position: absolute; left: 51px; top: 0; width: 100px; height: 60px; min-width: 0;
      margin: 0; padding: 0; border: 0; transform: none; transition: none;
    }
    .download-fallback .modal-actions .soft-action { display: none; }
  ` })
  try {
    await launch(page)
    const link = page.locator(fallback + ' .site-action')
    await expect(link).toBeVisible()
    await afterPaint(page)
    await link.press('Enter')
    await check(page, home, [['apple_app_store', apple]])
    expect(await events(page, viewed)).toEqual([])
    await link.evaluate(node => { node.style.left = '50px' })
    await expect.poll(() => events(page, viewed)).toEqual([pair('apple_app_store', 'fallback')])
  } finally {
    resume()
  }
})

async function checkAppleEntry(page, entryType, count) {
  const appleEvents = await page.evaluate(() => ({
    observed: window.observed.filter(({ event, properties }) =>
      ['website_download_option_viewed', 'website_download_cta_clicked'].includes(event)
      && properties.cta_target === 'apple_app_store'
    ).map(({ event, properties }) => [event, properties.entry_type]),
    google: window.dataLayer.filter(args => args[1] === 'website_download_cta_clicked')
      .map(args => [args[2].cta_target, args[2].entry_type]),
  }))
  expect(appleEvents.observed).toEqual([[viewed, entryType], ...Array(count).fill([clicked, entryType])])
  expect(appleEvents.google).toEqual(Array(count).fill(['apple_app_store', entryType]))
}

for (const [query, entry] of [
  ['', 'direct'],
  ['?utm_source=fixture&utm_medium=referral&utm_campaign=private-marker', 'direct_utm'],
]) {
  test('Apple entry ' + entry + ' keeps the store URL and one event per action', async ({ page }) => {
    const resume = await openPage(page, home, true, query)
    try {
      await launch(page)
      await expect.poll(() => events(page, viewed)).toContainEqual(pair('apple_app_store', 'fallback'))
    } finally {
      resume()
    }
    const button = page.locator(dialog + ' .site-action')
    await expect(button).toBeVisible()
    for (const count of [1, 2]) {
      await button.click()
      await check(page, home, Array(count).fill(['apple_app_store', apple]))
      await checkAppleEntry(page, entry, count)
    }
  })
}

if (process.env.VITE_SMART_LINK_HOMEPAGE_SURFACE === 'true') {
  async function openAppleCatalog(page, regions, suffix = '') {
    const out = []
    await page.route(config.smartLink.installContextBase + '*', route => route.fulfill({
      headers: { 'access-control-allow-origin': origin },
      json: {
        link_id: 'fixture-link', traffic_purpose: 'production', campaign_target_market: 'global',
        options: regions.map(region => ({
          option_id: region === 'global' ? 'fixture-ios' : 'fixture-cn',
          channel: 'apple', platform: 'ios', region, status: 'available',
        })),
      },
    }))
    await page.route(config.smartLink.outBase + '/**', route => {
      out.push(new URL(route.request().url()).searchParams.get('option_id'))
      return route.fulfill({ status: 204 })
    })
    const resume = await openPage(page, home, true, '?state=fixture-only' + suffix)
    resume()
    await launch(page)
    await expect.poll(() => events(page, viewed)).toEqual([pair('apple_app_store', 'dialog')])
    return out
  }

  test('measurement run marks both website and distribution on short links', async ({ page }) => {
    const run = makeRun()
    const out = await openAppleCatalog(page, ['global'], '#luta-test=' + run)
    await page.locator(dialog + ' .site-action').click()
    await expect.poll(() => out).toEqual(['fixture-ios'])
    await checkMarked(page, run, 'shortlink', 'apple_app_store')
    await expect.poll(() => events(page, 'install_option_selected')).toHaveLength(1)
  })

  test('a catalog choice keeps its short-link target and one website CTA per selection', async ({ page }) => {
    const out = await openAppleCatalog(page, ['global'])
    await page.locator(dialog + ' .site-action').click()
    await expect.poll(() => out).toEqual(['fixture-ios'])
    expect(await events(page, clicked)).toEqual([pair('apple_app_store', 'dialog')])
    await checkAppleEntry(page, 'shortlink', 1)
    const selections = await page.evaluate(() => window.observed
      .filter(row => row.event === 'install_option_selected').map(row => row.properties))
    expect(selections).toMatchObject([{ option_id: 'fixture-ios' }])
    expect(selections[0]).not.toHaveProperty('download_path')
    expect(selections[0]).not.toHaveProperty('cta_target')
    const googleClicks = await page.evaluate(() => window.dataLayer
      .filter(args => args[1] === 'website_download_cta_clicked').map(args => args[2]))
    expect(googleClicks).toMatchObject([{ entry_type: 'shortlink', cta_target: 'apple_app_store' }])
    for (const key of ['download_path', 'option_id', 'link_id', 'state']) {
      expect(googleClicks[0]).not.toHaveProperty(key)
    }
    const pending = page.locator(dialog + ' .site-action')
    await expect(pending).toBeDisabled()
    await pending.evaluate(button => button.click())
    await afterPaint(page)
    expect(out).toEqual(['fixture-ios'])
    await checkAppleEntry(page, 'shortlink', 1)
    expect(await events(page, viewed)).toEqual([pair('apple_app_store', 'dialog')])
  })

  test.describe('short-link iOS market choices', () => {
    test.use({ userAgent: ios })

    const impressions = page => page.evaluate(() => window.observed
      .filter(row => row.event === 'website_download_option_viewed')
      .map(row => row.properties.route_market))

    test('a pending handoff never promotes or exposes the collapsed market', async ({ page }) => {
      const out = await openAppleCatalog(page, ['global', 'cn'])
      const primary = page.locator(dialog + ' .site-action')
      const firstLabel = await primary.innerText()
      expect(await impressions(page)).toEqual(['global'])
      await primary.click()
      await expect.poll(() => out).toEqual(['fixture-ios'])
      await afterPaint(page)
      expect(await impressions(page)).toEqual(['global'])
      await expect(primary).toHaveText(firstLabel)
      await expect(primary).toBeDisabled()
      await primary.evaluate(button => button.click())
      await afterPaint(page)
      await checkAppleEntry(page, 'shortlink', 1)
      expect(out).toEqual(['fixture-ios'])

      await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
      await expect(primary).toBeEnabled()
      await expect(primary).toHaveText(firstLabel)
      await afterPaint(page)
      await checkAppleEntry(page, 'shortlink', 1)
    })

    test('expanding other downloads exposes the other market once and allows choosing it', async ({ page }) => {
      const out = await openAppleCatalog(page, ['global', 'cn'])
      const alternatives = page.locator(dialog + ' .download-alternatives')
      await alternatives.locator('summary').click()
      await expect.poll(() => impressions(page)).toEqual(['global', 'cn'])
      await alternatives.locator('summary').click()
      await alternatives.locator('summary').click()
      await alternatives.locator('button.soft-action').first().click()
      await expect.poll(() => out).toEqual(['fixture-cn'])
      await afterPaint(page)
      expect(await impressions(page)).toEqual(['global', 'cn'])
      expect(await events(page, clicked)).toEqual([pair('apple_app_store', 'dialog')])
      expect(await page.evaluate(() => window.observed
        .filter(row => row.event === 'website_download_cta_clicked')
        .map(row => row.properties.route_market))).toEqual(['cn'])
    })
  })
}

const makeRun = () => Date.now() + '-0123456789abcdef'
async function checkMarked(page, run, entry, target) {
  await expect.poll(async () => (await events(page, clicked)).length).toBe(1)
  const { rows, ga } = await page.evaluate(() => ({
    rows: window.observed,
    ga: window.dataLayer.filter(r => r[0] === 'event').map(r => [r[1],r[2]]),
  }))
  expect(rows.map(row => row.event)).toContain('website_page_viewed')
  for (const row of rows) {
    expect(row.properties).toMatchObject({ is_test_traffic: true, test_run_id: run })
    expect(row.properties.$current_url).not.toContain(run)
    if (row.event.startsWith('website_')) expect(row.properties.entry_type).toBe(entry)
  }
  expect(ga.map(item => item[0])).toEqual(['page_view', clicked])
  for (const [, payload] of ga) expect(payload.is_test_traffic).toBe('true')
  expect(ga[1][1]).toMatchObject({ entry_type: entry, cta_target: target })
  expect(JSON.stringify(ga)).not.toContain(run)
  expect(page.url()).not.toContain(run)
}

for (const [query, entry] of [['', 'direct'], ['?utm_source=fixture', 'direct_utm']]) {
  test('measurement run preserves ' + entry + ' and stops without an extra visit', async ({ page }) => {
    const run = makeRun()
    const resume = await openPage(page, home, true, query + '#luta-test=' + run)
    try {
      await launch(page)
      await expect.poll(() => events(page, viewed)).toContainEqual(pair('apple_app_store', 'fallback'))
    } finally { resume() }
    await page.locator(dialog + ' .site-action').click()
    await checkMarked(page, run, entry, 'apple_app_store')
    expect(await page.evaluate(() => window.handoffs)).toEqual([apple])
    await page.goto(origin + home + query + '#luta-test=off')
    await expect(page.locator('body')).toContainText('本次測試已結束')
    expect(await page.evaluate(() => window.observed)).toEqual([])
    await page.reload()
    await expect.poll(() => events(page, 'website_page_viewed')).toHaveLength(1)
    expect(await page.evaluate(() => window.observed[0].properties)).not.toHaveProperty('is_test_traffic')
  })
}

test.describe('Android measurement run', () => {
  test.use({ userAgent: android })
  test('measurement run keeps direct Google Play without a fabricated exposure', async ({ page }) => {
    const run = makeRun()
    const resume = await openPage(page, heart, true, '#luta-test=' + run)
    resume()
    await launch(page)
    await checkMarked(page, run, 'direct', 'google_play')
    expect(await page.evaluate(() => window.handoffs)).toEqual([google])
    expect(await events(page, viewed)).toEqual([])
    expect(await events(page, clicked)).toEqual([pair('google_play', 'direct')])
  })
})

test('about store links measure visible options and preserve native destinations', async ({ page }) => {
  const path = home + '/about-luta'
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const resume = await openPage(page, path)
  const links = page.locator('#downloads .store-inline-link')
  await links.first().scrollIntoViewIfNeeded()
  await expect.poll(async () => (await events(page, viewed)).map(row => row[0]).sort())
    .toEqual(['apple_app_store', 'google_play'])
  await links.first().click()
  await links.last().click()
  await check(page, path, [['apple_app_store', apple], ['google_play', google]])
  resume()
})
