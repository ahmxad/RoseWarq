import { defineConfig } from '@playwright/test'

// Drives the built app (out/), never the packaged one: its fuses turn off the inspector that
// Playwright needs. `npm run test:e2e` builds first.
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  // One Electron at a time: each test gets its own app, profile and folders.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : 'list',
  projects: [
    { name: 'e2e', testIgnore: /perf\.spec\.ts/ },
    { name: 'perf', testMatch: /perf\.spec\.ts/, timeout: 300_000 }
  ]
})
