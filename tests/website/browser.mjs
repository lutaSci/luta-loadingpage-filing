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
  test('home keeps both reading menus and gates count instructions at width ' + width, async t => {
    const { page, origin, data, errors } = await open(t, width)
    const pageId = 'beginner-sutra-reading-guide'
    data.catalog.push({
      pageId, path: library + '/' + pageId, locale: 'zh-tw', contentKind: 'guide',
      title: 'Fixture', seo: { title: 'Fixture', description: 'Fixture' }, localized: { 'zh-cn': {} },
    })
    await page.goto(origin + '/global/zh-tw')
    await page.getByRole('button', { name: '僅必要', exact: true }).click()
    assert.equal(await page.locator('.footer-picks .footer-more').getAttribute('href'), library)
    assert.equal(await page.locator('.footer-guides .footer-more').getAttribute('href'), library + '#guides')
    assert.equal(await page.locator('#download-options').count(), 1)
    const button = page.locator('#features #reading-tip')
    const copy = page.locator('#count-copy')
    if (process.env.VITE_SEO_PREVIEW === '1') {
      await button.click()
      assert.equal(await button.getAttribute('aria-expanded'), 'true')
      assert.equal(await copy.isVisible(), true)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await button.click()
      assert.equal(await copy.isVisible(), false)
    } else {
      assert.equal(await button.count(), 0)
      assert.equal(await copy.count(), 0)
    }
    assert.deepEqual(errors, [])
  })

  test('hydrate, search, open and switch scripts from a single revision at width ' + width, async t => {
    const { page, origin, data, errors, json } = await open(t, width)
    await page.goto(origin + '/')
    await page.getByRole('button', { name: '僅必要', exact: true }).click()
    assert.equal(await page.locator('#reading-directory h3 a').count(), 3)
    assert.equal(await page.locator('.footer-picks a').count(), 6)
    assert.equal(await page.locator('.footer-picks .footer-more').getAttribute('href'), library)
    assert.equal(await page.locator('#try-reading .secondary').getAttribute('href'), library)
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

test('morning reading starts at the opening once and resumes across scripts', async t => {
  const { page, origin, errors } = await open(t, 390)
  const home = origin + '/global/zh-cn#remember'
  const action = page.locator('#remember .daily-action')
  const fourth = 'pT08p0848c1316'
  await page.goto(home)
  await page.getByRole('button', { name: '仅必要', exact: true }).click()
  await page.locator('#scene-panel-0').click()
  assert.equal(await action.getAttribute('href'), heart.replace('tw', 'cn') + '#pT08p0848c0601')
  await action.click()
  await page.locator('.reader-toolbar-slot[style]').waitFor()
  await page.goto(origin + heart + '#' + fourth)
  await page.locator('#' + fourth + '[data-current]').waitFor()
  await page.goto(home)
  await page.locator('#scene-panel-0').click()
  await action.click()
  await page.locator('.reader-toolbar-slot[style]').waitFor()
  assert.equal(page.url(), origin + heart.replace('tw', 'cn'))
  await page.locator('#' + fourth + '[data-current]').waitFor()
  await page.goto(origin + heart)
  await page.locator('#' + fourth + '[data-current]').waitFor()
  assert.deepEqual(errors, [])
})

test('homepage demo keeps the original passage and the scroll story works without motion', async t => {
  const { page, origin, errors } = await open(t, 1280)
  await page.goto(origin + '/global/zh-tw')
  await page.getByRole('button', { name: '僅必要', exact: true }).click()
  const tabs = page.locator('.heart-week [role=tab]')
  assert.equal(await tabs.count(), 7)
  await tabs.nth(1).click()
  assert.equal(await page.locator('.demo-citation').getAttribute('href'), heart + '#pT08p0848c2101-s1')
  await tabs.nth(1).press('End')
  assert.equal(await tabs.last().getAttribute('aria-selected'), 'true')
  await page.locator('.tale-toggle').click()
  await page.locator('.heart-week[data-stage="0"]').waitFor()
  const story = page.locator('.scroll-story')
  await story.evaluate(el => el.scrollIntoView({ behavior: 'instant' }))
  await page.waitForFunction(() => document.querySelector('.scroll-photo.second').style.opacity === '0')
  await page.evaluate(() => window.scrollBy({ top: innerHeight * 0.34, behavior: 'instant' }))
  await page.waitForFunction(() => document.querySelector('.scroll-photo.second').style.opacity === '1')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('.scroll-story:not([data-motion])').waitFor()
  assert.equal(await story.locator('.scroll-stage').evaluate(el => getComputedStyle(el).position), 'relative')
  assert.equal(await story.locator('.dictionary-entry').isVisible(), true)
  assert.equal(await story.locator('.suggested-question').isVisible(), true)
  assert.deepEqual(errors, [])
})

test('homepage audio uses the reader revision on demand, with a safe link on a mismatch', async t => {
  const { page, origin, data, json, errors } = await open(t, 390)
  await page.goto(origin + '/global/zh-cn')
  await page.getByRole('button', { name: '仅必要', exact: true }).click()
  const buttons = page.locator('#reading-directory .listen')
  assert.equal(await buttons.count(), 2)
  assert.deepEqual(json, [])
  await buttons.first().click()
  await page.waitForFunction(() => document.querySelector('.recording audio')?.currentTime > 0)
  assert.deepEqual(json, ['/reading-data/books/heart-sutra.json'])
  data.revision++
  await buttons.last().click()
  const link = page.locator('.recording a')
  await link.waitFor()
  assert.equal(await link.getAttribute('href'), '/global/zh-cn/sutras/diamond-sutra#listen')
  assert.equal(await page.locator('.recording audio').count(), 0)
  assert.deepEqual(errors, [])
})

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
  const { page, origin } = await open(t, 390, false)
  await page.goto(origin + '/?locale=zh-cn')
  assert.equal(await page.locator('#reading-directory h3 a').count(), 3)
  await page.locator('#reading-directory h3 a[href="' + heart.replace('tw', 'cn') + '"]').click()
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

test('covers reveal together, retry independently of reading and respect reduced motion', async t => {
  const { page, origin, errors } = await open(t, 390)
  const cover = page.locator('.home-directory .catalog-cover').first()
  let release
  const gate = new Promise(resolve => { release = resolve })
  await page.route('**/T0251-cover-*.webp', async route => {
    await gate
    await route.fulfill({ path: 'dist-website' + new URL(route.request().url()).pathname })
  })
  await page.goto(origin + '/global/zh-tw', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '僅必要', exact: true }).click()
  const face = cover.locator('.cover-face')
  assert.equal(await face.locator('img, b, :scope > span').count(), 3)
  assert.equal(await face.evaluate(node => getComputedStyle(node).opacity), '0')
  const size = await cover.evaluate(node => [node.offsetWidth, node.offsetHeight])
  release()
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.home-directory .cover-face')).opacity === '1')
  assert.deepEqual(await cover.evaluate(node => [node.offsetWidth, node.offsetHeight]), size)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/T0251-cover-*.webp', route => route.abort())
  await page.goto(origin + library)
  const card = page.locator('.library-window').first()
  const retry = card.getByRole('button', { name: '重新載入《心經》封面' })
  await retry.waitFor()
  assert.equal(await card.locator('.library-photo').getAttribute('href'), heart)
  await retry.click()
  await card.locator('[data-cover-state="ready"]').waitFor()
  assert.equal(await card.locator('.cover-face').evaluate(node => getComputedStyle(node).transitionDuration), '0s')
  assert.equal(page.url(), origin + library)
  assert.deepEqual(errors, [])
})

for (const width of [390, 1440]) {
  for (const js of [false, true]) {
    test(`about product facts, natural scroll, keyboard and accessibility at ${width}, JS=${js}`, async t => {
      const { page, origin, errors } = await open(t, width, js)
      if (width === 1440) await page.setViewportSize({ width, height: 900 })
      await page.goto(origin + '/global/zh-tw/about-luta')
      for (const locale of ['zh-tw', 'zh-cn']) {
        const path = '/global/' + locale + '/about-luta'
        if (js) {
          await page.waitForSelector('.chapter-rail a[aria-current=location]', { state: 'attached' })
          if (locale === 'zh-tw') await page.getByRole('button', { name: '僅必要', exact: true }).click()
        }
        assert.equal(new URL(page.url()).pathname, path)
        assert.deepEqual(await page.locator('h1').allTextContents(), [locale === 'zh-tw' ? '關於汝塔' : '关于汝塔'])
        assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://lutaai.com' + path)
        assert.equal(await page.locator('link[hreflang]').count(), 3)
        const schema = JSON.parse(await page.locator('#about-schema').textContent())
        assert.equal(schema.name, await page.title())
        assert.equal(schema.dateModified, '2026-12-30')
        const updated = page.locator('.about-updated time')
        assert.equal(await updated.getAttribute('datetime'), schema.dateModified)
        assert.equal(await updated.textContent(), (locale === 'zh-tw' ? '資料更新：' : '资料更新：') + '2026年12月30日')

        assert.equal(await page.locator('.chapter-screen').count(), 5)
        assert.equal(await page.locator('.about-luta .features-grid > li').count(), 6)
        assert.equal(await page.locator('.specimen-plane').count(), 3)
        assert.equal(await page.locator('#downloads .site-action').getAttribute('href'), '#download-app')
        assert.equal(await page.locator('#downloads .store-inline-link').count(), 2)
        assert.equal(await page.locator('.site-footer a[aria-current=page]').getAttribute('href'), path)
        assert.equal(await page.locator(':is(.site-nav,.site-mobile-menu) > a[href$="#scenes"]').count(), 0)
        assert.deepEqual(
          await page.locator('.site-nav > a, .site-nav > .site-reading-menu > a').allTextContents(),
          ['App 功能', locale === 'zh-tw' ? '閱讀日常' : '阅读日常', locale === 'zh-tw' ? '閱讀專區' : '阅读专区', '了解汝塔'],
        )
        assert.equal(await page.locator('.site-nav > a[aria-current=page]').getAttribute('href'), path)
        assert.equal(await page.locator('.scripture-more-link').getAttribute('href'), '/global/' + locale + '/sutras')
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))

        // Natural continuous scrolling everywhere: no forced scroll-snap, no blur/dimming on any section.
        assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType), 'none')
        const sectionVisuals = await page.evaluate(() => Array.from(document.querySelectorAll('.chapter-screen')).map(sec => {
          const inner = sec.querySelector('.chapter-inner') || sec
          const cs = getComputedStyle(inner)
          return { id: sec.id, opacity: cs.opacity, filter: cs.filter, snap: getComputedStyle(sec).scrollSnapAlign }
        }))
        for (const item of sectionVisuals) {
          assert.equal(item.opacity, '1', item.id)
          assert.equal(item.filter, 'none', item.id)
          assert.equal(item.snap, 'none', item.id)
        }

        // Heading outline integrity & valid link targets / accessible names.
        const a11yAudit = await page.evaluate(() => {
          const headings = Array.from(document.querySelectorAll('main h1, main h2, main h3, main h4')).map(h => Number(h.tagName[1]))
          let skippedHeading = false
          for (let i = 1; i < headings.length; i++) {
            if (headings[i] - headings[i - 1] > 1) skippedHeading = true
          }
          const links = Array.from(document.querySelectorAll('main a, footer a'))
          const badLinks = links.filter(a => !a.getAttribute('href') || !(a.textContent.trim() || a.getAttribute('aria-label'))).length
          const falseAriaCurrent = document.querySelectorAll('[aria-current="false"]').length
          return { headings, skippedHeading, badLinks, falseAriaCurrent }
        })
        assert.equal(a11yAudit.headings[0], 1)
        assert.equal(a11yAudit.skippedHeading, false)
        assert.equal(a11yAudit.badLinks, 0)
        assert.equal(a11yAudit.falseAriaCurrent, 0)

        if (width === 1440 && js) {
          const brandInk = 'rgb(11, 114, 76)'
          const arrows = page.locator('.about-luta .site-arrow-link')
          assert.equal(await arrows.count(), 3)
          for (const arrow of await arrows.all()) {
            assert.equal(await arrow.evaluate(el => getComputedStyle(el).borderBottomWidth), '0px')
            assert.equal(await arrow.evaluate(el => getComputedStyle(el).color), brandInk)
          }
          assert.doesNotMatch(await page.locator('#downloads-title').evaluate(el => getComputedStyle(el).fontFamily), /Noto Serif|Songti/i)
          const current = page.locator('.site-footer a[aria-current=page]')
          assert.equal(await current.evaluate(el => getComputedStyle(el).color), brandInk)
          assert.ok(await current.evaluate(el => Number(getComputedStyle(el).fontWeight) >= 500))

          // Bidirectional scroll enter/exit motion without blur or scroll-snap.
          await page.waitForSelector('.about-luta[data-motion-ready=true]')
          assert.equal(await page.locator('#page-title').getAttribute('data-reveal'), 'in')
          await page.locator('#downloads').scrollIntoViewIfNeeded()
          await page.waitForSelector('#downloads[data-reveal=in]')
          assert.equal(await page.locator('#page-title').getAttribute('data-reveal'), 'above')
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
          await page.waitForSelector('#page-title[data-reveal=in]')
          await page.emulateMedia({ reducedMotion: 'reduce' })
          await page.waitForFunction(() => document.querySelectorAll('[data-reveal]:not([data-reveal=in])').length === 0)
          await page.emulateMedia({ reducedMotion: 'no-preference' })
        }

        if (js) {
          // Keyboard & ARIA interaction on the 3-layer role comparison controls.
          const firstLayer = page.locator('.layer-btn[data-layer=classic]')
          await firstLayer.focus()
          await page.keyboard.press('ArrowDown')
          assert.equal(await page.evaluate(() => document.activeElement?.dataset.layer), 'plain')
          await page.keyboard.press('ArrowDown')
          assert.equal(await page.evaluate(() => document.activeElement?.dataset.layer), 'ai')
          await page.keyboard.press('Enter')
          assert.equal(await page.locator('#distinction-window').getAttribute('data-focus'), 'ai')
          assert.equal(await page.locator('.layer-btn[data-layer=ai]').getAttribute('aria-pressed'), 'true')
          const controlsId = await page.locator('.layer-btn[data-layer=ai]').getAttribute('aria-controls')
          assert.equal(await page.locator('#' + controlsId).count(), 1)
          await page.keyboard.press('Escape')
          assert.equal(await page.locator('#distinction-window').getAttribute('data-focus'), null)

          await page.locator('[data-layer=classic]').click()
          assert.equal(await page.locator('#distinction-window').getAttribute('data-focus'), 'classic')
          await page.locator('#layer-reset').click()
          assert.equal(await page.locator('#distinction-window').getAttribute('data-focus'), null)

          // Keyboard open & Escape close on the download dialog.
          const downloadCta = page.locator('#downloads .site-action')
          await downloadCta.focus()
          await page.keyboard.press('Enter')
          await page.waitForSelector('dialog.download-modal[open]')
          await page.keyboard.press('Escape')
        } else {
          assert.ok(await page.locator('#boundaries').isVisible())
          assert.ok(await updated.isVisible())
          assert.ok(await page.locator('#download-app').count())
        }

        if (locale === 'zh-tw') {
          if (js) {
            await page.locator(width === 390 ? '.site-menu-button' : '.top-locale button').click()
            await page.locator('.site-header a[lang=zh-cn]:visible').click()
          } else {
            await page.locator('.site-header-end a[href="/global/zh-cn/about-luta"]').click()
          }
          await page.waitForURL('**/zh-cn/about-luta')
        }
      }
      assert.deepEqual(errors, [])
    })
  }
}

test('library limits bookmark requests and reuses books through filters and storage events', async t => {
  const { page, origin, data, errors } = await open(t, 1280)
  const books = data.catalog.slice(0, 5)
  const keys = books.map(entry => 'luta.read.' + (entry.pageId === 'heart-sutra'
    ? entry.id + '.' + entry.version : entry.pageId))
  const pageId = 'beginner-sutra-reading-guide'
  const path = library + '/' + pageId
  data.catalog.push({
    pageId, path, locale: 'zh-tw', contentKind: 'guide', title: '第一次讀佛經',
    seo: { title: 'Fixture', description: 'Fixture' }, localized: { 'zh-cn': {} },
  })
  const guide = {
    questions: [{ id: 'ask-1', title: '第一問', target: 'quote' }, { id: 'ask-2', title: '第二問', target: 'quote' }],
    excerpts: [{ id: 'quote', title: '心經', heading: '經句', quote: '觀自在菩薩', teiId: 'T08n0251',
      line: '0848c06', translator: '玄奘', extent: '一卷' }],
    sourceNote: 'Fixture',
  }
  data.books[pageId] = { 'zh-tw': guide, 'zh-cn': guide }
  const other = await page.context().newPage()
  await other.goto(origin + '/global/zh-tw')
  await other.getByRole('button', { name: '僅必要', exact: true }).click()
  await other.evaluate(items => {
    for (const [key, id] of items) localStorage.setItem(key, id)
  }, books.map((entry, i) => [keys[i], data.books[entry.pageId].paragraphs[0].id]))

  const requests = []
  let active = 0, peak = 0
  await page.route('**/reading-data/books/*.json', async route => {
    requests.push(new URL(route.request().url()).pathname)
    peak = Math.max(peak, ++active)
    try {
      const response = await route.fetch()
      await new Promise(resolve => setTimeout(resolve, 80))
      await route.fulfill({ response })
    } finally {
      active--
    }
  })
  await page.goto(origin + library)
  const waitForCards = () => page.locator('.last-read').nth(books.length - 1).waitFor()
  await waitForCards()
  assert.deepEqual([...requests].sort(), books.map(e => '/reading-data/books/' + e.pageId + '.json').sort())
  assert.ok(peak <= 2, 'peak requests: ' + peak)
  const types = page.locator('.library-types')
  await types.getByText('專題導覽').click()
  await page.locator('.guide-card').waitFor()
  await types.getByText('全部').click()
  await waitForCards()
  assert.equal(requests.length, books.length)

  await other.evaluate(() => {
    localStorage.setItem('ph_test_key', '1')
    localStorage.setItem('preferred-language', 'zhTW')
  })
  const [, second, third] = data.books['heart-sutra'].paragraphs
  const card = page.locator('.library-window').filter({ has: page.locator('a.library-photo[href="' + heart + '"]') })
  async function checkProgress(paragraph) {
    await card.locator('a[href="' + heart + '#' + paragraph.id + '"]').filter({ hasText: '繼續閱讀' }).waitFor()
    assert.ok((await card.locator('.last-read').textContent()).includes(paragraph.text.replace(/^「/, '').slice(0, 12)))
    assert.equal(requests.length, books.length)
  }
  await other.evaluate(([key, id]) => localStorage.setItem(key, id), [keys[0], second.id])
  await checkProgress(second)
  await page.evaluate(([key, id]) => {
    localStorage.setItem(key, id)
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  }, [keys[0], third.id])
  await checkProgress(third)
  const navigation = page.waitForResponse(response => response.url() === origin + path && response.request().isNavigationRequest())
  await page.locator('.guide-tile h3 a').click()
  assert.equal((await navigation).status(), 200)
  await page.locator('.reading-guide h1').waitFor()
  assert.equal(requests.length, books.length)
  assert.deepEqual(errors, [])
})
