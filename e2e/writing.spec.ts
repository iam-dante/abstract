import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

let app: ElectronApplication
let page: Page
let dataDir: string
let imagePath: string
const shots = join('test-results', 'screens')
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

function crc32(buf: Buffer): number {
  let c = ~0
  for (const byte of buf) {
    c ^= byte
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return ~c >>> 0
}

function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  const rows = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = y * (width * 3 + 1) + 1 + x * 3
      rows[o] = 40 + Math.round((x / width) * 200)
      rows[o + 1] = 90
      rows[o + 2] = 200 - Math.round((y / height) * 150)
    }
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))])
}

const preview = (): ReturnType<Page['getByTestId']> => page.getByTestId('latex-preview')
const editorText = (): Promise<string> => page.locator('.cm-content').innerText()

test.beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'abstract-write-'))
  imagePath = join(dataDir, 'Loss Curve.png')
  await writeFile(imagePath, png(320, 180))
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...process.env, ABSTRACT_DATA_DIR: dataDir, ABSTRACT_SEED: 'demo' } })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
  }, imagePath)
})

test.afterAll(async () => {
  await app.close()
  await rm(dataDir, { recursive: true, force: true })
})

test('first-time users start from the Getting started tutorial', async () => {
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await expect(page.getByRole('button', { name: /Getting started/ })).toContainText('Start here')
  await page.getByRole('button', { name: /Getting started/ }).click()
  await page.getByLabel('Draft title').fill('Sparse attention notes')
  await page.getByRole('button', { name: 'Create draft' }).click()
  await expect(preview()).toContainText('Sparse attention notes')
  await expect(preview()).toContainText('1 Writing text')
  await expect(preview().locator('.tex-table td', { hasText: '84.9' }).first()).toBeVisible()
  await expect(preview()).toContainText('Table 1: A small table made with booktabs.')
  await expect(preview()).toContainText('Equation (1)')
  await expect(preview().locator('.tex-abstract').first()).toBeVisible()
  await expect(preview().locator('.tex-fn').first()).toHaveText('1')
})

test('the live preview is laid out on pages, and the editor shows where each page starts', async () => {
  await expect(page.getByTestId('page-count')).toHaveText('/ 2')
  await expect(page.getByTestId('preview-page')).toHaveCount(2)
  await expect(page.locator('.paper-folio').nth(1)).toHaveText('2')
  await page.locator('.cm-content').click()
  await page.keyboard.press(`${mod}+End`)
  await expect(page.locator('.cm-page-break[data-page="2"]')).toHaveText('Page 2')
  await expect(page.locator('.cm-page-break[data-page="2"] + .cm-line')).toHaveText('\\section{Figures and tables}')
  await expect(page.getByTestId('cursor-page')).toHaveText('Page 2 of 2')

  // Double-click in the preview jumps to that line in the editor.
  await preview().locator('[data-page="1"] .tex-paper p', { hasText: 'Type @ followed' }).first().dblclick({ position: { x: 60, y: 4 } })
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? '')).toContain('Type @ followed by an author')
  await expect(page.getByTestId('cursor-page')).toHaveText('Page 1 of 2')

  // Typing \begin{name} and Enter adds the matching \end.
  await page.keyboard.press('End')
  await page.keyboard.press('Escape')
  await page.keyboard.type('\n\\begin{quote')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Enter')
  await page.keyboard.type('A quoted line.')
  await expect.poll(editorText).toContain('\\begin{quote}\n  A quoted line.\n\\end{quote}')
  await expect(preview().locator('blockquote').first()).toContainText('A quoted line.')
  for (let i = 0; i < 10 && (await editorText()).includes('quote'); i++) await page.keyboard.press(`${mod}+z`)
  await expect.poll(editorText).not.toContain('\\begin{quote}')
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(shots, '25-pages.png') })
})

test('adding an image writes a figure and shows it in the live preview', async () => {
  await page.locator('.cm-content').click()
  await page.keyboard.press(`${mod}+End`)
  await page.getByRole('button', { name: 'Image', exact: true }).click()
  await expect(page.getByTestId('draft-images')).toContainText('loss-curve.png')
  await expect.poll(editorText).toContain('\\includegraphics[width=0.8\\linewidth]{figures/loss-curve.png}')
  const img = preview().locator('img.tex-img').first()
  await expect(img).toBeVisible()
  await expect.poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(320)
  await expect(preview()).toContainText('Figure 1: Describe the figure.')
})

test('autocomplete suggests labels and the problems tab catches mistakes', async () => {
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type('\nSee \\ref{')
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('tab:example')
  await expect(page.locator('.cm-tooltip-autocomplete')).toContainText('fig:loss-curve')
  await page.keyboard.press('Escape')
  await page.keyboard.type('fig:missing} and a stray brace')
  await page.keyboard.press('End')
  await page.keyboard.type(' }')
  await page.getByRole('tab', { name: /Problems/ }).click()
  const problems = page.getByTestId('problems')
  await expect(problems).toContainText('No \\label{fig:missing} exists yet.')
  await expect(problems).toContainText('This } has no matching {.')
  await page.locator('.cm-content').click()
  await page.keyboard.press(`${mod}+End`)
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '21-problems.png') })
})

test('compiling builds the real PDF with the installed engine', async () => {
  test.setTimeout(240_000)
  await page.getByRole('tab', { name: /^PDF/ }).click()
  await page.getByTestId('compile-button').click()
  const pdf = page.getByTestId('compiled-pdf').locator('canvas').first()
  await expect(pdf).toBeVisible({ timeout: 200_000 })
  await expect(page.getByText(/Compiled in/)).toBeVisible()
  await expect.poll(() => pdf.evaluate((c) => (c as HTMLCanvasElement).width), { timeout: 20_000 }).toBeGreaterThan(400)
  await page.waitForTimeout(800)
  await page.screenshot({ path: join(shots, '22-compiled-pdf.png') })

  // SyncTeX: double-click in the PDF jumps to the source line, and the cursor's page is read from the PDF.
  const first = page.getByTestId('compiled-pdf').locator('[data-page="1"]')
  const box = await first.boundingBox()
  await first.dblclick({ position: { x: (box?.width ?? 0) * 0.3, y: (box?.height ?? 0) * 0.44 } })
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? '')).toMatch(/\\section\{Writing text\}|Paragraphs are separated/)
  await expect(page.getByTestId('editor-status')).toContainText('Page breaks from the compiled PDF')
  await expect(page.getByTestId('cursor-page')).toHaveText(/Page 1 of \d/)
})

test('a TeX error becomes a plain-English problem that jumps to the line', async () => {
  test.setTimeout(240_000)
  await page.getByRole('button', { name: /Writing text/ }).click()
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? '')).toContain('\\section{Writing text}')
  await page.keyboard.press('End')
  await page.keyboard.type('\n\\definitelynotacommand')
  await page.getByTestId('compile-button').click()
  const problems = page.getByTestId('problems')
  await expect(problems).toContainText('Undefined control sequence', { timeout: 200_000 })
  await expect(problems).toContainText('Abstract does not know this command')
  await problems.getByRole('button', { name: /Undefined control sequence/ }).click()
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString() ?? '')).toContain('\\definitelynotacommand')
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '23-tex-error.png') })
})

test('the table builder inserts a booktabs table', async () => {
  await page.keyboard.press(`${mod}+End`)
  await page.getByRole('button', { name: 'Table', exact: true }).click()
  await page.getByRole('button', { name: '4 by 2' }).click()
  await page.getByLabel('Caption').fill('Results on the long-document benchmark')
  await page.getByTestId('table-insert').click()
  await page.getByRole('tab', { name: /Live preview/ }).click()
  await expect(preview()).toContainText('Table 2: Results on the long-document benchmark')
  await expect(preview().locator('.tex-table').nth(1).locator('tr')).toHaveCount(4)
  const saved = JSON.parse(await readFile(join(dataDir, 'library.json'), 'utf8')) as { drafts: Array<{ title: string; assets: Array<{ path: string }> }> }
  expect(saved.drafts.find((d) => d.title === 'Sparse attention notes')?.assets.map((a) => a.path)).toEqual(['figures/loss-curve.png'])
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(shots, '24-writing.png') })
})
