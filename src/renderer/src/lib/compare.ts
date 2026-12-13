import { CONTEXT_SIZES, type ContextSize } from '@shared/ai'
import type { CompareCell, CompareColumn, Paper } from '@shared/schema'
import { paperBlock, tidyLines, type PaperText } from './paperChat'

/** Ready-made columns. The prompt says what to pull out; the name is the header. */
export const PRESET_COLUMNS: ReadonlyArray<Omit<CompareColumn, 'id'>> = [
  { name: 'Question', prompt: 'The research question or problem the paper addresses.' },
  { name: 'Method', prompt: 'The main method or approach, in a short phrase.' },
  { name: 'Data', prompt: 'The datasets or data sources used, with their size if given.' },
  { name: 'Main result', prompt: 'The headline result, with the metric and the number.' },
  { name: 'Limitations', prompt: 'Limitations or weaknesses the authors state.' },
  { name: 'Code', prompt: 'Whether code or data is released, with the link if given.' }
]

/** The columns filled when a table is first set up. */
export const STARTER_COLUMNS = ['Method', 'Data', 'Main result', 'Limitations']

export const NOT_REPORTED = 'Not reported'

/**
 * One request per paper: the paper in the system text (the same paper block the chat uses), and the
 * columns in the question. The model answers with one JSON object, keyed c1, c2… in column order.
 */
export function extractionRequest(paper: Pick<Paper, 'title' | 'authors' | 'year' | 'venue' | 'abstract'>, text: PaperText | null, columns: readonly CompareColumn[], size: ContextSize): { system: string; question: string } {
  const block = paperBlock(paper, text ?? { pages: [] }, CONTEXT_SIZES[size])
  const system = tidyLines([
    'You extract facts from one research paper to fill a row of a comparison table. Use only the paper below.',
    block.truncated ? `Only pages 1 to ${block.pagesIncluded} of ${block.pagesTotal} are included.` : '',
    text === null || block.chars === 0 ? 'The paper’s full text is not available; use its details and abstract.' : '',
    '',
    block.text
  ])
  const keys = columns.map((_, i) => `c${i + 1}`)
  const question = tidyLines([
    'Fill one row of the comparison table for this paper.',
    '',
    'Columns:',
    ...columns.map((c, i) => `${keys[i]}. ${c.name}: ${c.prompt.trim() === '' ? c.name : c.prompt.trim()}`),
    '',
    'Reply with only a JSON object and nothing else, like:',
    `{${keys.map((k) => `"${k}": {"answer": "…", "pages": [3]}`).join(', ')}}`,
    '',
    'Rules:',
    '- Each answer is at most 25 words of plain text: no Markdown, no citations.',
    '- Give numbers with their unit or metric.',
    '- "pages" lists the page numbers the answer comes from, or [] if none.',
    `- If the paper does not say, answer "${NOT_REPORTED}" with pages [].`
  ])
  return { system, question }
}

/** The first JSON object in a reply, ignoring code fences and any words around it. */
function jsonObject(reply: string): unknown {
  const text = reply.replace(/```(?:json)?/gi, '')
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

const plain = (s: string): string =>
  s
    .replace(/\*\*|__|`/g, '')
    .replace(/\[(?:pp?\.\s*)?[\d,\s–-]+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400)

/**
 * Reads the model's reply into cells. Tolerates a fenced block, prose around the JSON, an answer given as a
 * bare string, and page numbers as strings; keeps only pages that exist. A column left out reads as not reported.
 */
export function parseExtraction(reply: string, columns: readonly CompareColumn[], pageCount: number, model: string, at: number): Record<string, CompareCell> {
  const data = jsonObject(reply)
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('The model did not reply with a table row. Try again, or pick another model.')
  const row = data as Record<string, unknown>
  const cells: Record<string, CompareCell> = {}
  columns.forEach((column, i) => {
    const value = row[`c${i + 1}`] ?? row[column.name]
    let answer = ''
    let pages: unknown = []
    if (typeof value === 'string') answer = value
    else if (value !== null && typeof value === 'object') {
      const v = value as Record<string, unknown>
      answer = typeof v.answer === 'string' ? v.answer : typeof v.text === 'string' ? v.text : ''
      pages = v.pages ?? v.page ?? []
    }
    const list = (Array.isArray(pages) ? pages : [pages]).map(Number).filter((p) => Number.isInteger(p) && p >= 1 && (pageCount <= 0 || p <= pageCount))
    const text = plain(answer)
    cells[column.id] = { text: text === '' ? NOT_REPORTED : text, pages: [...new Set(list)].slice(0, 5), edited: false, model, at }
  })
  return cells
}

/** Rate limits pass with time; the request is worth sending again after a wait. */
export function isRateLimit(message: string): boolean {
  return /rate.?limit|too many requests|try again in|\b429\b|quota exceeded|overloaded/i.test(message)
}

/** A request too big for the model, which only a smaller context size fixes. */
export function isTooLarge(message: string): boolean {
  return /too large|context length|maximum context|context window|tokens per minute|reduce the length|prompt is too long/i.test(message)
}

export type TableRow = { label: string; title: string; citeKey: string; cells: Array<CompareCell | undefined> }

const cellText = (cell: CompareCell | undefined): string => cell?.text ?? ''

/** CSV for a spreadsheet. Values that a spreadsheet would run as a formula are prefixed so they stay text. */
export function toCsv(columns: readonly CompareColumn[], rows: readonly TableRow[]): string {
  const quote = (value: string): string => {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
    return /[",\n\r]/.test(safe) || safe !== value ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  const lines = [['Paper', 'Title', ...columns.map((c) => c.name)], ...rows.map((r) => [r.label, r.title, ...r.cells.map(cellText)])]
  return `${lines.map((line) => line.map(quote).join(',')).join('\r\n')}\r\n`
}

/** A Markdown table, for notes and chat. */
export function toMarkdown(columns: readonly CompareColumn[], rows: readonly TableRow[]): string {
  const esc = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')
  return [`| Paper | ${columns.map((c) => esc(c.name)).join(' | ')} |`, `|${' --- |'.repeat(columns.length + 1)}`, ...rows.map((r) => `| ${esc(r.label)} | ${r.cells.map((c) => esc(cellText(c))).join(' | ')} |`)].join('\n')
}

/** Escapes text for LaTeX. */
export function latexEscape(s: string): string {
  return s.replace(/[\\{}$&#%_^~]/g, (ch) => ({ '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', $: '\\$', '&': '\\&', '#': '\\#', '%': '\\%', _: '\\_', '^': '\\^{}', '~': '\\~{}' })[ch] ?? ch)
}

/** A LaTeX table that cites each paper by its cite key, ready to paste into a draft. */
export function toLatex(columns: readonly CompareColumn[], rows: readonly TableRow[]): string {
  const width = Math.max(2, Math.floor(13 / Math.max(1, columns.length)))
  return [
    `\\begin{tabular}{p{2.6cm}${columns.map(() => `p{${width}cm}`).join('')}}`,
    '\\hline',
    `Paper & ${columns.map((c) => `\\textbf{${latexEscape(c.name)}}`).join(' & ')} \\\\`,
    '\\hline',
    ...rows.map((r) => `${latexEscape(r.label)}~\\cite{${r.citeKey.replace(/[^\w:.-]/g, '')}} & ${r.cells.map((c) => latexEscape(cellText(c))).join(' & ')} \\\\`),
    '\\hline',
    '\\end{tabular}'
  ].join('\n')
}
