import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

type Saved = { drafts: Array<{ id: string; title: string; trashedAt: number | null }> }

let app: ElectronApplication
let page: Page
let dataDir: string
const saved = async (): Promise<Saved> => JSON.parse(await readFile(join(dataDir, 'library.json'), 'utf8')) as Saved
const thesis = async (): Promise<Saved['drafts'][number] | undefined> => (await saved()).drafts.find((d) => d.title === 'Thesis — Chapter 2')

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'abstract-drafts-e2e-'))
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...process.env, ABSTRACT_DATA_DIR: dataDir, ABSTRACT_SEED: 'demo' } })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('main').getByLabel('Project name')).toHaveValue('Sparse Attention Thesis')
})

test.afterAll(async () => {
  await app.close()
  await rm(dataDir, { recursive: true, force: true })
})

test('a draft can be moved to the trash from its card and restored', async () => {
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await page.getByRole('button', { name: 'Options for Thesis — Chapter 2' }).click()
  await page.getByRole('menuitem', { name: 'Move to trash' }).click()
  await expect(page.getByTestId('draft-card')).toHaveCount(0)
  await expect.poll(async () => (await thesis())?.trashedAt).not.toBeNull()

  await page.getByRole('button', { name: /^Trash/ }).click()
  const trash = page.getByTestId('trash-view')
  await expect(trash).toContainText('Thesis — Chapter 2')
  await trash.getByRole('button', { name: 'Restore' }).click()
  await expect.poll(async () => (await thesis())?.trashedAt).toBeNull()
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await expect(page.getByTestId('draft-card')).toHaveCount(1)
})

test('deleting a draft forever removes it and its files', async () => {
  const id = (await thesis())?.id
  if (id === undefined) throw new Error('demo draft missing')
  // Give the draft an image and a compile cache on disk.
  await mkdir(join(dataDir, 'drafts', id, 'figures'), { recursive: true })
  await writeFile(join(dataDir, 'drafts', id, 'figures', 'plot.png'), 'png')
  await mkdir(join(dataDir, 'builds', id), { recursive: true })

  // Trash it from inside the editor.
  await page.getByTestId('draft-card').getByRole('button', { name: /^Thesis — Chapter 2/ }).click()
  await page.getByRole('button', { name: 'Move draft to trash' }).click()
  await expect(page.getByRole('heading', { name: 'Drafts' })).toBeVisible()

  await page.getByRole('button', { name: /^Trash/ }).click()
  await page.getByTestId('trash-view').getByRole('button', { name: 'Delete forever' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete forever' }).click()
  await expect.poll(async () => (await thesis()) === undefined).toBe(true)
  await expect.poll(() => existsSync(join(dataDir, 'drafts', id))).toBe(false)
  expect(existsSync(join(dataDir, 'builds', id))).toBe(false)
})
