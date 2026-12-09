import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

type Saved = { papers: Array<{ id: string; title: string; notes: string; tagIds: string[] }>; tags: Array<{ id: string; name: string }>; highlights: Array<{ id: string; paperId: string; comment: string; label?: string }> }

let app: ElectronApplication
let page: Page
let dataDir: string
const saved = async (): Promise<Saved> => JSON.parse(await readFile(join(dataDir, 'library.json'), 'utf8')) as Saved
const attention = async (): Promise<Saved['papers'][number]> => {
  const paper = (await saved()).papers.find((p) => p.title.startsWith('Attention Is All You Need'))
  if (paper === undefined) throw new Error('demo paper missing')
  return paper
}

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'abstract-notes-e2e-'))
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...process.env, ABSTRACT_DATA_DIR: dataDir, ABSTRACT_SEED: 'demo' } })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('main').getByLabel('Project name')).toHaveValue('Sparse Attention Thesis')
  await page.getByRole('button', { name: /Attention Is All You Need/ }).first().click()
  await expect(page.getByTestId('notes-panel')).toContainText('Reading notes')
})

test.afterAll(async () => {
  await app.close()
  await rm(dataDir, { recursive: true, force: true })
})

test('reading notes lose stray spaces and empty lines when you click away', async () => {
  const panel = page.getByTestId('notes-panel')
  await panel.getByRole('button', { name: 'Edit reading notes' }).click()
  const notes = panel.getByLabel('Reading notes')
  await notes.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
  await notes.pressSequentially('\n\n\nA new thought   \n\n\n\n')
  await panel.getByRole('heading', { name: 'Reading notes' }).click()
  await expect.poll(async () => (await attention()).notes).toMatch(/\S\n\nA new thought$/)
})

test('highlight comments are trimmed too', async () => {
  const comment = page.getByTestId('notes-panel').locator('textarea[data-comment]').first()
  await comment.fill('Worth citing.   \n\n\n')
  await page.getByTestId('notes-panel').getByRole('heading', { name: 'Reading notes' }).click()
  await expect(comment).toHaveValue('Worth citing.')
})

test('tags can be added, created and removed while reading', async () => {
  const panel = page.getByTestId('notes-panel')
  await panel.getByRole('button', { name: 'Add tag' }).click()
  const picker = page.getByTestId('tag-picker')
  await picker.getByLabel('Tag name').fill('meth')
  await picker.getByLabel('Tag name').press('Enter')
  await expect(panel.getByTestId('paper-tag').filter({ hasText: 'Methods' })).toBeVisible()

  await picker.getByLabel('Tag name').fill('Read again')
  await expect(picker).toContainText('Create “Read again”')
  await picker.getByLabel('Tag name').press('Enter')
  await expect(panel.getByTestId('paper-tag').filter({ hasText: 'Read again' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(picker).toHaveCount(0)

  await expect
    .poll(async () => {
      const lib = await saved()
      const names = (await attention()).tagIds.map((id) => lib.tags.find((t) => t.id === id)?.name)
      return names
    })
    .toEqual(expect.arrayContaining(['Methods', 'Read again']))
  // The new tag also shows in the sidebar.
  await expect(page.getByRole('navigation').getByRole('button', { name: /Read again/ })).toBeVisible()

  await panel.getByRole('button', { name: 'Remove tag Methods' }).click()
  await expect(panel.getByTestId('paper-tag').filter({ hasText: 'Methods' })).toHaveCount(0)
  await expect.poll(async () => {
    const lib = await saved()
    return (await attention()).tagIds.map((id) => lib.tags.find((t) => t.id === id)?.name)
  }).not.toContain('Methods')
})

test('highlight quotes are upright Inter, not an italic serif', async () => {
  const quote = page.getByTestId('notes-panel').locator('.highlight-quote').first()
  await expect.poll(() => quote.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Inter/)
  expect(await quote.evaluate((el) => getComputedStyle(el).fontStyle)).toBe('normal')
})

test('the Notes tab lists only highlights with a note; every highlight is on the Highlights tab', async () => {
  const panel = page.getByTestId('notes-panel')
  const paper = await attention()
  const all = (await saved()).highlights.filter((h) => h.paperId === paper.id)
  const withNote = all.filter((h) => h.comment.trim() !== '')
  expect(withNote.length).toBeLessThan(all.length)
  await expect(panel.locator('textarea[data-comment]')).toHaveCount(withNote.length)
  await panel.getByRole('button', { name: /^Highlights/ }).click()
  await expect(panel.locator('textarea[data-comment]')).toHaveCount(all.length)
})

test('a highlight can take any category, or none', async () => {
  const panel = page.getByTestId('notes-panel')
  const block = panel.locator('textarea[data-comment]').first().locator('..')
  const id = await panel.locator('textarea[data-comment]').first().getAttribute('data-comment')
  const labelOf = async (): Promise<string | undefined> => (await saved()).highlights.find((h) => h.id === id)?.label
  const open = async (): Promise<void> => {
    const add = block.getByRole('button', { name: 'Add category' })
    if (await add.isVisible()) await add.click()
    else await block.getByRole('button', { name: /^Category:/ }).click()
  }
  await open()
  await page.getByTestId('label-picker').getByLabel('Category name').fill('Surprising')
  await page.getByTestId('label-picker').getByLabel('Category name').press('Enter')
  await expect(block.getByRole('button', { name: 'Category: Surprising' })).toBeVisible()
  await expect.poll(labelOf).toBe('Surprising')
  await block.getByRole('button', { name: 'Remove category' }).click()
  await expect(block.getByRole('button', { name: 'Add category' })).toBeVisible()
  await expect.poll(labelOf).toBe('')
})
