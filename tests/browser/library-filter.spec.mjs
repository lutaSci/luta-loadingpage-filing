import { test, expect } from '@playwright/test'
import { editions } from '../../src/site/edition.js'

const hearts = editions.filter(book => book.locale === 'zh-cn' && book.alternateName.includes('心经'))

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
  await expect(page.locator('.library-filters [role="status"]')).toHaveText('“心经”在全部类型中有 ' + hearts.length + ' 条结果')
  await expect(input).toHaveValue('心经')
  await expect(page.locator('article.library-window')).toHaveCount(hearts.length)
})

test('one type row keeps the query, explains conflicts and searches the source title', async ({ page }) => {
  await page.goto('/global/zh-cn/sutras')
  const input = page.getByRole('searchbox')
  const row = page.getByRole('group', { name: '内容类型' })
  const cards = page.locator('article.library-window')
  const count = await cards.count()
  await expect(page.getByRole('combobox')).toHaveCount(0)
  await expect(row.getByRole('button', { name: /^全部/ })).toHaveAttribute('aria-pressed', 'true')
  const full = row.getByRole('button', { name: /^全经/ })
  await full.press('Enter')
  await input.fill('法華經')
  await expect(full).toHaveAttribute('aria-pressed', 'true')
  await expect(full).toHaveText('全经 0')
  await expect(cards).toHaveCount(0)
  await expect(page.locator('.library-page > .site-daylight')).toHaveCSS('z-index', '-1')
  await expect(page.getByRole('heading', { name: /全经.*找不到/ })).toBeInViewport()
  await expect(row.getByRole('button', { name: /^咒文/ })).toBeDisabled()
  await page.getByRole('button', { name: /^查看全部 .* 条结果/ }).click()
  await expect(input).toHaveValue('法華經')
  await expect(cards.first()).toBeVisible()
  const chapter = row.getByRole('button', { name: /^章品选读/ })
  await chapter.press('Space')
  await input.fill('普门')
  await page.getByRole('button', { name: '搜索《妙法莲华经》' }).first().click()
  await expect(chapter).toHaveAttribute('aria-pressed', 'true')
  await expect(input).toHaveValue('妙法莲华经')
  await input.fill('查无此经')
  await expect(page.getByRole('heading', { name: /找不到/ })).toBeVisible()
  await page.getByRole('button', { name: '清除所有条件' }).click()
  await expect(input).toHaveValue('')
  await expect(input).toBeFocused()
  await expect(cards).toHaveCount(count)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('search and type can be cleared independently', async ({ page }) => {
  await page.goto('/global/zh-cn/sutras')
  const input = page.getByRole('searchbox')
  const chants = page.getByRole('button', { name: /^咒文/ })
  await chants.click()
  await input.fill('大悲咒')
  await expect(page.locator('article.library-window')).toHaveCount(1)
  await page.getByRole('button', { name: '清除搜索词', exact: true }).press('Enter')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')
  await expect(chants).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.library-photo[href$="/rebirth-dharani"]')).toBeVisible()
  await page.getByRole('button', { name: /^全部 \d/ }).click()
  await expect(page.locator('.library-count')).toBeEmpty()
})
