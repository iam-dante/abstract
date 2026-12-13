import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

let app: ElectronApplication
let page: Page
let dataDir: string

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'abstract-graph-'))
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...process.env, ABSTRACT_DATA_DIR: dataDir, ABSTRACT_SEED: 'demo' } })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
})

test.afterAll(async () => {
  await app.close()
  await rm(dataDir, { recursive: true, force: true })
})

test('the graph finds shared ideas and follows one across papers and writing', async () => {
  await page.getByRole('button', { name: 'Knowledge graph' }).first().click()
  const panel = page.getByRole('complementary', { name: 'Idea details' })
  // Tags are ideas, and phrases shared by several papers are found on their own.
  await expect(panel.getByRole('button', { name: /^Transformers/ })).toBeVisible()
  await expect(panel.getByRole('button', { name: /^Sliding-window/ })).toBeVisible()
  await expect(page.locator('[data-idea]')).not.toHaveCount(0)

  // Selecting an idea shows where it appears, including the user's own draft.
  await page.locator('[data-idea="Sliding-window"]').click()
  await expect(panel.getByRole('heading', { name: 'Sliding-window' })).toBeVisible()
  await expect(panel.getByText('Where it appears')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Thesis — Chapter 2' })).toBeVisible()
  await expect(panel.getByText('Your writing').first()).toBeVisible()
  // Its papers fan out around it on the canvas.
  await expect(page.locator('[data-source="Longformer: The Long-Document Transformer"]')).toBeVisible()

  // Following a connected idea keeps a trail back.
  const related = panel.getByRole('heading', { name: 'Meets these ideas' }).locator('xpath=..').getByRole('button').first()
  const next = (await related.locator('span.font-medium').innerText()).trim()
  await related.click()
  await expect(panel.getByRole('heading', { name: next })).toBeVisible()
  await expect(panel.getByRole('navigation', { name: 'Ideas you followed' })).toContainText('Sliding-window')
  await panel.getByRole('button', { name: 'Back' }).click()
  await expect(panel.getByRole('heading', { name: 'Sliding-window' })).toBeVisible()

  // Escape goes back to the list; a search narrows it.
  await page.keyboard.press('Escape')
  await panel.getByRole('textbox', { name: 'Find an idea or paper' }).fill('flash')
  await expect(panel.getByRole('button', { name: /^FlashAttention/ }).first()).toBeVisible()
  await expect(panel.getByRole('button', { name: /^Transformers/ })).toHaveCount(0)

  // Across all projects, the panel shows where projects meet, and an idea shows its projects.
  await panel.getByRole('textbox', { name: 'Find an idea or paper' }).fill('')
  await expect(panel.getByText('Where projects meet')).toBeVisible()
  await page.locator('[data-idea="Methods"]').click()
  await expect(panel.getByText('Crosses these projects')).toBeVisible()
  // A project chip opens that project's own graph on the same idea.
  await panel.getByRole('button', { name: /^Sparse Attention Thesis/ }).click()
  await expect(page.getByRole('tab', { name: /Sparse Attention Thesis/ })).toHaveAttribute('aria-selected', 'true')
  await expect(panel.getByRole('heading', { name: 'Methods' })).toBeVisible()
  await panel.getByRole('button', { name: 'Close' }).click()
  await expect(panel.getByText('The ideas inside this project only')).toBeVisible()
  // A project with a single paper explains what it needs.
  await page.getByRole('tab', { name: /RLHF Reading Group/ }).click()
  await expect(page.getByText('RLHF Reading Group needs one more source')).toBeVisible()
  await page.getByRole('button', { name: 'See all projects' }).click()
  await expect(page.getByRole('tab', { name: /All projects/ })).toHaveAttribute('aria-selected', 'true')

  // The project page links to its graph.
  await page.getByRole('button', { name: /^Sparse Attention Thesis/ }).first().click()
  await page.getByRole('button', { name: 'Idea graph' }).click()
  await expect(page.getByRole('tab', { name: /Sparse Attention Thesis/ })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: /All projects/ }).click()

  // A source in the panel opens the paper.
  await panel.getByRole('textbox', { name: 'Find an idea or paper' }).fill('')
  await page.locator('[data-idea="Transformers"]').click()
  await panel.getByRole('button', { name: 'Attention Is All You Need' }).click()
  await expect(page.getByRole('heading', { name: 'Reading notes' })).toBeVisible()
})
