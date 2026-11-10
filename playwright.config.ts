import { defineConfig } from '@playwright/test'

// The tests run offline against the generated sample PDFs, so their text never changes.
// `npm run screens` instead downloads the real "Attention Is All You Need" for the docs.
if (process.env.SCREENS !== '1') process.env.ABSTRACT_SEED_PDF ??= 'sample'

export default defineConfig({
  testDir: 'e2e',
  // The screenshot spec rewrites docs/screens. It runs only through `npm run screens`.
  testIgnore: process.env.SCREENS === '1' ? [] : ['**/screens.spec.ts'],
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' }
})
