import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  // The screenshot spec rewrites docs/screens. It runs only through `npm run screens`.
  testIgnore: process.env.SCREENS === '1' ? [] : ['**/screens.spec.ts'],
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' }
})
