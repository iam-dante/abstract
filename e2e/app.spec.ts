import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

let app: ElectronApplication
let page: Page
let dataDir: string
const shots = join('test-results', 'screens')

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'abstract-e2e-'))
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...process.env, ABSTRACT_DATA_DIR: dataDir, ABSTRACT_SEED: 'demo' } })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('main').getByLabel('Project name')).toHaveValue('Sparse Attention Thesis')
})

test.afterAll(async () => {
  await app.close()
  await rm(dataDir, { recursive: true, force: true })
})

test('library lists the seeded project with status filters', async () => {
  await expect(page.getByRole('button', { name: /Attention Is All You Need/ }).first()).toBeVisible()
  await page.getByRole('tab', { name: /Finished/ }).click()
  await expect(page.getByRole('button', { name: /Longformer/ }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /Reformer/ })).toHaveCount(0)
  await page.getByRole('tab', { name: /All papers/ }).click()
  await page.waitForTimeout(800)
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '01-library.png') })
})

test('reader renders the PDF and turns a selection into a saved highlight', async () => {
  await page.getByRole('button', { name: /Attention Is All You Need/ }).first().click()
  const textLayer = page.locator('[data-page="1"] .textLayer span').first()
  await expect(textLayer).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('notes-panel')).toContainText('Reading notes')
  await page.waitForTimeout(500)
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '02-reader.png') })

  const before = await page.locator('.hl').count()
  const span = page.locator('[data-page="1"] .textLayer span', { hasText: 'Transformer' }).first()
  const box = await span.boundingBox()
  if (box === null) throw new Error('expected a text span containing "Transformer" on page 1')
  await page.mouse.move(box.x + 1, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByTestId('selection-toolbar')).toBeVisible()
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '03-selection.png') })
  await page.getByRole('button', { name: 'Highlight green' }).click()
  await expect.poll(() => page.locator('.hl').count()).toBeGreaterThan(before)

  await expect
    .poll(async () => {
      const lib = JSON.parse(await readFile(join(dataDir, 'library.json'), 'utf8')) as { highlights: Array<{ color: string }> }
      return lib.highlights.filter((h) => h.color === 'green').length
    }, { message: 'green highlight persisted to library.json' })
    .toBeGreaterThan(1)
})

test('link dialog connects a highlight to another paper and the peek opens', async () => {
  await page.getByTestId('notes-panel').getByRole('button', { name: 'Link', exact: true }).first().click()
  await expect(page.getByRole('dialog')).toContainText('LINK SELECTION')
  await page.keyboard.type('reformer')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '04-link.png') })
  await page.keyboard.press('Enter')
  const chip = page.getByTestId('notes-panel').getByRole('button', { name: /Reformer/ })
  await expect(chip).toBeVisible()
  await chip.click()
  await expect(page.getByTestId('peek-card')).toContainText('Reformer')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '05-peek.png') })
  await page.getByRole('button', { name: 'Close peek' }).click()
})

test('drafts render LaTeX with numbered equations and library citations', async () => {
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await page.getByRole('button', { name: /^Thesis — Chapter 2/ }).click()
  const preview = page.getByTestId('latex-preview')
  await expect(preview).toContainText('Scaled dot-product attention')
  await expect(preview.locator('.katex').first()).toBeVisible()
  await expect(preview).toContainText('(2.1)')
  await expect(preview.locator('.tex-cite').first()).toHaveText('[1]')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '08-editor.png') })

  await page.getByRole('button', { name: 'background.tex', exact: true }).click()
  await page.locator('.cm-content').click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
  await page.getByRole('button', { name: 'Equation' }).click()
  await page.getByTestId('equation-input').fill('E = mc^2')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '09-equation.png') })
  await page.getByTestId('equation-insert').click()
  await expect(preview).toContainText('(2.2)')

  await page.getByRole('button', { name: 'Cite', exact: true }).click()
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('Attention Is All You Need')
  await page.keyboard.press('Escape')
  await page.getByRole('tab', { name: 'Guide' }).click()
  await expect(page.getByText('Cheat sheet')).toBeVisible()
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '10-cite.png') })
})

test('new draft from a template opens in the editor', async () => {
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await page.getByRole('button', { name: /NeurIPS 2025/ }).click()
  await page.getByLabel('Draft title').fill('Sliding windows revisited')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '11-new-draft.png') })
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(page.getByTestId('latex-preview')).toContainText('Sliding windows revisited')
})

test('settings switch the app to dark mode and show storage options', async () => {
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '07-settings.png') })
  await page.getByRole('button', { name: 'Storage & backup' }).click()
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '12-storage.png') })
  await page.getByRole('button', { name: /This computer \+ Google Drive/ }).click()
  await expect(page.getByRole('dialog')).toContainText('Keep your library in Google Drive')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '13-drive.png') })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Recently read' }).click()
  await page.waitForTimeout(600)
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '14-dark-library.png') })
})
