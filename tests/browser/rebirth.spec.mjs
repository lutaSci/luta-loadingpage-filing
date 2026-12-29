import { test, expect } from '@playwright/test'
import { loadEdition } from '../../src/site/edition.js'

const slug = '/global/zh-tw/sutras/rebirth-dharani'
const book = await loadEdition(slug)
const sentence = book.paragraphs[0].id + '-s1'
test.beforeEach(async ({ context }) => {
  await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
    ? route.continue() : route.abort())
})
for (const locale of ['zh-tw', 'zh-cn']) {
  test(`rebirth ${locale}: text-only hidden controls, source, script, share and resume`, async ({ page, context }, info) => {
    const cn = locale === 'zh-cn'
    const errors = [], requests = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', request => requests.push(request.url()))
    await page.goto(slug.replace('zh-tw', locale))
    await page.locator('.reader-toolbar-slot[style]').waitFor()
    await page.getByRole('button', { name: cn ? '仅必要' : '僅必要', exact: true }).click()
    await expect(page.locator('#listen')).toHaveCount(0)
    await expect(page.locator('.reader-tools > button').filter({ hasText: cn ? '白话' : '白話' })).toHaveCount(0)
    await expect(page.locator('audio, .reading-player, .plain-text')).toHaveCount(0)
    await page.screenshot({ path: info.outputPath(`${locale}-default.png`), animations: 'disabled' })
    const phrase = page.locator(`[id="${sentence}"]`)
    await phrase.click()
    await expect(page.getByRole('button', { name: cn ? '本段白话' : '本段白話', exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: cn ? '听这段' : '聽這段', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: cn ? '查看出处' : '查看出處', exact: true }).click()
    await expect(page.locator('.passage-source a')).toHaveAttribute('href', /T12n0368_p0351c08$/)
    await page.screenshot({ path: info.outputPath(`${locale}-source.png`), animations: 'disabled' })
    const timeOrigin = await page.evaluate(() => performance.timeOrigin)
    await page.locator('.script-switch').click()
    await expect(phrase).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin)
    await expect(page.locator('#listen')).toHaveCount(0)
    await expect(page.locator('.reader-tools > button').filter({ hasText: cn ? '白話' : '白话' })).toHaveCount(0)
    await page.locator('.script-switch').click()
    await page.getByRole('button', { name: cn ? '更多选句操作' : '更多選句操作' }).click()
    await page.getByRole('button', { name: cn ? '复制经句链接' : '複製經句連結' }).click()
    await expect(page.locator('.passage-actions [role="status"]')).toBeVisible()
    const shared = await context.newPage()
    await shared.goto(slug.replace('zh-tw', locale) + '#' + sentence)
    await shared.locator('.reader-toolbar-slot[style]').waitFor()
    await expect(shared.locator(`[id="${sentence}"]`)).toBeInViewport()
    await shared.reload()
    await shared.locator('.reader-toolbar-slot[style]').waitFor()
    await expect(shared.locator(`[id="${sentence}"]`)).toBeInViewport()
    await shared.close()
    await page.goto('/global/' + locale + '/sutras')
    const card = page.locator('.library-window').filter({ has: page.locator(`a[href="${slug.replace('zh-tw', locale)}"]`) })
    await expect(card.locator('.catalog-cover b')).toHaveText('往生咒')
    await expect(card.locator('.catalog-cover img')).toHaveAttribute('src', '/reading-media/rebirth-dharani-cover-r1.jpg')
    await expect(card.getByRole('link', { name: cn ? '继续阅读' : '繼續閱讀', exact: true })).toHaveAttribute('href', /#pT12p0351c0801$/)
    await card.getByRole('link', { name: cn ? '继续阅读' : '繼續閱讀', exact: true }).click()
    await page.locator('.reader-toolbar-slot[style]').waitFor()
    await expect(page.locator(`[id="${sentence}"]`)).toBeInViewport()
    expect(requests.filter(url => /T0366|\.mp3|\/reflection\//.test(url))).toEqual([])
    expect(errors).toEqual([])
  })
}
test('rebirth: template geometry, notes, contents and entrances match the existing reader', async ({ page }, info) => {
  const measure = () => page.evaluate(() => {
    const s = selector => {
      const el = document.querySelector(selector), c = getComputedStyle(el)
      return { width: el.getBoundingClientRect().width, font: c.fontSize, lineHeight: c.lineHeight, padding: c.padding, radius: c.borderRadius }
    }
    return { body: s('.reader-body'), toolbar: s('.reader-toolbar'), notes: s('.book-notes'), text: s('.sutra-text') }
  })
  await page.goto('/global/zh-tw/sutras/heart-sutra')
  await page.locator('.reader-toolbar-slot[style]').waitFor()
  await page.getByRole('button', { name: '僅必要', exact: true }).click()
  const baseline = await measure()
  await page.goto(slug)
  await page.locator('.reader-toolbar-slot[style]').waitFor()
  expect(await measure()).toEqual(baseline)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  if (info.project.use.viewport.width === 390) {
    await page.getByRole('button', { name: '目錄', exact: true }).click()
    await page.screenshot({ path: info.outputPath('contents.png'), animations: 'disabled' })
    await page.locator('.reader-popover a[href="#supplementary"]').click()
  }
  for (const id of ['verse-source', 'edition-source', 'first-reading', 'supplementary']) {
    await page.evaluate(id => document.getElementById(id).scrollIntoView({ behavior: 'instant' }), id)
    await page.screenshot({ path: info.outputPath(id + '.png'), animations: 'disabled' })
  }
  for (const item of book.notes.supplementary.items) {
    const details = page.locator('#' + item.id)
    await details.locator('summary').click()
    await expect(details).toHaveAttribute('open', '')
    for (const paragraph of item.paragraphs) await expect(details).toContainText(paragraph)
  }
  await expect(page.locator('body')).not.toContainText('審閱預覽')
  await expect(page.locator('body')).not.toContainText('尚未發布')
  for (const path of ['/global/zh-tw', '/global/zh-tw/sutras', slug]) {
    const html = await (await page.request.get(path)).text()
    expect(html.match(/id="site-book-links"/g)).toHaveLength(1)
    expect(html.slice(html.indexOf('<header'), html.indexOf('</header>'))).toContain(`href="${slug}"`)
    const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'))
    if (path === '/global/zh-tw') {
      expect(footer).not.toContain(`href="${slug}"`)
      expect(footer).toContain('class="footer-more" href="/global/zh-tw/sutras"')
    } else {
      expect(footer).toContain(`href="${slug}"`)
    }
  }
})
