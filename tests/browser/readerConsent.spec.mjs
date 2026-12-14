import { test, expect } from '@playwright/test'

test.beforeEach(async ({ context, page }) => {
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1') return route.continue()
    return route.abort()
  })
  await page.goto('/global/zh-cn/sutras')
  await page.getByRole('button', { name: '仅必要', exact: true }).click()
})

async function setting(tab, lang) {
  await tab.goto('/global/' + lang + '/sutras/amitabha-sutra')
  await tab.locator('.reader-toolbar-slot[style]').waitFor()
  await tab.locator('.footer-privacy summary').click()
  return tab.locator('.footer-privacy input[type="checkbox"]')
}

test('an open reading privacy setting reflects withdrawal from another tab', async ({ context, page }) => {
  const first = await setting(page, 'zh-cn')
  await expect(first).not.toBeChecked()
  await first.check()
  const other = await context.newPage()
  const second = await setting(other, 'zh-tw')
  await expect(second).toBeChecked()
  await other.locator('.footer-privacy button').click()
  await other.getByRole('button', { name: '僅必要', exact: true }).click()
  await expect(second).not.toBeChecked()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('luta.usage.reading.v1'))).toBe('denied')
  await expect(first).not.toBeChecked()
  await first.check()
  await expect(second).toBeChecked()
  await second.uncheck()
  await expect(first).not.toBeChecked()
  await first.check()
  await expect(second).toBeChecked()
  await page.evaluate(() => localStorage.removeItem('luta.usage.reading.v1'))
  await expect(second).not.toBeChecked()
  await second.check()
  await page.evaluate(() => localStorage.clear())
  await expect(second).not.toBeChecked()
})

test('open privacy setting reflects same-tab opt-out even if saving is blocked', async ({ page }) => {
  const option = await setting(page, 'zh-cn')
  await option.check()
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'luta.usage.reading.v1') throw new Error('blocked')
      original.call(this, key, value)
    }
  })
  await page.locator('.footer-privacy button').click()
  await page.getByRole('button', { name: '仅必要', exact: true }).click()
  await expect(option).not.toBeChecked()
  expect(await page.evaluate(() => localStorage.getItem('luta.usage.reading.v1'))).toBe('granted')
})
