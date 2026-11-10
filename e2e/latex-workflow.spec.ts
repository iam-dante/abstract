import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

let app: ElectronApplication | undefined
let page: Page
let dataDir: string
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const source = String.raw`\documentclass[11pt]{article}
\usepackage[margin=1in]{geometry}
\usepackage{graphicx}
\begin{document}
\section{First page}
The opening of the paper.
\newpage
\section{Second page}
The method starts on its own page.
\newpage
\section{Third page}
The final results appear here.
\end{document}`

const replaceSource = async (text: string): Promise<void> => {
  await page.locator('.cm-content').click()
  await page.keyboard.press(`${mod}+a`)
  await page.keyboard.insertText(text)
}

const toggleAutoCompile = async (): Promise<void> => {
  await page.getByRole('button', { name: 'Compile and export options' }).click()
  await page.getByRole('menuitem', { name: 'Compile automatically' }).click()
}

const compiled = async (): Promise<void> => {
  await expect(page.getByText(/Compiled in/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('compiled-pdf').locator('canvas')).toHaveCount(3)
  await expect.poll(() => page.getByTestId('compiled-pdf').locator('canvas').first().evaluate((c) => c instanceof HTMLCanvasElement ? c.width : 0)).toBeGreaterThan(400)
}

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'abstract-latex-workflow-'))
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...process.env, ABSTRACT_DATA_DIR: dataDir, ABSTRACT_SEED: 'demo' } })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await page.getByRole('button', { name: /Blank article/ }).click()
  await page.getByLabel('Draft title').fill('A paper across three pages')
  await page.getByRole('button', { name: 'Create draft' }).click()
  await replaceSource(source)
})

test.afterAll(async () => {
  await app?.close()
  if (dataDir !== undefined) await rm(dataDir, { recursive: true, force: true })
})

test('three explicit pages have separate sheets, source dividers, and page navigation', async () => {
  await expect(page.getByTestId('page-count')).toHaveText('/ 3')
  await expect(page.locator('.cm-page-break')).toHaveText(['Page 1', 'Page 2', 'Page 3'])
  await expect(page.getByTestId('cursor-page')).toHaveText('Page 3 of 3')
  for (const [i, title] of ['First page', 'Second page', 'Third page'].entries()) {
    const frame = page.getByTestId('paged-preview').locator(`[data-page="${i + 1}"]`)
    await frame.scrollIntoViewIfNeeded()
    const heading = frame.locator('h3', { hasText: title })
    await expect(heading).toBeAttached()
    expect(await heading.evaluate((el) => {
      const window = el.closest('.paper-window')
      if (window === null) return false
      const r = el.getBoundingClientRect()
      const box = window.getBoundingClientRect()
      return r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1
    })).toBe(true)
  }
  await page.getByLabel('Current page').fill('2')
  await page.getByLabel('Current page').press('Enter')
  await expect(page.getByLabel('Current page')).toHaveValue('2')
  await page.screenshot({ path: 'test-results/screens/26-three-pages.png' })
})

test('the page-break control inserts a real LaTeX command and updates pagination', async () => {
  await page.getByRole('button', { name: /Third page/ }).click()
  await page.keyboard.press('End')
  await page.getByRole('button', { name: 'Insert page break', exact: true }).click()
  await expect(page.getByTestId('page-count')).toHaveText('/ 4')
  await expect.poll(() => page.locator('.cm-content').innerText()).toContain('\\section{Third page}\n\\newpage')
  await page.keyboard.press(`${mod}+z`)
  await expect(page.getByTestId('page-count')).toHaveText('/ 3')
})

test('automatic compilation produces an actual three-page PDF', async () => {
  await page.getByRole('tab', { name: /^PDF/ }).click()
  await compiled()
  await expect(page.getByTestId('editor-status')).toContainText('Page breaks from the compiled PDF')
  await page.screenshot({ path: 'test-results/screens/27-three-page-pdf.png' })
})

test('editing marks the PDF as stale and stops using outdated source locations', async () => {
  await toggleAutoCompile()
  await replaceSource(source.replace('The opening', 'The revised opening'))
  await expect(page.getByRole('status')).toContainText('Showing the previous PDF')
  await expect(page.getByTestId('editor-status')).toContainText('Estimated page breaks')
  await expect(page.getByText(/Compiled in/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Show cursor position in PDF', exact: true }).click()
  await expect(page.getByText('The PDF is from an earlier version. Compile to update its page locations.')).toBeVisible()
  await toggleAutoCompile()
  await compiled()
  await expect(page.getByRole('status', { name: '' }).filter({ hasText: 'Showing the previous PDF' })).toHaveCount(0)
})

test('removing an unused image recompiles without needing a source edit', async () => {
  if (app === undefined) throw new Error('application did not launch')
  const imagePath = join(dataDir, 'unused.png')
  await writeFile(imagePath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'))
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, imagePath)
  await page.getByRole('button', { name: 'Image', exact: true }).click()
  await expect(page.getByTestId('draft-images')).toContainText('unused.png')
  await replaceSource(source)
  await compiled()
  const library = JSON.parse(await readFile(join(dataDir, 'library.json'), 'utf8'))
  const pdfPath = join(dataDir, 'builds', library.drafts[0].id, 'out', 'main.pdf')
  const before = (await stat(pdfPath)).mtimeMs
  await page.getByRole('button', { name: 'Delete figures/unused.png', exact: true }).click({ force: true })
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByTestId('draft-images')).toHaveCount(0)
  await expect.poll(async () => (await stat(pdfPath).catch(() => ({ mtimeMs: 0 }))).mtimeMs, { timeout: 30_000 }).toBeGreaterThan(before)
  await compiled()
})

test('text flows onto new pages automatically and shrinking the paper resets navigation', async () => {
  const paragraphs = Array.from({ length: 70 }, (_, i) => `Paragraph ${i + 1}. A research paper needs readable paragraphs, clear reasoning, and enough space for the evidence. These sentences exercise automatic pagination while writing.`).join('\n\n')
  await replaceSource(source.replace(/\\section\{First page\}[\s\S]*\\end\{document\}/, `\\section{Long paper}\n${paragraphs}\n\\end{document}`))
  await page.getByRole('tab', { name: /Live preview/ }).click()
  await expect.poll(() => page.getByTestId('preview-page').count()).toBeGreaterThan(2)
  const sheets = page.getByTestId('paged-preview').locator('.paper-sheet-frame')
  await sheets.last().scrollIntoViewIfNeeded()
  await expect.poll(async () => Number(await page.getByLabel('Current page').inputValue())).toBeGreaterThan(1)
  await replaceSource(String.raw`\documentclass{article}
\begin{document}
\section{Short paper}
Only one page remains.
\end{document}`)
  await expect(page.getByTestId('page-count')).toHaveText('/ 1')
  await expect(page.getByLabel('Current page')).toHaveValue('1')
  await expect(page.locator('.cm-page-break')).toHaveText(['Page 1'])
})

test('page dividers follow included files that start later in the paper', async () => {
  await replaceSource(String.raw`\documentclass{article}
\begin{document}
\section{Main file}
The first page.
\newpage
\input{sections/details}
\end{document}`)
  await page.getByRole('button', { name: 'New file', exact: true }).click()
  await page.getByLabel('New file name').fill('sections/details.tex')
  await page.getByLabel('New file name').press('Enter')
  await replaceSource(String.raw`\section{Included method}
This file starts on page two.
\newpage
\section{Included results}
This section starts on page three.`)
  await expect(page.getByTestId('page-count')).toHaveText('/ 3')
  await expect(page.locator('.cm-page-break')).toHaveText(['Page 2', 'Page 3'])
  await expect(page.getByTestId('cursor-page')).toHaveText('Page 3 of 3')
  await page.getByRole('button', { name: /^main.tex$/ }).click()
  await expect(page.locator('.cm-page-break')).toHaveText(['Page 1', 'Page 2'])
  await page.screenshot({ path: 'test-results/screens/28-included-pages.png' })
})

test('toolbar inserts the packages needed to compile tables and links in a minimal article', async () => {
  await replaceSource(String.raw`\documentclass{article}
\begin{document}
\section{Starter}
Some text.
\end{document}`)
  await page.getByRole('button', { name: /Starter/ }).click()
  await page.keyboard.press('End')
  await page.getByRole('button', { name: 'Link', exact: true }).click()
  await expect.poll(() => page.locator('.cm-content').innerText()).toContain('\\usepackage{hyperref}')
  await page.keyboard.press('End')
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.getByRole('button', { name: '4 by 2', exact: true }).click()
  await page.getByLabel('Caption').fill('A table that compiles')
  await page.getByTestId('table-insert').click()
  await expect.poll(() => page.locator('.cm-content').innerText()).toContain('\\usepackage{booktabs}')
  await page.getByTestId('compile-button').click()
  await expect(page.getByText(/Compiled in/)).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('compiled-pdf').locator('canvas')).toHaveCount(1)
  await expect(page.getByTestId('editor-status')).toContainText('Page breaks from the compiled PDF')
})
