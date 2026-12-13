import { describe, expect, it } from 'vitest'
import type { CompareColumn } from '@shared/schema'
import { extractionRequest, isRateLimit, isTooLarge, latexEscape, parseExtraction, toCsv, toLatex, toMarkdown, type TableRow } from './compare'

const columns: CompareColumn[] = [
  { id: 'm', name: 'Method', prompt: 'The main method.' },
  { id: 'r', name: 'Main result', prompt: 'The headline result.' }
]
const paper = { title: 'Attention', authors: ['Vaswani'], year: 2017, venue: 'NeurIPS', abstract: 'We propose the Transformer.' }

describe('extraction request', () => {
  it('sends the paper as system text and the columns as numbered keys', () => {
    const { system, question } = extractionRequest(paper, { pages: ['Self-attention only.', 'BLEU 28.4.'] }, columns, 'standard')
    expect(system).toContain('<page number="2">\nBLEU 28.4.\n</page>')
    expect(question).toContain('c1. Method: The main method.')
    expect(question).toContain('c2. Main result: The headline result.')
    expect(question).toContain('{"c1": {"answer": "…", "pages": [3]}, "c2"')
  })

  it('says when only the details are available', () => {
    expect(extractionRequest(paper, null, columns, 'short').system).toContain('full text is not available')
  })
})

describe('reading the reply', () => {
  it('reads a fenced JSON reply with prose around it', () => {
    const reply = 'Here you go:\n```json\n{"c1": {"answer": "**Self-attention** [p. 2]", "pages": [2, "3", 99]}, "c2": {"answer": "BLEU 28.4", "pages": [3]}}\n```'
    expect(parseExtraction(reply, columns, 10, 'gpt', 5)).toEqual({
      m: { text: 'Self-attention', pages: [2, 3], edited: false, model: 'gpt', at: 5 },
      r: { text: 'BLEU 28.4', pages: [3], edited: false, model: 'gpt', at: 5 }
    })
  })

  it('accepts bare strings and fills a missing column as not reported', () => {
    expect(parseExtraction('{"c1": "Convolutions"}', columns, 4, 'm', 1)).toEqual({
      m: { text: 'Convolutions', pages: [], edited: false, model: 'm', at: 1 },
      r: { text: 'Not reported', pages: [], edited: false, model: 'm', at: 1 }
    })
  })

  it('fails clearly when there is no JSON', () => {
    expect(() => parseExtraction('Sorry, I cannot.', columns, 4, 'm', 1)).toThrow(/did not reply with a table row/)
  })

  it('knows a rate limit from a request that is too large', () => {
    expect(isRateLimit('Rate limit reached for model. Please try again in 7.5s.')).toBe(true)
    expect(isTooLarge('Request too large for model: tokens per minute (TPM): Limit 12000')).toBe(true)
    expect(isRateLimit('Groq rejected the API key.')).toBe(false)
  })
})

describe('exports', () => {
  const cell = (text: string) => ({ text, pages: [], edited: false, model: '', at: 0 })
  const rows: TableRow[] = [
    { label: 'Vaswani 2017', title: 'Attention, "all" you need', citeKey: 'vaswani2017', cells: [cell('=SUM(A1)'), cell('28.4 | BLEU\nEN-DE')] },
    { label: 'Beltagy 2020', title: 'Longformer', citeKey: 'beltagy2020', cells: [cell('50% sparse & fast_ok'), undefined] }
  ]

  it('writes CSV that a spreadsheet will not run as a formula', () => {
    expect(toCsv(columns, rows)).toBe('Paper,Title,Method,Main result\r\nVaswani 2017,"Attention, ""all"" you need","\'=SUM(A1)","28.4 | BLEU\nEN-DE"\r\nBeltagy 2020,Longformer,50% sparse & fast_ok,\r\n')
  })

  it('writes Markdown with pipes and line breaks escaped', () => {
    expect(toMarkdown(columns, rows).split('\n')[2]).toBe('| Vaswani 2017 | =SUM(A1) | 28.4 \\| BLEU EN-DE |')
  })

  it('writes LaTeX with special characters escaped and each paper cited', () => {
    expect(latexEscape('50% & $x_1$ #2 ~ ^ {a} \\')).toBe('50\\% \\& \\$x\\_1\\$ \\#2 \\~{} \\^{} \\{a\\} \\textbackslash{}')
    const tex = toLatex(columns, rows)
    expect(tex).toContain('Beltagy 2020~\\cite{beltagy2020} & 50\\% sparse \\& fast\\_ok &  \\\\')
    expect(tex.startsWith('\\begin{tabular}{p{2.6cm}p{6cm}p{6cm}}')).toBe(true)
  })
})
