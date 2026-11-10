import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/**
 * Captures the screenshots used in the README and docs. Run with `npm run screens`.
 * Shots go to SCREENS_DIR (default: docs/screens).
 */
const shots = process.env.SCREENS_DIR ?? join('docs', 'screens')
let app: ElectronApplication
let page: Page
let dataDir: string

const shot = async (name: string): Promise<void> => {
  await expect(page.getByRole('status')).toHaveCount(0, { timeout: 5000 })
  await page.waitForTimeout(450)
  await page.screenshot({ path: join(shots, `${name}.png`) })
}

const setTheme = async (theme: 'light' | 'dark'): Promise<void> => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Appearance' }).click()
  await page.getByRole('button', { name: theme === 'dark' ? 'Dark' : 'Light', exact: true }).click()
  await page.keyboard.press('Escape')
}

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'abstract-screens-'))
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...process.env, ABSTRACT_DATA_DIR: dataDir, ABSTRACT_SEED: 'demo' } })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('main').getByLabel('Project name')).toHaveValue('Sparse Attention Thesis')
})

test.afterAll(async () => {
  await app.close()
  await rm(dataDir, { recursive: true, force: true })
})

test('library', async () => {
  await page.getByRole('tab', { name: /All papers/ }).click()
  await shot('01-library')
})

test('reader', async () => {
  await page.getByRole('button', { name: /Attention Is All You Need/ }).first().click()
  await expect(page.locator('[data-page="1"] .textLayer span').first()).toBeVisible({ timeout: 15_000 })
  // Highlight quotes take the paper's own typeface (Times for this NeurIPS paper).
  await expect.poll(() => page.getByTestId('notes-panel').locator('.paper-quote').first().evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/Times/)
  // With the real paper this is a line of the abstract; with the offline sample, the title.
  const bleu = page.locator('[data-page="1"] .textLayer span', { hasText: '28.4 BLEU' })
  const span = (await bleu.count()) > 0 ? bleu.first() : page.locator('[data-page="1"] .textLayer span', { hasText: 'Transformer' }).first()
  const box = await span.boundingBox()
  if (box === null) throw new Error('expected a line to select on page 1')
  await page.mouse.move(box.x + 1, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByTestId('selection-toolbar')).toBeVisible()
  await shot('03-selection')
  await page.keyboard.press('Escape')
  await page.mouse.click(box.x - 40, box.y - 120)

  await page.getByTestId('notes-panel').getByRole('button', { name: 'Add tag' }).click()
  await page.getByTestId('tag-picker').getByLabel('Tag name').fill('me')
  await shot('06-tags')
  await page.keyboard.press('Escape')

  // The hero shot: jump to the page with Figure 2, the attention equation and two highlights.
  await page.getByTestId('notes-panel').getByRole('button', { name: /much faster and more/ }).first().click()
  await page.waitForTimeout(900)
  await page.keyboard.press('Escape')
  await shot('02-reader')

  await page.getByTestId('notes-panel').getByRole('button', { name: 'Link', exact: true }).first().click()
  await expect(page.getByRole('dialog')).toContainText('LINK SELECTION')
  await page.keyboard.type('reformer')
  await shot('04-link')
  await page.keyboard.press('Enter')
  const chip = page.getByTestId('notes-panel').getByRole('button', { name: /Reformer/ })
  await chip.click()
  await expect(page.getByTestId('peek-card')).toContainText('Reformer')
  await shot('05-peek')
  await page.getByRole('button', { name: 'Close peek' }).click()
})

test('drafts', async () => {
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await shot('11-new-draft')
  await page.getByRole('button', { name: /^Thesis — Chapter 2/ }).click()
  await expect(page.getByTestId('latex-preview').locator('.katex').first()).toBeVisible()
  await shot('08-editor')

  await page.getByRole('button', { name: 'background.tex', exact: true }).click()
  await page.locator('.cm-content').click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
  await page.getByRole('button', { name: 'Equation' }).click()
  await page.getByTestId('equation-input').fill('E = mc^2')
  await shot('09-equation')
  await page.keyboard.press('Escape')

  await page.locator('.cm-content').click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
  await page.keyboard.type(' See @beltag')
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('Longformer')
  await shot('19-at-cite')
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Guide' }).click()
  await expect(page.getByText('Cheat sheet')).toBeVisible()
  await shot('10-cite')
})

test('settings and backup', async () => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await shot('07-settings')
  await page.getByRole('button', { name: 'Storage & backup' }).click()
  await shot('12-storage')
  await page.getByRole('button', { name: /This computer \+ Google Drive/ }).click()
  await expect(page.getByRole('dialog')).toContainText('Keep your library in Google Drive')
  await shot('13-drive')
  await page.keyboard.press('Escape')
})

test('dark', async () => {
  await setTheme('dark')
  await page.getByRole('button', { name: 'Recently read' }).click()
  await shot('14-dark-library')
  await page.getByRole('button', { name: /Attention Is All You Need/ }).first().click()
  await expect(page.locator('[data-page="1"] .textLayer span').first()).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Dark paper' }).click()
  await shot('20-dark-reader')
  await page.getByRole('button', { name: 'Light paper' }).click()
  await setTheme('light')
})
