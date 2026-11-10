import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

let app: ElectronApplication
let page: Page
let base: string
let dataDir: string

/** Answers the next native save or open dialog with `path`, as if the user picked it. */
const answerDialogs = async (path: string): Promise<void> => {
  await app.evaluate(({ dialog }, chosen) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: chosen })) as typeof dialog.showSaveDialog
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [chosen] })) as typeof dialog.showOpenDialog
  }, path)
}

const openStorage = async (): Promise<void> => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Storage & backup' }).click()
}

test.beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'abstract-backup-e2e-'))
  dataDir = join(base, 'Abstract')
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...process.env, ABSTRACT_DATA_DIR: dataDir, ABSTRACT_SEED: 'demo' } })
  page = await app.firstWindow()
  await expect(page.locator('main').getByLabel('Project name')).toHaveValue('Sparse Attention Thesis')
})

test.afterAll(async () => {
  await app.close()
  await rm(base, { recursive: true, force: true })
})

test('a backup saves the library and restores it after a change', async () => {
  const zip = join(base, 'Abstract backup.zip')
  await openStorage()
  await answerDialogs(zip)
  await page.getByRole('button', { name: /Save backup/ }).click()
  await expect(page.getByRole('status')).toContainText('Backup saved')

  // Change the library after the backup: rename the project.
  await page.keyboard.press('Escape')
  const name = page.locator('main').getByLabel('Project name')
  await name.fill('Renamed after backup')
  await name.press('Enter')
  await expect
    .poll(async () => (await readFile(join(dataDir, 'library.json'), 'utf8')).includes('Renamed after backup'))
    .toBe(true)

  await openStorage()
  await page.getByRole('button', { name: /Restore from backup/ }).click()
  const confirm = page.getByRole('alertdialog', { name: 'Restore backup' })
  await expect(confirm).toContainText('10 papers')
  await confirm.getByRole('button', { name: 'Replace my library' }).click()

  // The window reloads with the backed-up library.
  await expect(page.locator('main').getByLabel('Project name')).toHaveValue('Sparse Attention Thesis', { timeout: 15_000 })
  const saved = await readFile(join(dataDir, 'library.json'), 'utf8')
  expect(saved).not.toContain('Renamed after backup')
  // The replaced library was moved aside, not deleted.
  const aside = (await readdir(base)).find((f) => f.startsWith('Abstract (before restore'))
  expect(aside).toBeDefined()
  expect(await readFile(join(base, aside ?? '', 'library.json'), 'utf8')).toContain('Renamed after backup')
})
