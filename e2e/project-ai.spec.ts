import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/** A stand-in for an OpenAI-compatible server: answers project questions, and table rows as JSON. */
type Sent = { messages: Array<{ role: string; content: string }> }
let server: Server
let baseUrl: string
const requests: Sent[] = []

let app: ElectronApplication
let page: Page
let dataDir: string

test.describe.configure({ mode: 'serial' })

const sse = (pieces: string[]): string => `${pieces.map((p) => `data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`).join('')}data: [DONE]\n\n`

function reply(sent: Sent): string[] {
  const system = sent.messages[0]?.content ?? ''
  const question = sent.messages.at(-1)?.content ?? ''
  if (question.startsWith('Fill one row')) {
    const keys = [...question.matchAll(/^(c\d+)\. /gm)].map((m) => m[1] as string)
    const row = Object.fromEntries(keys.map((k, i) => [k, i === 3 ? { answer: 'Not reported', pages: [] } : { answer: `Answer ${k}`, pages: [i === 0 ? 2 : 1] }]))
    return ['Here is the row:\n```json\n', JSON.stringify(row), '\n```']
  }
  // Cite the source that holds the Transformer paper, wherever it falls in the project order.
  const source = system.split('<source id="').find((chunk) => chunk.includes('Attention Is All You Need'))
  const id = source?.slice(0, source.indexOf('"')) ?? 'S1'
  return ['The Transformer drops recurrence ', `[${id}, p. 2].`, ' Other papers make attention sparse.']
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'paper-model' }] }))
      return
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      let body = ''
      req.on('data', (c: Buffer) => (body += c.toString()))
      req.on('end', () => {
        const sent = JSON.parse(body) as Sent
        requests.push(sent)
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        setTimeout(() => res.end(sse(reply(sent))), 60)
      })
      return
    }
    res.writeHead(404).end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`

  dataDir = await mkdtemp(join(tmpdir(), 'abstract-project-ai-e2e-'))
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...process.env, ABSTRACT_DATA_DIR: dataDir, ABSTRACT_SEED: 'demo' } })
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('main').getByLabel('Project name')).toHaveValue('Sparse Attention Thesis')
})

test.afterAll(async () => {
  await app.close()
  await rm(dataDir, { recursive: true, force: true })
  await new Promise((resolve) => server.close(resolve))
})

test('the project page has Papers, Ask AI and Compare tabs', async () => {
  const tabs = page.getByRole('tablist', { name: 'Project views' })
  await expect(tabs.getByRole('tab')).toHaveText(['Papers', 'Ask AI', 'Compare'])
  await expect(tabs.getByRole('tab', { name: 'Papers' })).toHaveAttribute('aria-selected', 'true')

  await tabs.getByRole('tab', { name: 'Ask AI' }).click()
  const chat = page.getByTestId('chat-panel')
  await expect(chat).toContainText('Ask across this project')
  await chat.getByRole('button', { name: 'Set up AI assistant' }).click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByRole('radio', { name: /Other/ }).click()
  await dialog.getByLabel('Server address').fill(baseUrl)
  await dialog.getByLabel('Server address').press('Enter')
  await expect(dialog).toContainText('Connected · 1 model available')
  await dialog.getByLabel('Model').click()
  await dialog.getByRole('option', { name: 'paper-model' }).click()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('asks across the project and opens the cited paper at its page', async () => {
  const chat = page.getByTestId('chat-panel')
  await expect(page.getByTestId('chat-context')).toContainText(/\d+ papers · everything/)
  await chat.getByLabel('Ask about this project').fill('How do these papers handle long inputs?')
  await chat.getByLabel('Ask about this project').press('Enter')
  const answer = chat.getByTestId('chat-answer')
  await expect(answer).toContainText('Other papers make attention sparse.')
  const chip = answer.getByTestId('source-cite')
  await expect(chip).toHaveText(/^Vaswani 2017 · p.\u20092$/)

  const system = requests.at(-1)?.messages[0]?.content ?? ''
  expect(system).toContain('<project name="Sparse Attention Thesis">')
  expect(system).toContain('<page number="1">')
  expect(system.match(/<source id="S\d+"/g)?.length ?? 0).toBeGreaterThan(1)

  await chip.click()
  await expect(page.getByTestId('notes-panel')).toContainText('Attention Is All You Need')
  // The reader lands on the cited page, not the first one.
  await expect(page.getByText('2 / 2', { exact: true })).toBeVisible()
})

test('coming back keeps the conversation and the tab', async () => {
  await page.getByRole('button', { name: /^Sparse Attention Thesis/ }).first().click()
  await expect(page.getByRole('tab', { name: 'Ask AI' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByTestId('chat-answer')).toContainText('Other papers make attention sparse.')
})

test('fills a comparison table and saves it with the library', async () => {
  await page.getByRole('tab', { name: 'Compare' }).click()
  const empty = page.getByTestId('compare-empty')
  await expect(empty).toContainText('Compare papers side by side')
  await expect(empty.getByRole('button', { name: 'Method' })).toHaveAttribute('aria-pressed', 'true')
  await empty.getByRole('button', { name: 'Create table' }).click()

  const table = page.getByTestId('compare')
  await expect(table.locator('thead th .compare-th-name')).toHaveText(['Paper', 'Method', 'Data', 'Main result', 'Limitations'])
  const fill = table.getByRole('button', { name: /^Fill \d+ papers$/ })
  const papers = Number((await fill.innerText()).match(/\d+/)?.[0])
  expect(papers).toBeGreaterThan(1)
  await expect(table.getByTestId('compare-row')).toHaveCount(papers)
  await fill.click()

  await expect(table.getByTestId('compare-cell')).toHaveCount(papers * 4, { timeout: 20_000 })
  await expect(table.getByTestId('compare-progress')).toHaveCount(0)
  await expect(table.getByTestId('compare-cell').first()).toContainText('Answer c1')
  await expect(table.getByTestId('compare-cell').filter({ hasText: 'Not reported' })).toHaveCount(papers)
  // One request per paper, each with the paper alone and the four columns.
  const rows = requests.filter((r) => r.messages.at(-1)?.content.startsWith('Fill one row'))
  expect(rows).toHaveLength(papers)
  expect(rows[0]?.messages.at(-1)?.content).toContain('c4. Limitations:')

  // A cell can be corrected by hand.
  await table.getByTestId('compare-cell').first().dblclick()
  await table.getByLabel('Edit cell').fill('Self-attention only')
  await table.getByLabel('Edit cell').press('Enter')
  await expect(table.getByTestId('compare-cell').first()).toContainText('Self-attention only')
  await expect(table.getByTestId('compare-cell').first()).toContainText('edited')

  // Filling the column again keeps the correction and does not ask for that cell again.
  const before = requests.length
  await table.locator('thead th', { hasText: 'Method' }).hover()
  await table.getByRole('button', { name: 'Method options' }).click()
  await page.getByRole('menuitem', { name: 'Fill column again' }).click()
  await expect.poll(() => requests.length - before).toBe(papers - 1)
  await expect(table.getByTestId('compare-progress')).toHaveCount(0)
  await expect(table.getByTestId('compare-cell').first()).toContainText('Self-attention only')

  await page.waitForTimeout(1500) // let the debounced library save land
  const library = JSON.parse(await readFile(join(dataDir, 'library.json'), 'utf8')) as { comparisons: Array<{ columns: unknown[]; cells: Record<string, unknown> }> }
  expect(library.comparisons).toHaveLength(1)
  expect(library.comparisons[0]?.columns).toHaveLength(4)
  expect(Object.keys(library.comparisons[0]?.cells ?? {})).toHaveLength(papers)
  expect(JSON.stringify(library.comparisons)).toContain('"edited":true')
})

test('exports the table as Markdown', async () => {
  // Catch the copy in the page, so the test never touches the real clipboard.
  await page.evaluate(() => {
    const w = window as unknown as { copied: string }
    navigator.clipboard.writeText = async (text: string) => void (w.copied = text)
  })
  await page.getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem', { name: 'Copy as Markdown' }).click()
  await expect(page.getByRole('status')).toContainText('Copied as Markdown')
  const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied)
  expect(copied.split('\n')[0]).toBe('| Paper | Method | Data | Main result | Limitations |')
  expect(copied).toContain('Self-attention only')
})

test('saves the table as CSV', async () => {
  const file = join(dataDir, 'table.csv')
  await app.evaluate(({ session }, path) => {
    session.defaultSession.once('will-download', (_event, item) => item.setSavePath(path))
  }, file)
  await page.getByRole('button', { name: 'Export' }).click()
  await page.getByRole('menuitem', { name: 'Save as CSV…' }).click()
  await expect.poll(async () => (await stat(file).catch(() => null))?.size ?? 0).toBeGreaterThan(0)
  const csv = await readFile(file, 'utf8')
  expect(csv.split('\r\n')[0]).toBe('Paper,Title,Method,Data,Main result,Limitations')
  expect(csv).toContain('Self-attention only')
})

test('a column can be removed from its header menu', async () => {
  const table = page.getByTestId('compare')
  await table.locator('thead th', { hasText: 'Data' }).hover()
  await table.getByRole('button', { name: 'Data options' }).click()
  await page.getByRole('menuitem', { name: 'Delete column' }).click()
  await expect(table.locator('thead th .compare-th-name')).toHaveText(['Paper', 'Method', 'Main result', 'Limitations'])
  // Every remaining cell is still filled, so there is nothing to fill.
  await expect(table.getByRole('button', { name: /^Fill \d+ papers?$/ })).toHaveCount(0)
})

test('editing a cell floats over the table and moves nothing', async () => {
  const scroll = page.getByTestId('compare-scroll')
  const layout = () =>
    scroll.evaluate((el) => ({
      rows: [...el.querySelectorAll('tbody tr')].map((r) => Math.round(r.getBoundingClientRect().height)),
      page: (el.parentElement?.closest('.overflow-y-auto') as HTMLElement).scrollTop,
      tableY: el.scrollTop
    }))
  const before = await layout()
  // A raw double-click: Playwright's own dblclick() would scroll the cell into view first.
  await scroll.getByTestId('compare-cell').nth(1).dispatchEvent('dblclick')
  const editor = scroll.getByLabel('Edit cell')
  await expect(editor).toBeFocused()
  expect(await editor.evaluate((el) => getComputedStyle(el).position)).toBe('absolute')
  expect(await layout()).toEqual(before)
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
})

test('a page chip in the table opens that paper at that page', async () => {
  const row = page.getByTestId('compare-row').filter({ hasText: 'Attention Is All You Need' })
  await row.getByTitle('Open page 2').first().click()
  await expect(page.getByTestId('notes-panel')).toContainText('Attention Is All You Need')
  await expect(page.getByText('2 / 2', { exact: true })).toBeVisible()
})
