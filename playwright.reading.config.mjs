import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  testMatch: '*.spec.mjs',
  outputDir: 'output/playwright/results',
  reporter: [['list'], ['json', { outputFile: 'output/playwright/results.json' }]],
  timeout: 60000,
  expect: { timeout: 7000 },
  workers: 2,
  retries: 0,
  use: { baseURL: 'http://127.0.0.1:4189', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: ['chromium', 'webkit'].flatMap(browserName => [1440, 390].map(width => ({
    name: `${browserName}-${width}`,
    use: { browserName, viewport: { width, height: width === 390 ? 844 : 900 } },
  }))),
  webServer: { command: 'node tests/browser/serve.mjs', url: 'http://127.0.0.1:4189', reuseExistingServer: false },
})
