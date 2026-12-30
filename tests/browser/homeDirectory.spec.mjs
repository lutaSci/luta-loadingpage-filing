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
  test(`the ${locale} homepage keeps the selected language, directory and reading destinations`, async ({ page, baseURL }) => {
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
    const desktop = page.viewportSize().width >= 1024
    const languageMenu = desktop ? '.top-locale' : '.mobile-language'
    const link = page.locator(`${languageMenu} a[lang="${other}"]`)
    const destination = `/global/${other}` + (sensitive ? '' : '?utm_source=example')
    await expect(link).toHaveAttribute('href', destination)
    await expect(page).toHaveTitle(getMarketingSeoModel(MARKETING_CONTENT[locale], '/').title)
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://lutaai.com/')
    await expect(page.locator('link[hreflang="x-default"]')).toHaveAttribute('href', 'https://lutaai.com/')
    await page.locator('.home-languages a[href="#reading-directory"]').click()
    await expect(page.locator('#directory-title')).toBeInViewport()
    const titles = page.locator('#reading-directory h3 a')
    await expect(titles).toHaveCount(3)
    await expect(titles.first()).toHaveAttribute('href', `/global/${locale}/sutras/heart-sutra`)
    await titles.first().hover()
    await expect(titles.first()).toHaveCSS('text-decoration-line', 'none')
    await expect(page.locator('.footer-picks a:not(.footer-more)')).toHaveCount(5)
    for (const section of ['.feature-links', '.site-footer']) {
      const about = page.locator(section).getByRole('link', { name: '了解汝塔', exact: true })
      await expect(about).toHaveAttribute('href', `/global/${locale}/about-luta`)
    }
    await expect(page.locator('.site-nav > a, .site-nav > .site-reading-menu > a')).toHaveText([
      'App 功能',
      locale === 'zh-tw' ? '閱讀日常' : '阅读日常',
      locale === 'zh-tw' ? '閱讀專區' : '阅读专区',
      '了解汝塔',
    ])
    await expect(page.locator('.site-nav > a[href$="/about-luta"]')).toHaveAttribute('href', `/global/${locale}/about-luta`)
    await expect(page.locator('.site-mobile-menu > a[href$="/about-luta"]')).toHaveAttribute('href', `/global/${locale}/about-luta`)
    for (const selector of ['.rowhead a', '.footer-picks .footer-more', '#try-reading .secondary']) {
      await expect(page.locator(selector)).toHaveAttribute('href', `/global/${locale}/sutras`)
    }
    if (desktop) await page.locator('.top-locale button').click()
    await expect(link).toHaveAttribute('href', destination + '#reading-directory')
    await link.click()
    await expect(page).toHaveURL(baseURL + destination + '#reading-directory')
    await expect(page).toHaveTitle(MARKETING_CONTENT[other].metadata.title)
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://lutaai.com/global/' + other)
    await expect(page.locator('#directory-title')).toBeInViewport()
    await expect(titles.first()).toHaveAttribute('href', `/global/${other}/sutras/heart-sutra`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await page.evaluate(() => localStorage.getItem('preferred-language'))).toBe(MARKETING_CONTENT[other].languageKey)
    expect(errors).toEqual([])
  })
}

test('reading daily preserves both fragments and supports manual browsing without motion', async ({ page, baseURL }) => {
  await page.route('**/*', route => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort())
  const locale = page.viewportSize().width < 760 ? 'zh-tw' : 'zh-cn'
  const home = '/global/' + locale
  await page.goto(home + '#scenes')
  const daily = page.locator('#remember')
  const toggle = daily.locator('.pager + .daily-toggle')
  await expect(toggle).toBeVisible()
  const last = await daily.getByRole('tab').last().boundingBox()
  const control = await toggle.boundingBox()
  if (page.viewportSize().width < 760) expect(control.y).toBeGreaterThanOrEqual(last.y + last.height)
  else expect(control.x).toBeGreaterThanOrEqual(last.x + last.width)
  const fill = daily.locator('[aria-selected=true] em')
  await expect(fill).toHaveCSS('animation-play-state', 'running')
  await toggle.click()
  await expect(fill).toHaveCSS('animation-play-state', 'paused')
  await toggle.click()
  await expect(fill).toHaveCSS('animation-play-state', 'running')
  await expect(daily.getByRole('tab')).toHaveCount(6)
  await expect(page.locator(':is(.site-nav,.site-mobile-menu) > a[href$="#scenes"]')).toHaveCount(0)
  const action = daily.locator('.daily-action')
  const heart = home + '/sutras/heart-sutra'
  await expect(action).toHaveAttribute('href', heart + '#pT08p0848c0601')
  await expect(action).toBeInViewport()
  await expect(page.locator('#try-reading .secondary')).toHaveAttribute('href', home + '/sutras')
  const hints = daily.locator('.slip.on')
  await daily.getByRole('tab', { name: /通勤 · (听经|聽經)/ }).click()
  await expect(daily.locator('.scene img').nth(2)).toHaveAttribute('alt', /耳(机听《心经》|機聽《心經》)/)
  await expect(hints).toHaveCount(1)
  await expect(hints).toContainText(/《心经》|《心經》/)
  await expect(hints.locator('.meter')).toBeVisible()
  await expect(daily.locator('.copy')).toContainText(/《心经》|《心經》/)
  await expect(action).toHaveText(/試聽《心經》1:36|试听《心经》1:36/)
  await action.click()
  await expect(daily.locator('audio')).toBeVisible()
  await daily.getByRole('tab').nth(3).click()
  await expect(daily.locator('audio')).toHaveCount(0)
  await expect(action).toHaveText(/在 App (問塔寶|问塔宝)/)
  await expect(daily.locator('.source-verse.on')).toContainText(/照见五蕴皆空|照見五蘊皆空/)
  await expect(daily.locator('a.slip.on')).toContainText(/塔宝|塔寶/)
  await expect(daily.locator('.pager')).toHaveAttribute('data-running', 'false')
  await daily.locator('.next').click()
  await expect(hints).toHaveCount(1)
  await expect(daily.locator('a.slip.on')).toContainText('今日持咒')
  await expect(action).toHaveText(/在 App (記錄遍數|记录遍数)/)
  await toggle.click()
  await expect(daily.locator('.pager')).toHaveAttribute('data-running', 'true')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(home + '#remember')
  await expect(daily.locator('.daily-toggle')).toHaveCount(0)
  const tabs = daily.getByRole('tab')
  await tabs.first().press('End')
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true')
  await expect(action).toHaveText(/在 App (寫筆記|写笔记)/)
  await expect(daily.locator('.source-verse.on')).toContainText(/心无罣碍|心無罣礙/)
  await tabs.last().press('ArrowRight')
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true')
  await daily.locator('.scene.near').first().click()
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
  await expect(daily.locator('.word')).toContainText(/挂碍|罣礙/)
  await expect(action).toHaveAttribute('href', heart)
  await expect(action).toHaveText(/對照讀《心經》|对照读《心经》/)
})
