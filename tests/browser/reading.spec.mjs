import { test, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { featuredEditions } from '../../src/site/librarySearch.js'
import { editions, loadEdition, quoteId } from '../../src/site/edition.js'

const books = await Promise.all(editions.filter(e => e.locale === 'zh-tw').map(e => loadEdition(e.path)))
const featured = featuredEditions(books)
const ready = page => page.locator('.reader-toolbar-slot[style]').waitFor()
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))

test.beforeEach(async ({ context }) => {
  // No production analytics, API or other external traffic from these tests.
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1') return route.continue()
    // Exercise the unavailable-API fallback without WebKit reporting a deliberate
    // transport abort as a page error. The request never leaves the test context.
    if (url.origin === 'https://api.lutaai.com' && /^\/api\/v2\/reflection\/books\/[^/]+\/cards$/.test(url.pathname)) {
      return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '' })
    }
    return route.abort()
  })
})

async function fontCenters(page) {
  return page.locator('.size-popover button').evaluateAll(buttons => buttons.map(button => {
    const b = button.getBoundingClientRect(), s = button.querySelector('svg').getBoundingClientRect()
    return { x: Math.abs(b.x + b.width / 2 - s.x - s.width / 2), y: Math.abs(b.y + b.height / 2 - s.y - s.height / 2) }
  }))
}
function checkCenters(centers) {
  assert.equal(centers.length, 2)
  for (const center of centers) assert.ok(center.x <= 1 && center.y <= 1, 'Font icon not centered')
}
async function switchState(page, id) {
  return page.evaluate(id => {
    const audio = document.querySelector('audio')
    return {
      // WebKit can round the time origin differently on consecutive reads.
      document: window.__readingDocumentId ??= crypto.randomUUID(),
      id: document.querySelector('.sutra-text [aria-pressed="true"]')?.id,
      top: document.getElementById(id).getBoundingClientRect().top,
      plain: document.querySelectorAll('.plain-text:not([hidden])').length,
      size: document.querySelector('.sutra-text').style.getPropertyValue('--reader-scale'),
      time: audio.currentTime, paused: audio.paused,
    }
  }, id)
}
function checkSwitch(before, after) {
  assert.equal(after.document, before.document, 'Script switch reloaded document')
  assert.equal(after.id, before.id, 'Selected sentence lost')
  assert.equal(after.plain, before.plain, 'Plain text closed')
  assert.equal(after.size, before.size, 'Font size reset')
  assert.ok(Math.abs(after.top - before.top) <= 2, 'Visible reading position moved')
  assert.equal(after.paused, false, 'Audio interrupted')
  assert.ok(after.time >= before.time && after.time < before.time + 8, 'Audio restarted/jumped')
}

for (const { path, contentKind } of editions) {
  if (contentKind === 'guide') {
    test('guide excerpts, script and source: ' + path, async ({ page }) => {
      const { guide, locale } = await loadEdition(path)
      await page.goto(path)
      await page.getByRole('button', { name: locale === 'zh-tw' ? '僅必要' : '仅必要', exact: true }).click()
      await expect(page.locator('.reading-guide > .site-daylight')).toHaveCSS('z-index', '-1')
      for (const question of guide.questions) {
        const quote = guide.excerpts.find(item => item.id === question.target).quote
        await page.locator('#' + question.id + ' a').click()
        const mark = page.locator('.guide-excerpt:target mark')
        await expect(mark).toBeInViewport()
        await expect(mark).toHaveText(quote)
        await expect(mark).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
        await page.reload()
        await expect(mark).toHaveText(quote)
        await expect(mark).toBeInViewport()
      }
      await page.locator('.script-switch').click()
      await expect(page.locator('.guide-excerpt:target mark')).toBeInViewport()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
    continue
  }
  test(`exact citation ranges: ${path}`, async ({ page }) => {
    const edition = await loadEdition(path)
    await page.goto(path)
    await ready(page)
    await page.getByRole('button', { name: edition.locale === 'zh-cn' ? '仅必要' : '僅必要', exact: true }).click()
    const links = page.locator('#verse-source .note-links a:first-child')
    await expect(links).toHaveCount(edition.questions?.length || 2)
    for (const link of await links.all()) {
      const quote = await link.evaluate(el => {
        let block = el.parentElement.previousElementSibling
        while (block && !block.matches('blockquote, h2')) block = block.previousElementSibling
        return block?.matches('blockquote') ? block.textContent : el.textContent.match(/「(.*?)」/)[1]
      })
      await link.click()
      if (await link.getAttribute('href') === '#edition-title') {
        await expect(page.locator('#edition-title:target > span')).toHaveText(quote)
        await expect(page.locator('#edition-title')).toBeInViewport()
        continue
      }
      const marked = page.locator('#text [data-cited]')
      const verifyRange = async () => {
        await expect(marked.first()).toBeInViewport()
        const original = edition.paragraphs.map(p => edition.locale === 'zh-cn'
          ? edition.resources.paragraphs[p.id].simplified.join('') : p.text).join('')
        expect((await marked.allTextContents()).join('')).toBe(original.includes(quote) ? quote : quote.replaceAll('　', ''))
        const fills = await marked.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor))
        expect(fills).not.toContain('rgba(0, 0, 0, 0)')
      }
      await verifyRange()
      await page.reload()
      await ready(page)
      await verifyRange()
    }
  })
}

for (const book of books) {
  const slug = book.path.split('/').at(-1)
  // Text-only readings have their own interaction tests.
  if (slug === 'rebirth-dharani' || book.contentKind === 'guide') continue
  if (slug === 'great-compassion-dharani') {
    for (const locale of ['zh-tw', 'zh-cn']) {
      test(`${slug} ${locale}: search, source and shared text-only passages`, async ({ page }) => {
        const cn = locale === 'zh-cn'
        const library = '/global/' + locale + '/sutras'
        const path = library + '/' + slug
        await page.goto(library)
        await page.getByRole('button', { name: cn ? '仅必要' : '僅必要', exact: true }).click()
        await page.getByRole('searchbox').fill('大悲咒')
        await page.getByRole('button', { name: /^咒文/ }).click()
        const card = page.locator('.library-window')
        await expect(card).toHaveCount(1)
        await expect(card.locator('.catalog-cover img')).toHaveAttribute('src', '/reading-media/great-compassion-dharani-cover-r1.jpg')
        await card.locator('.library-actions .site-action').click()
        await ready(page)
        await expect(page).toHaveURL(path)
        await expect(page.locator('[data-sutra-paragraph]')).toHaveCount(21)
        await expect(page.locator('#text [aria-pressed]')).toHaveCount(82)
        await expect(page.locator('#listen, audio, .plain-text')).toHaveCount(0)
        await expect(page.locator('.reader-tools button').filter({ hasText: /白[話话]/ })).toHaveCount(0)
        for (const index of [1, 41, 82]) {
          const id = 'pT20p0107b2501-s' + index
          await page.goto(path + '#' + id)
          await page.reload()
          await ready(page)
          await expect(page.locator('#' + id)).toBeInViewport()
          await expect(page.locator('#' + id)).toHaveAttribute('aria-pressed', 'true')
        }
        await expect(page.getByRole('button', { name: /本段白[話话]|[聽听][這这]段/ })).toHaveCount(0)
        await page.getByRole('button', { name: cn ? '查看出处' : '查看出處', exact: true }).click()
        await expect(page.locator('.passage-source a')).toHaveAttribute('href', /T20n1060_p0107c/)
        await page.locator('.script-switch').click()
        await expect(page.locator('#pT20p0107b2501-s82')).toHaveAttribute('aria-pressed', 'true')
      })
    }
    continue
  }
  if (!book.resources.audio?.src && Object.values(book.resources.paragraphs).every(p => !p.plain)) {
    for (const locale of ['zh-tw', 'zh-cn']) {
      test(`${slug} ${locale}: original-only reading, selection and script switch`, async ({ page }) => {
        const path = book.path.replace('zh-tw', locale)
        const id = quoteId(book.paragraphs[0], 0)
        await page.goto(path)
        await ready(page)
        await page.getByRole('button', { name: locale === 'zh-tw' ? '僅必要' : '仅必要', exact: true }).click()
        await page.goto(path + '#' + id)
        await page.reload()
        await ready(page)
        await expect(page.locator('#' + id)).toBeInViewport()
        await expect(page.locator('#' + id)).toHaveAttribute('aria-pressed', 'true')
        await expect(page.locator('#listen, audio, .plain-intro, .citation-plain')).toHaveCount(0)
        await expect(page.getByRole('button', { name: /白[話话]|[聽听][這这]段/ })).toHaveCount(0)
        await page.locator('.script-switch').click()
        await expect(page).toHaveURL(path.replace(locale, locale === 'zh-tw' ? 'zh-cn' : 'zh-tw') + '#' + id)
        await expect(page.locator('#' + id)).toHaveAttribute('aria-pressed', 'true')
      })
    }
    continue
  }
  if (book.paragraphs.some(paragraph => paragraph.chapterHeading && book.resources.paragraphs[paragraph.id]?.audio)) {
    test(`${slug}: every chapter opens from the shared contents and keeps audio highlighting`, async ({ page }, info) => {
      const chapters = book.paragraphs.filter(paragraph => paragraph.chapterHeading)
      const audioRequests = []
      page.on('request', request => {
        if (new URL(request.url()).pathname === book.resources.audio.src) audioRequests.push(request.url())
      })
      await page.goto(book.path)
      await ready(page)
      await page.getByRole('button', { name: '僅必要', exact: true }).click()
      await expect(page.locator('audio')).toHaveAttribute('preload', 'none')
      expect(await page.locator('audio').getAttribute('src')).toBeNull()
      await page.screenshot({ path: info.outputPath('reading-default.png'), animations: 'disabled' })
      for (const [index, chapter] of chapters.entries()) {
        const mobile = info.project.use.viewport.width === 390
        if (mobile) await page.getByRole('button', { name: '目錄', exact: true }).click()
        if (index === 6) await page.screenshot({ path: info.outputPath('chapter-contents.png'), animations: 'disabled' })
        await page.locator(`${mobile ? '.reader-popover' : '.reader-aside'} a[href="#${chapter.id}"]`).click()
        await expect(page).toHaveURL(new RegExp(`#${chapter.id}$`))
        await expect(page.locator(`[id="${chapter.id}"] h2`)).toBeInViewport()
      }
      expect(audioRequests).toHaveLength(0)
      if (info.project.use.viewport.width === 1440) {
        const contents = page.locator('.reader-aside > div')
        expect(await contents.evaluate(node => node.clientHeight <= innerHeight - 110)).toBe(true)
        const lastLink = contents.locator('a').last()
        await lastLink.scrollIntoViewIfNeeded()
        await expect(lastLink).toBeInViewport()
      }
      const chapter = chapters[6] && book.resources.paragraphs[chapters[6].id]?.audio
        ? chapters[6] : chapters.find(p => book.resources.paragraphs[p.id]?.audio)
      await page.goto(book.path + '#' + chapter.id)
      await ready(page)
      const paragraph = page.locator(`[id="${chapter.id}"] > p`).first()
      const idleColor = await paragraph.evaluate(node => getComputedStyle(node).color)
      await page.locator(`[id="${quoteId(chapter, 0)}"]`).click()
      await page.getByRole('button', { name: '聽這段', exact: true }).click()
      await expect(page.locator(`[id="${chapter.id}"]`)).toHaveAttribute('data-playing', 'true')
      await expect.poll(() => paragraph.evaluate(node => getComputedStyle(node).color)).not.toBe(idleColor)
      await page.screenshot({ path: info.outputPath('chapter-seven.png'), animations: 'disabled' })
      await page.getByRole('button', { name: '結束朗讀', exact: true }).click()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
  }
  const paragraphs = book.resources.paragraphs
  const translated = book.paragraphs.filter(p => paragraphs[p.id]?.plain)
  const timed = book.paragraphs.filter(p => paragraphs[p.id]?.audio)
  if (translated.length !== book.paragraphs.length || timed.length !== book.paragraphs.length) {
    test(slug + ': partial editions expose only matching materials', async ({ page }) => {
      await page.goto(book.path)
      await ready(page)
      await page.getByRole('button', { name: '僅必要', exact: true }).click()
      const button = page.getByRole('button', { name: '白話', exact: true })
      if (translated.length) {
        await button.click()
        await expect(page.locator('.plain-text:visible')).toHaveCount(translated.length)
        await button.click()
      } else await expect(button).toHaveCount(0)
      if (book.resources.audio?.format === 'annotated-full' || timed.length === book.paragraphs.length) {
        await page.locator('#listen').click()
        await expect.poll(() => page.locator('audio').evaluate(a => a.currentTime > 0 && !a.paused)).toBe(true)
        await page.getByRole('button', { name: '結束朗讀', exact: true }).click()
      } else {
        await expect(page.locator('#listen')).toHaveCount(0)
        if (timed.length) {
          await page.locator('#' + quoteId(timed[0], 0)).click()
          await page.getByRole('button', { name: '聽這段', exact: true }).click()
          await expect(page.locator('#' + timed[0].id)).toHaveAttribute('data-playing', 'true')
          await page.getByRole('button', { name: '結束朗讀', exact: true }).click()
        } else await expect(page.locator('audio')).toHaveCount(0)
      }
      for (const p of new Set([timed[0], translated[0], book.paragraphs.find(p => !paragraphs[p.id].audio || !paragraphs[p.id].plain)])) {
        if (!p) continue
        const id = quoteId(p, 0)
        await page.goto(book.path + '#' + id)
        await ready(page)
        await expect(page.locator('#' + id)).toHaveAttribute('aria-pressed', 'true')
        await expect(page.getByRole('button', { name: '聽這段', exact: true })).toHaveCount(paragraphs[p.id].audio ? 1 : 0)
        await expect(page.locator('#' + p.id + ' .plain-text')).toHaveCount(paragraphs[p.id].plain ? 1 : 0)
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
    continue
  }
  test(`${slug}: entrances, reading state, audio, script, sharing and notes`, async ({ page, context }, info) => {
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/global/zh-tw')
    await page.getByRole('button', { name: '僅必要', exact: true }).click()
    if (info.project.use.viewport.width === 390) {
      await page.getByRole('button', { name: '開啟選單', exact: true }).click()
      await expect(page.locator('.site-mobile-book')).toHaveCount(featured.length)
      if (featured.includes(book)) await page.locator('.site-mobile-book[href="' + book.path + '"]').click()
      else await page.locator('.site-mobile-menu .all-readings').click()
    } else {
      // Keyboard activation avoids hover opening the menu immediately before a click toggles it closed.
      await page.getByRole('button', { name: '經書選單', exact: true }).focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('#site-book-links')).toHaveCount(1)
      await expect(page.locator('#site-book-links a')).toHaveCount(featured.length + 1)
      await expect(page.locator('#site-book-links')).not.toHaveCSS('box-shadow', 'none')
      expect(await page.locator('#site-book-links a').evaluateAll(links =>
        links.every(link => getComputedStyle(link).boxShadow === 'none'))).toBe(true)
      await page.keyboard.press('Escape')
      await expect(page.locator('#site-book-links')).toBeHidden()
      await page.keyboard.press('Enter')
      await page.mouse.move(0, 0)
      await page.locator('.site-nav > a').first().focus()
      await expect(page.locator('#site-book-links')).toBeHidden()
      await page.getByRole('button', { name: '經書選單', exact: true }).focus()
      await page.keyboard.press('Enter')
      // Mixed keyboard/pointer navigation must not close before WebKit dispatches click.
      if (featured.includes(book)) await page.locator('#site-book-links a[href="' + book.path + '"]').click()
      else await page.locator('#site-book-links .all-readings').click()
    }
    if (!featured.includes(book)) await page.locator('.library-photo[href="' + book.path + '"]').click()
    await ready(page)
    await expect(page.locator('#listen')).toBeVisible()
    await page.getByRole('button', { name: '白話', exact: true }).click()
    await expect(page.locator('.plain-text:visible')).toHaveCount(book.paragraphs.length)
    await page.getByRole('button', { name: '字級', exact: true }).click()
    checkCenters(await fontCenters(page))
    const minus = page.getByRole('button', { name: '縮小字級', exact: true })
    const plus = page.getByRole('button', { name: '放大字級', exact: true })
    while (!await minus.isDisabled()) await minus.click()
    await expect(minus).toBeDisabled()
    await plus.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.size-popover output')).toHaveText('標準')
    while (!await plus.isDisabled()) await plus.click()
    await expect(plus).toBeDisabled()
    await minus.click() // test a non-default size through script changes
    await page.keyboard.press('Escape')

    const middle = book.paragraphs[Math.floor(book.paragraphs.length / 2)]
    const sentence = quoteId(middle, 0)
    await page.locator(`[id="${sentence}"]`).scrollIntoViewIfNeeded()
    await page.locator(`[id="${sentence}"]`).click()
    // Pin a visible text line, not a line hidden behind the sticky toolbar.
    await page.evaluate(id => { const node = document.getElementById(id); window.scrollBy(0, node.getBoundingClientRect().top - innerHeight * .4) }, sentence)
    await page.getByRole('button', { name: '聽這段', exact: true }).click()
    await expect.poll(() => page.locator('audio').evaluate(a => !a.paused && a.currentTime > 0)).toBe(true)
    await expect.poll(() => page.locator('audio').evaluate(a => a.currentTime)).toBeGreaterThanOrEqual(book.resources.paragraphs[middle.id].audio.start)
    // Starting paragraph playback intentionally closes selection in the shared reader.
    await page.locator(`[id="${sentence}"]`).click()
    await settle(page)
    const before = await switchState(page, sentence)
    for (const locale of ['zh-cn', 'zh-tw']) {
      await page.locator('.script-switch').click()
      await expect(page).toHaveURL(new RegExp(`/global/${locale}/sutras/${slug}#${sentence}$`))
      await settle(page)
      checkSwitch(before, await switchState(page, sentence))
    }
    await page.screenshot({ path: info.outputPath('reading-middle.png'), animations: 'disabled' })
    await page.getByRole('button', { name: '結束朗讀', exact: true }).click()

    // A copied link must open the same sentence in a fresh recipient page.
    await page.locator(`[id="${sentence}"]`).click()
    if (!await page.locator('#passage-actions').count()) await page.locator(`[id="${sentence}"]`).click()
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.copiedQuote = text } } })
    })
    await page.getByRole('button', { name: '更多選句操作', exact: true }).click()
    await page.getByRole('button', { name: '複製經句連結', exact: true }).click()
    const link = await page.evaluate(() => window.copiedQuote)
    expect(link).toContain(`${book.path}#${sentence}`)
    const recipient = await context.newPage()
    for (const paragraph of [book.paragraphs[0], middle, book.paragraphs.at(-1)]) {
      const id = quoteId(paragraph, 0)
      await recipient.goto(link.replace('#' + sentence, '#' + id))
      await ready(recipient)
      await expect(recipient.locator('.sutra-text [aria-pressed="true"]')).toHaveAttribute('id', id)
      await recipient.reload()
      await ready(recipient)
      await expect(recipient.locator('.sutra-text [aria-pressed="true"]')).toHaveAttribute('id', id)
      await expect(recipient.locator('[data-sutra-paragraph]')).toHaveCount(book.paragraphs.length)
    }
    await recipient.close()

    // No sentence selected: keep the actual paragraph, not the outline chapter's beginning.
    await page.goto(book.path + '#' + middle.id)
    await ready(page)
    await settle(page)
    // Finish the mocked locale refresh before replacing the document. Linux
    // WebKit otherwise reports the cancelled cross-origin fixture as a page error.
    const refresh = page.waitForResponse(response => response.url().includes('/reflection/books/')
      && response.request().headers()['accept-language'] === 'zh-CN')
    await page.locator('.script-switch').click()
    await expect(page).toHaveURL(new RegExp(`#${middle.id}$`))
    await (await refresh).finished()
    await settle(page)
    await page.goto('/global/zh-cn/sutras')
    const card = page.locator('.library-window').filter({ has: page.locator(`a[href="${book.path.replace('zh-tw', 'zh-cn')}"]`) })
    await expect(card.locator('.library-actions > a').first()).toHaveAttribute('href', book.path.replace('zh-tw', 'zh-cn') + '#' + middle.id)
    // A cover outside the viewport may still be waiting for native lazy loading.
    await card.scrollIntoViewIfNeeded()
    await expect.poll(() => card.locator('img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true)
    await card.locator('.library-actions > a').first().click()
    await ready(page)
    await page.locator('.script-switch').click()
    await expect(page).toHaveURL(new RegExp('zh-tw.*#' + middle.id))
    // Let the locale reflow and its scroll event finish before checking saved progress.
    await settle(page)
    await page.goBack()
    await expect(page).toHaveURL(/\/global\/zh-cn\/sutras$/)
    // Verify the restored library has hydrated its saved progress before leaving it.
    await expect(card.locator('.library-actions > a').first()).toHaveAttribute('href', book.path.replace('zh-tw', 'zh-cn') + '#' + middle.id)
    await page.goForward()
    await ready(page)
    await expect(page).toHaveURL(new RegExp('zh-tw.*#' + middle.id))
    // History navigation completes only after the saved reading location is visible.
    await expect(page.locator(`[id="${middle.id}"]`)).toBeInViewport()
    await settle(page)

    await page.goto(book.path + '#first-reading')
    await ready(page)
    // Toolbar layout can complete before deep-link restoration on slower WebKit.
    // Establish the tested reading location before attempting a script switch.
    await expect(page.locator('#first-reading h2')).toBeInViewport()
    await settle(page)
    await page.locator('.script-switch').click()
    await expect(page).toHaveURL(/#first-reading$/)
    await page.locator('.script-switch').click()
    await page.locator('#first-reading a[href="#text"]').click()
    await expect(page).toHaveURL(/#text$/)
    await page.locator('#listen').click()
    await expect.poll(() => page.locator('audio').evaluate(a => !a.paused && a.currentTime > 0)).toBe(true)
    await page.getByRole('button', { name: '結束朗讀', exact: true }).click()
    const notes = page.locator('.book-notes')
    await notes.scrollIntoViewIfNeeded()
    if (book.pageId === 'diamond-sutra') {
      const passages = notes.locator('.verse-tip details')
      await expect(passages).toHaveCount(1)
      await expect(passages).toHaveJSProperty('open', false)
      const summary = passages.locator('summary')
      await summary.click()
      await expect(passages).toHaveJSProperty('open', true)
      await expect(passages.getByRole('link')).toHaveCount(6)
      await summary.focus()
      await expect(summary).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(passages).toHaveJSProperty('open', false)
      await expect(summary).toBeFocused()
    }
    const prefaces = notes.locator('details.preface')
    await expect(prefaces).toHaveCount((book.notes?.supplementary.items ?? book.prefaces).length)
    for (const detail of await prefaces.all()) {
      await detail.locator('summary').click()
      await expect(detail).toHaveAttribute('open', '')
    }
    await page.screenshot({ path: info.outputPath('reading-notes.png'), animations: 'disabled' })
    await page.locator(`footer a[href="${book.path}"]`).click()
    await ready(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(errors).toEqual([])
  })
}

test('fault injection catches the historical reload and misaligned icons', async ({ page }) => {
  const book = books.find(book => book.pageId === 'diamond-sutra')
  const sentence = quoteId(book.paragraphs[10], 0)
  await page.goto(book.path + '#' + sentence)
  await ready(page)
  await page.getByRole('button', { name: '白話', exact: true }).click()
  await page.getByRole('button', { name: '字級', exact: true }).click()
  checkCenters(await fontCenters(page))
  await page.addStyleTag({ content: '.size-popover svg { transform: translateX(-10px) !important; }' })
  const broken = await fontCenters(page)
  assert.throws(() => checkCenters(broken), /not centered/)
  await page.keyboard.press('Escape')
  const before = await switchState(page, sentence)
  await page.evaluate(() => document.querySelector('.script-switch').addEventListener('click', event => {
    event.preventDefault(); event.stopImmediatePropagation(); location.assign(event.currentTarget.href)
  }, true))
  await page.locator('.script-switch').click()
  await ready(page)
  const after = await switchState(page, sentence)
  assert.throws(() => checkSwitch(before, after), /reloaded/)
})
