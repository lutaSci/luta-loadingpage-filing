import { test, expect } from '@playwright/test'

for (const lang of ['zh-tw', 'zh-cn']) {
  test('reading controls stay usable before and after a privacy choice: ' + lang, async ({ page, baseURL }) => {
    await page.route('**/*', route => route.request().url().startsWith(baseURL + '/') ? route.continue() : route.abort())
    await page.goto('/global/' + lang + '/sutras/heart-sutra')
    const prompt = page.locator('[data-measurement-prompt]')
    const player = page.locator('.reading-player')
    await expect(prompt).toBeVisible()
    await page.locator('audio').evaluate(audio => { audio.muted = true })
    await page.locator('#listen').click()
    await expect(player).toBeVisible()
    await expect.poll(() => page.evaluate(() =>
      document.querySelector('[data-measurement-prompt]').getBoundingClientRect().top -
      document.querySelector('.reading-player').getBoundingClientRect().bottom
    )).toBeGreaterThanOrEqual(7)
    await player.locator('button').first().click()
    await expect(page.locator('audio')).toHaveJSProperty('paused', true)
    await player.locator('input').click()
    await player.locator('button').last().click()
    await expect(player).toHaveCount(0)
    await expect(prompt).toBeVisible()
    await page.locator('#listen').click()
    await prompt.getByRole('button', { name: /^(僅必要|仅必要)$/ }).click()
    await expect(prompt).toHaveCount(0)
    await expect(player).toHaveCSS('bottom', '16px')
    await player.locator('button').last().click()
    await expect(player).toHaveCount(0)
  })
}
