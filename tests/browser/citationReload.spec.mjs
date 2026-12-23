import { test, expect } from '@playwright/test'
import { editions, loadEdition } from '../../src/site/edition.js'

const cases = [{ path: '/global/zh-tw/sutras/diamond-sutra', selector: '#verse-source .note-links a', mark: '#text [data-cited]' }]
const guide = editions.find(book => book.contentKind === 'guide')
if (guide) {
  const { questions } = (await loadEdition(guide.path)).guide
  cases.push({ path: guide.path, selector: '#' + questions[0].id + ' a', mark: '.guide-excerpt:target mark' })
}

for (const { path, selector, mark } of cases) {
  test('late scroll restoration on a citation reload: ' + path, async ({ page, baseURL }) => {
    await page.route('**/*', route => route.request().url().startsWith(baseURL + '/') ? route.continue() : route.abort())
    await page.goto(path)
    await page.getByRole('button', { name: /^(僅必要|仅必要)$/ }).click()
    const link = page.locator(selector).first()
    await link.click()
    const first = page.locator(mark).first()
    await expect(first).toBeInViewport()
    await page.reload()
    await expect(first).toBeVisible()
    // Emulate WebKit restoring the old question position after the initial fragment jump.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await link.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await expect(first).toBeInViewport({ timeout: 2200 })
    // Once the reader starts scrolling, the app must yield.
    await page.evaluate(() => window.dispatchEvent(new WheelEvent('wheel', { deltaY: 100 })))
    await link.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await expect(link).toBeInViewport()
  })
}
