import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1'
    ? route.continue() : route.abort())
})

test('search keeps text typed before the interactive library loads', async ({ page }) => {
  let resume
  const scripts = new Promise(resolve => { resume = resolve })
  await page.route('**/assets/*.js', async route => {
    await scripts
    await route.fallback()
  })
  const input = page.getByRole('searchbox')
  try {
    await page.goto('/global/zh-cn/sutras', { waitUntil: 'commit' })
    await input.fill('心经')
  } finally {
    resume()
  }
  await expect(page.locator('.library-filters [role="status"]')).toHaveText('找到 1 篇')
  await expect(input).toHaveValue('心经')
  await expect(page.locator('article.library-window')).toHaveCount(1)
})

test('library type picker selects with pointer or keyboard and dismisses without losing focus', async ({ page }) => {
  await page.goto('/global/zh-cn/sutras')
  const trigger = page.getByRole('combobox', { name: /收录类型/ })
  const list = page.getByRole('listbox')
  const books = page.locator('.library-window')
  const total = await books.count()

  await trigger.click()
  await expect(list.getByRole('option')).toHaveCount(5)
  await expect(list.getByRole('option', { selected: true })).toHaveText('全部类型')
  await expect(trigger).toHaveCSS('outline-style', 'none')
  await list.getByRole('option', { name: '咒文' }).click()
  await expect(list).toBeHidden()
  await expect(trigger).toHaveText('咒文')
  await expect(books.filter({ has: page.locator('[href$="/rebirth-dharani"]') })).toBeVisible()

  await trigger.press('ArrowUp')
  await trigger.press('Home')
  await trigger.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveText('咒文')
  await trigger.press('ArrowDown')
  await trigger.press('Home')
  await trigger.press('Enter')
  await expect(books).toHaveCount(total)
  await expect(trigger).toHaveText('全部类型')
  await trigger.click()
  await page.getByRole('searchbox').click()
  await expect(list).toBeHidden()
  await expect(page.getByRole('searchbox')).toBeFocused()
})

test('search and type can be cleared independently', async ({ page }) => {
  await page.goto('/global/zh-cn/sutras')
  const input = page.getByRole('searchbox')
  const clear = page.getByRole('button', { name: '清除搜索词', exact: true })
  const type = page.getByRole('combobox', { name: /收录类型/ })
  const status = page.locator('.library-filters [role="status"]')
  const cards = page.locator('article.library-window')
  const total = await cards.count()

  await expect(clear).toHaveCount(0)
  await input.fill('心经')
  await expect(status).toHaveText('找到 1 篇')
  await type.click()
  await page.getByRole('option', { name: '咒文' }).click()
  await expect(cards).toHaveCount(0)
  await expect(status).toHaveText('没有符合的读本。')

  await type.click()
  await page.getByRole('option', { name: '全部类型' }).click()
  await expect(input).toHaveValue('心经')
  await expect(cards).toHaveCount(1)
  await type.click()
  await page.getByRole('option', { name: '咒文' }).click()
  await clear.focus()
  await clear.press('Enter')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')
  await expect(clear).toHaveCount(0)
  await expect(type).toHaveText('咒文')
  await expect(cards.filter({ has: page.locator('[href$="/rebirth-dharani"]') })).toBeVisible()

  await type.click()
  await page.getByRole('option', { name: '全部类型' }).click()
  await expect(cards).toHaveCount(total)
  await expect(status).toBeEmpty()
})
