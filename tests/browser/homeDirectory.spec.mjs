import { expect, test } from '@playwright/test'
import { MARKETING_CONTENT } from '../../src/content/marketingLanding.js'
import { getMarketingSeoModel } from '../../src/lib/marketingSeo.js'

test('footer language links switch the homepage both ways by mouse', async ({ page, baseURL }) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort())
  await page.goto('/global/zh-tw')
  const menu = page.locator('.site-language')
  await expect(menu.locator('summary')).toHaveText('繁體中文')
  for (const locale of ['zh-cn', 'zh-tw']) {
    await menu.locator('summary').click()
    await menu.locator(`a[lang="${locale}"]`).click()
    await expect(page).toHaveURL(baseURL + '/global/' + locale)
    await expect(menu.locator('summary')).toHaveText(locale === 'zh-cn' ? '简体中文' : '繁體中文')
  }
})

for (const locale of ['zh-tw', 'zh-cn']) {
  test(`the ${locale} entry links to both editions and keeps a manual language choice`, async ({ page, baseURL }) => {
    const other = locale === 'zh-tw' ? 'zh-cn' : 'zh-tw'
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    // Serve the same first HTML as nginx for the requested locale, without external traffic.
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== baseURL) return route.abort()
      if (url.pathname === '/') {
        return route.fulfill({ path: `dist/root-${locale}.html`, contentType: 'text/html; charset=utf-8' })
      }
      return route.continue()
    })
    // Non-install routes drop the entire query when a bearer parameter is present.
    const sensitive = locale === 'zh-tw'
    const query = sensitive ? '&state=omit&click_id=omit&legacy_slug=omit' : ''
    await page.goto(`/?locale=${locale}&utm_source=example${query}`)
    if (sensitive) await expect(page).toHaveURL(baseURL + '/')
    const link = page.locator(`.home-languages a[lang="${other}"]`)
    const destination = `/global/${other}` + (sensitive ? '' : '?utm_source=example')
    await expect(link).toHaveAttribute('href', destination)
    await expect(page).toHaveTitle(getMarketingSeoModel(MARKETING_CONTENT[locale], '/').title)
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://lutaai.com/')
    await expect(page.locator('link[hreflang="x-default"]')).toHaveAttribute('href', 'https://lutaai.com/')
    await page.locator('.home-languages a[href="#reading-directory"]').click()
    await expect(page.locator('#directory-title')).toBeInViewport()
    for (const lang of [locale, other]) {
      await expect(page.locator(`#reading-directory a[href="/global/${lang}/sutras/heart-sutra"]`)).toBeVisible()
    }
    await expect(link).toHaveAttribute('href', destination)
    await link.click()
    await expect(page).toHaveURL(baseURL + destination)
    await expect(page).toHaveTitle(MARKETING_CONTENT[other].metadata.title)
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://lutaai.com/global/' + other)
    await expect(page.locator('#reading-directory')).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('preferred-language'))).toBe(MARKETING_CONTENT[other].languageKey)
    expect(errors).toEqual([])
  })
}
