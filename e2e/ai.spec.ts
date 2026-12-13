import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

/** A stand-in for an OpenAI-compatible server, so the test runs offline with no real key. */
type Sent = { model: string; messages: Array<{ role: string; content: string }>; auth?: string }
const FAKE_KEY = 'sk-fake-e2e-key-4321'
let server: Server
let baseUrl: string
const requests: Sent[] = []

let app: ElectronApplication
let page: Page
let dataDir: string

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ data: [{ id: 'paper-model' }, { id: 'text-embedding-small' }] }))
      return
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      let body = ''
      req.on('data', (c: Buffer) => (body += c.toString()))
      req.on('end', () => {
        requests.push({ ...(JSON.parse(body) as Sent), auth: req.headers.authorization })
        res.writeHead(200, { 'Content-Type': 'text/event-stream' })
        const pieces = [
          'The Transformer uses **self-attention** ',
          'instead of recurrence [p. 1].',
          '\n\n- It trains faster [p. 1]',
          '\n\n| Model | BLEU |\n|---|---:|\n| Transformer | 28.4 |',
          '\n\nCost was $5 and $10. Attention is \\[ \\mathrm{softmax}',
          '\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V \\]'
        ]
        pieces.forEach((p, i) => setTimeout(() => res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`), 40 * i))
        setTimeout(() => res.end('data: [DONE]\n\n'), 40 * pieces.length + 20)
      })
      return
    }
    res.writeHead(404).end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`

  dataDir = await mkdtemp(join(tmpdir(), 'abstract-ai-e2e-'))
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

test('without a model set up, the assistant points to settings', async () => {
  await page.getByRole('button', { name: /Attention Is All You Need/ }).first().click()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+j' : 'Control+j')
  const chat = page.getByTestId('chat-panel')
  await expect(chat).toContainText('Add your Anthropic API key')
  await expect(chat.getByLabel('Ask about this paper')).toBeDisabled()
  await chat.getByRole('button', { name: 'Set up AI assistant' }).click()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toContainText('AI assistant')
})

test('connects to an OpenAI-compatible server and lists only chat models', async () => {
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByRole('radio', { name: /Other/ }).click()
  await dialog.getByLabel('Server address').fill(baseUrl)
  await dialog.getByLabel('Server address').press('Enter')
  await expect(dialog).toContainText('Connected · 1 model available')
  await dialog.getByLabel('Model').click()
  await dialog.getByRole('option', { name: 'paper-model' }).click()
  await expect(dialog.getByLabel('Model')).toHaveValue('paper-model')

  // A key is optional for "Other". Once saved, only its last four characters are ever shown.
  await dialog.getByLabel('Other API key').fill(FAKE_KEY)
  await dialog.getByRole('button', { name: 'Save key' }).click()
  await expect(dialog).toContainText('Key saved')
  await expect(dialog).toContainText('••••••••4321')
  await expect(dialog.getByText(FAKE_KEY)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0)
})

test('asks about the paper and links the cited page', async () => {
  const chat = page.getByTestId('chat-panel')
  await expect(page.getByTestId('chat-context')).toContainText('Whole paper')
  await chat.getByLabel('Ask about this paper').fill('Why no recurrence?')
  await chat.getByLabel('Ask about this paper').press('Enter')
  const answer = chat.getByTestId('chat-answer')
  await expect(answer).toContainText('instead of recurrence')
  await expect(answer.locator('strong')).toHaveText('self-attention')
  await expect(answer.getByTestId('page-cite')).toHaveCount(2)
  await expect(answer.locator('table th')).toHaveText(['Model', 'BLEU'])
  await expect(answer.locator('table td').last()).toHaveText('28.4')
  await expect(answer.locator('.katex-display')).toHaveCount(1)
  await expect(answer.locator('.katex-error')).toHaveCount(0)
  await expect(answer).toContainText('Cost was $5 and $10.')

  const sent = requests.at(-1)
  expect(sent?.model).toBe('paper-model')
  expect(sent?.messages[0]?.role).toBe('system')
  expect(sent?.messages[0]?.content).toContain('<page number="1">')
  expect(sent?.messages.at(-1)).toEqual({ role: 'user', content: 'Why no recurrence?' })
  expect(sent?.auth).toBe(`Bearer ${FAKE_KEY}`)

  await answer.getByRole('button', { name: 'Add to reading notes' }).click()
  await expect(page.getByRole('status')).toContainText('Added to reading notes')
})

test('Ask AI on a selection quotes the passage with the question', async () => {
  const span = page.locator('[data-page="1"] .textLayer span', { hasText: 'Transformer' }).first()
  const box = await span.boundingBox()
  if (box === null) throw new Error('expected a line to select on page 1')
  await page.mouse.move(box.x + 1, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 5 })
  await page.mouse.up()
  await page.getByTestId('ask-selection').click()
  const chat = page.getByTestId('chat-panel')
  await expect(chat.getByTestId('chat-quote')).toContainText('Transformer')
  await expect(chat.getByLabel('Ask about this paper')).toBeFocused()
  await page.keyboard.type('What does this mean?')
  await page.keyboard.press('Enter')
  await expect(chat.getByTestId('chat-answer')).toHaveCount(2)
  const last = requests.at(-1)?.messages.at(-1)?.content ?? ''
  expect(last).toMatch(/^> .*Transformer[\s\S]*\(from page 1\)\n\nWhat does this mean\?$/)
  // Earlier turns are sent too, so follow-up questions have context.
  expect(requests.at(-1)?.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user'])
})

test('the API key never reaches the library, so backups and sync cannot carry it', async () => {
  await page.waitForTimeout(1500) // let the debounced library save land
  expect(await readFile(join(dataDir, 'library.json'), 'utf8')).not.toContain(FAKE_KEY)
  expect(await readFile(join(dataDir, 'library.json'), 'utf8')).toContain('paper-model')
  const files = await readdir(dataDir)
  expect(files).toContain('.ai-keys.json')
  // Encrypted with the system keychain where there is one.
  const stored = await readFile(join(dataDir, '.ai-keys.json'), 'utf8')
  if ((JSON.parse(stored) as { keys: { custom?: { encrypted: boolean } } }).keys.custom?.encrypted === true) expect(stored).not.toContain(FAKE_KEY)
})
