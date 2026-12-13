import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'

let app: ElectronApplication
let page: Page
let dataDir: string

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'abstract-menus-e2e-'))
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...process.env, ABSTRACT_DATA_DIR: dataDir, ABSTRACT_SEED: 'demo' } })
  page = await app.firstWindow()
  // Tall enough that a menu fits below its button; near the window's edge a menu moves up to stay inside.
  await page.setViewportSize({ width: 1440, height: 1000 })
  await expect(page.locator('main').getByLabel('Project name')).toHaveValue('Sparse Attention Thesis')
})

test.afterAll(async () => {
  await app.close()
  await rm(dataDir, { recursive: true, force: true })
})

/** Opens a ⋯ menu and checks that it appears right below the button that opened it. */
const expectMenuUnder = async (trigger: Locator): Promise<void> => {
  await trigger.hover()
  await trigger.click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  await page.waitForTimeout(300)
  const button = await trigger.boundingBox()
  const box = await menu.boundingBox()
  if (button === null || box === null) throw new Error('missing boxes')
  expect(Math.abs(box.x - button.x)).toBeLessThan(24)
  expect(box.y - (button.y + button.height)).toBeGreaterThanOrEqual(0)
  expect(box.y - (button.y + button.height)).toBeLessThan(24)
  await page.keyboard.press('Escape')
}

test('paper card menus open next to their button, even after scrolling', async () => {
  await page.getByRole('tab', { name: /All papers/ }).click()
  await expectMenuUnder(page.getByRole('button', { name: 'Options for Attention Is All You Need' }))
  await page.locator('main .scroll-thin').first().evaluate((el) => el.scrollBy(0, 300))
  await expectMenuUnder(page.getByRole('button', { name: /^Options for Mamba/ }))
})

test('project and draft menus open next to their button', async () => {
  await expectMenuUnder(page.getByRole('button', { name: 'Options for RLHF Reading Group' }))
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await expectMenuUnder(page.getByRole('button', { name: /^Options for Thesis/ }))
})
