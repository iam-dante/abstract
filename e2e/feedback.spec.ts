import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

let app: ElectronApplication
let page: Page
let dataDir: string
const shots = join('test-results', 'screens')

type Saved = {
  projects: Array<{ name: string; icon: string; trashedAt: number | null }>
  papers: Array<{ title: string; trashedAt: number | null }>
  highlights: Array<{ text: string; rects: unknown[]; color: string }>
  drafts: Array<{ files: Array<{ path: string; content: string }> }>
  settings: { paperTheme: string; theme: string; readerPanelWidth: number }
}
const saved = async (): Promise<Saved> => JSON.parse(await readFile(join(dataDir, 'library.json'), 'utf8')) as Saved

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

test('sidebar top bar has no app name, logo or dropdown', async () => {
  const top = page.locator('aside header').first()
  await expect(top).not.toContainText('Abstract')
  await expect(top.locator('svg')).toHaveCount(1)
})

test('projects can be renamed, re-iconed and reordered', async () => {
  await page.getByRole('button', { name: 'Options for RLHF Reading Group' }).click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.getByLabel('Project name').first().fill('Alignment Reading')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: /^Alignment Reading/ })).toBeVisible()

  await page.getByRole('button', { name: /^Sparse Attention Thesis/ }).click()
  await page.getByRole('button', { name: 'Change project icon' }).click()
  await page.getByRole('button', { name: 'Icon brain' }).click()
  await page.keyboard.press('Escape')
  const title = page.locator('main').getByLabel('Project name')
  await title.fill('Sparse Attention (thesis)')
  await title.press('Enter')

  const topTwo = async (): Promise<string[]> => (await saved()).projects.map((p) => p.name).slice(0, 2)
  await expect
    .poll(async () => {
      if ((await topTwo())[0] !== 'Diffusion Models') await page.getByTestId('project-Diffusion Models').dragTo(page.getByTestId('project-Sparse Attention (thesis)'))
      return topTwo()
    }, { intervals: [600, 1000, 1500] })
    .toEqual(['Diffusion Models', 'Sparse Attention (thesis)'])
  await expect.poll(async () => (await saved()).projects.find((p) => p.name === 'Sparse Attention (thesis)')?.icon).toBe('brain')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '15-projects.png') })
})

test('trash opens and restores papers and projects', async () => {
  await page.getByRole('button', { name: /^Sparse Attention \(thesis\)/ }).click()
  await page.getByRole('button', { name: 'Options for Reformer: The Efficient Transformer' }).click()
  await page.getByRole('menuitem', { name: 'Move to trash' }).click()
  await page.getByRole('button', { name: 'Options for Mechanistic Interp' }).click()
  await page.getByRole('menuitem', { name: 'Move to trash' }).click()

  await page.getByRole('button', { name: /^Trash/ }).click()
  const trash = page.getByTestId('trash-view')
  await expect(trash).toContainText('Reformer: The Efficient Transformer')
  await expect(trash).toContainText('Mechanistic Interp')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '16-trash.png') })
  await trash.getByRole('button', { name: 'Restore' }).first().click()
  await trash.getByRole('button', { name: 'Restore' }).first().click()
  await expect(trash).toContainText('Trash is empty')
  await expect.poll(async () => (await saved()).papers.filter((p) => p.trashedAt !== null).length).toBe(0)
})

test('highlighting part of a paragraph stores only the selected words', async () => {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
  await page.keyboard.type('Attention Is All')
  await page.keyboard.press('Enter')
  const span = page.locator('[data-page="1"] .textLayer span', { hasText: 'Intuitively' }).first()
  await expect(span).toBeVisible({ timeout: 15_000 })
  const box = await span.boundingBox()
  if (box === null) throw new Error('expected the "Intuitively" line on page 1')
  await page.mouse.move(box.x + 25, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height / 2, { steps: 8 })
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 1.6, { steps: 8 })
  await page.mouse.up()
  await expect(page.getByTestId('selection-toolbar')).toBeVisible()
  await page.getByRole('button', { name: 'Highlight purple' }).click()

  const highlight = await expect
    .poll(async () => (await saved()).highlights.find((h) => h.color === 'purple'))
    .toBeDefined()
    .then(async () => (await saved()).highlights.find((h) => h.color === 'purple'))
  expect(highlight?.text).toContain('the query asks a question')
  expect(highlight?.text).not.toContain('Scaled Dot-Product')
  expect(highlight?.text.length).toBeLessThan(160)
  expect(highlight?.rects.length).toBeLessThanOrEqual(2)
})

test('paper dark mode changes only the paper and the notes panel resizes', async () => {
  await page.getByRole('button', { name: 'Dark paper' }).click()
  await expect(page.locator('.paper-dark')).toHaveCount(1)
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  await page.waitForTimeout(600)
  const panel = page.getByTestId('notes-panel')
  const before = (await panel.boundingBox())?.width ?? 0
  const handle = await page.getByTestId('panel-resizer').boundingBox()
  if (handle === null) throw new Error('resizer not found')
  await page.mouse.move(handle.x + handle.width / 2, handle.y + 300)
  await page.mouse.down()
  await page.mouse.move(handle.x - 120, handle.y + 300, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  const after = (await panel.boundingBox())?.width ?? 0
  expect(after).toBeGreaterThan(before + 100)
  await expect.poll(async () => (await saved()).settings.paperTheme).toBe('dark')
  await expect.poll(async () => (await saved()).settings.readerPanelWidth).toBeGreaterThan(540)
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(shots, '17-paper-dark.png') })
  await page.getByRole('button', { name: 'Light paper' }).click()
})

test('cite in draft inserts a cleaned quote and @ search cites while writing', async () => {
  const span = page.locator('[data-page="1"] .textLayer span', { hasText: 'Additive' }).first()
  const box = await span.boundingBox()
  if (box === null) throw new Error('expected the "Additive" line')
  await page.mouse.move(box.x + 1, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 6 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Cite in draft' }).click()
  await expect(page.getByTestId('cite-snippet')).toContainText('\\cite{vaswani2017attention}')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '18-cite-in-draft.png') })
  await page.getByTestId('cite-insert').click()
  await expect
    .poll(async () => (await saved()).drafts[0]?.files.find((f) => f.path === 'sections/background.tex')?.content ?? '')
    .toMatch(/``Additive[^`]*'' \\cite\{vaswani2017attention\}\s*$/)

  await page.getByRole('button', { name: /^Drafts/ }).click()
  await page.getByRole('button', { name: /^Thesis — Chapter 2/ }).click()
  await page.getByRole('button', { name: 'introduction.tex', exact: true }).click()
  await page.locator('.cm-content').click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
  await page.keyboard.type(' See @beltag')
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('Longformer')
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(shots, '19-at-cite.png') })
  await page.keyboard.press('Enter')
  await expect(page.locator('.cm-content')).toContainText('See \\cite{beltagy2020longformer}')
  await expect(page.getByTestId('latex-preview')).toContainText('See [')
})

test('pages render sharp, fit the reading width, and highlights show on light paper in a dark app', async () => {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+,' : 'Control+,')
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.locator('html')).toHaveClass(/dark/)

  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
  await page.keyboard.type('Attention Is All')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Fit to width' })).toContainText('Fit')
  await expect(page.locator('.paper-dark')).toHaveCount(0)

  const firstPage = page.locator('[data-page="1"]')
  await expect(firstPage.locator('.textLayer span').first()).toBeVisible({ timeout: 15_000 })
  const geometry = await firstPage.evaluate((el) => {
    const canvas = el.querySelector('canvas')
    const scroller = el.closest('[data-testid="pdf-scroller"]')
    return {
      cssWidth: el.getBoundingClientRect().width,
      canvasRatio: canvas === null ? 0 : canvas.width / canvas.getBoundingClientRect().width,
      available: scroller === null ? 0 : scroller.clientWidth
    }
  })
  expect(geometry.canvasRatio).toBeGreaterThanOrEqual(1.99)
  expect(geometry.cssWidth).toBeLessThanOrEqual(geometry.available)
  expect(geometry.cssWidth).toBeGreaterThan(geometry.available - 80)

  const hl = firstPage.locator('.hl-yellow').first()
  await expect(hl).toBeVisible()
  const style = await hl.evaluate((el) => {
    const cs = getComputedStyle(el)
    return { blend: cs.mixBlendMode, background: cs.backgroundColor }
  })
  expect(style.blend).toBe('multiply')
  expect(style.background).not.toBe('rgba(0, 0, 0, 0)')
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(shots, '20-dark-app-light-paper.png') })
})
