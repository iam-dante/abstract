import type { PDFDocumentProxy } from 'pdfjs-dist'
import { CONTEXT_SIZES, type ContextSize } from '@shared/ai'
import type { Paper } from '@shared/schema'

/** The text of each page, in order. An empty string for a page with no text layer. */
export type PaperText = { pages: string[] }

const extracted = new Map<string, Promise<PaperText>>()

/** The text already read (or being read) for a PDF this session, if any. */
export function cachedPaperText(pdfFile: string): Promise<PaperText> | undefined {
  return extracted.get(pdfFile)
}

/** Reads every page's text once per PDF and keeps it for the rest of the session. */
export function extractPaperText(doc: PDFDocumentProxy, pdfFile: string): Promise<PaperText> {
  let pending = extracted.get(pdfFile)
  if (pending === undefined) {
    pending = (async () => {
      const pages: string[] = []
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n)
        const content = await page.getTextContent()
        let text = ''
        for (const item of content.items) {
          if (!('str' in item)) continue
          text += item.str
          if (item.hasEOL) text += '\n'
          else if (item.str !== '' && !text.endsWith(' ')) text += ' '
        }
        pages.push(tidyPageText(text))
      }
      return { pages }
    })()
    pending.catch(() => extracted.delete(pdfFile))
    extracted.set(pdfFile, pending)
  }
  return pending
}

/** Joins words broken across lines and squeezes runs of spaces and blank lines. */
export function tidyPageText(text: string): string {
  return text
    .replace(/(\w)-\n(\w)/g, '$1$2')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export type PaperContext = { system: string; pagesIncluded: number; pagesTotal: number; chars: number; truncated: boolean; empty: boolean }

type PaperMeta = Pick<Paper, 'title' | 'authors' | 'year' | 'venue' | 'abstract'>

/** A paper's details and as many of its pages as fit in `budget` characters, in page order, as tagged text. */
export function paperBlock(paper: PaperMeta, text: PaperText, budget: number): { text: string; pagesIncluded: number; pagesTotal: number; chars: number; truncated: boolean } {
  const parts: string[] = []
  let used = 0
  let included = 0
  for (const [i, page] of text.pages.entries()) {
    if (page === '') {
      included++
      continue
    }
    const block = `<page number="${i + 1}">\n${page}\n</page>`
    if (used + block.length > budget) {
      // Always send something: the first page is cut rather than dropped.
      if (parts.length === 0) parts.push(`${block.slice(0, budget)}\n</page>`)
      break
    }
    parts.push(block)
    used += block.length
    included++
  }
  const chars = text.pages.reduce((n, p) => n + p.length, 0)
  const lines = [
    '<paper>',
    ...paperDetails(paper),
    '',
    ...parts,
    '</paper>'
  ]
  return { text: tidyLines(lines), pagesIncluded: included, pagesTotal: text.pages.length, chars, truncated: included < text.pages.length }
}

/** Title, authors, venue and abstract, one per line, leaving out what is unknown. */
export function paperDetails(paper: PaperMeta): string[] {
  return [
    `Title: ${paper.title}`,
    paper.authors.length > 0 ? `Authors: ${paper.authors.join(', ')}` : '',
    paper.year !== null || paper.venue !== '' ? `Published: ${[paper.venue, paper.year].filter((v) => v !== '' && v !== null).join(', ')}` : '',
    paper.abstract.trim() !== '' ? `Abstract: ${paper.abstract.trim()}` : ''
  ].filter(Boolean)
}

/** Joins lines, keeping at most one blank line in a row. */
export function tidyLines(lines: string[]): string {
  return lines.filter((line, i, all) => line !== '' || all[i - 1] !== '').join('\n')
}

/** The instructions and paper text sent with every question. Stable per paper, so providers can cache it. */
export function buildPaperContext(paper: PaperMeta, text: PaperText, size: ContextSize): PaperContext {
  const block = paperBlock(paper, text, CONTEXT_SIZES[size])
  const system = tidyLines([
    'You are a research assistant inside Abstract, a PDF reader. The user is reading the paper below and asks you questions about it.',
    '',
    'How to answer:',
    '- Answer from the paper first. After each claim taken from it, cite the page in square brackets, like [p. 4] or [pp. 4-5].',
    '- If the paper does not cover something, say so plainly, then answer from general knowledge and say that part is not from the paper.',
    '- Lead with the answer. Keep it short: a few sentences or a tight list. Use Markdown for lists and **bold**, and $...$ or $$...$$ for math.',
    '- When the user quotes a passage, explain that passage in the context of the whole paper.',
    block.truncated ? `- Only pages 1 to ${block.pagesIncluded} of ${block.pagesTotal} are included below. If a question needs a later page, say so.` : '',
    '',
    block.text
  ])
  return { system, pagesIncluded: block.pagesIncluded, pagesTotal: block.pagesTotal, chars: block.chars, truncated: block.truncated, empty: block.chars === 0 }
}

/** What the user typed, with any passage they asked about quoted above it. */
export function questionWithQuote(question: string, quote: { text: string; page: number } | null): string {
  if (quote === null) return question
  const quoted = quote.text
    .trim()
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n')
  return `${quoted}\n(from page ${quote.page})\n\n${question.trim() === '' ? 'Explain this passage.' : question}`
}

export type Segment =
  | { kind: 'text'; text: string }
  | { kind: 'cite'; label: string; page: number }
  /** A citation of one paper among several, like [S2, p. 4]: `source` is the 2, `page` is null when no page is given. */
  | { kind: 'source'; source: number; label: string; page: number | null }

const PAGE_CITE = String.raw`pp?\.\s*\d+(?:\s*[-–]\s*\d+)?(?:\s*[,;]\s*(?:pp?\.\s*)?\d+(?:\s*[-–]\s*\d+)?)*`
const SOURCE_REF = String.raw`S\d+(?:\s*[,:]?\s*pp?\.\s*\d+(?:\s*[-–]\s*\d+)?)?`
const CITATIONS = new RegExp(String.raw`\[(?:(${PAGE_CITE})|(${SOURCE_REF}(?:\s*[,;]\s*${SOURCE_REF})*))\]`, 'g')

const pageLabel = (numbers: string[]): string => (numbers.length > 1 ? `${numbers[0]}–${numbers[1]}` : (numbers[0] ?? ''))

/**
 * Splits text around citations so they can link to a page: page citations like [p. 4], [pp. 4-5] or [p. 3, p. 7],
 * and source citations from a multi-paper answer like [S2, p. 4], [S2] or [S1, p. 3; S4, p. 7].
 */
export function splitCitations(text: string): Segment[] {
  const out: Segment[] = []
  let last = 0
  for (const match of text.matchAll(CITATIONS)) {
    const index = match.index
    if (index > last) out.push({ kind: 'text', text: text.slice(last, index) })
    if (match[1] !== undefined) {
      for (const ref of match[1].split(/\s*[,;]\s*/)) {
        const numbers = ref.match(/\d+/g) ?? []
        const first = Number(numbers[0])
        if (Number.isFinite(first)) out.push({ kind: 'cite', label: pageLabel(numbers), page: first })
      }
    } else {
      for (const ref of (match[2] ?? '').matchAll(new RegExp(SOURCE_REF, 'g'))) {
        const [source = '', ...pages] = ref[0].match(/\d+/g) ?? []
        out.push({ kind: 'source', source: Number(source), label: pageLabel(pages), page: pages.length > 0 ? Number(pages[0]) : null })
      }
    }
    last = index + match[0].length
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) })
  return out
}

// Inline math as Pandoc reads it: no space just inside the dollars, and no digit right after the closing one,
// so "$5 and $10" stays money. Display math ($$ … $$) may span lines. Already-escaped \$ is kept as it is.
const DOLLARS = /\\\$|\$\$[\s\S]*?\$\$|\$[^$\s](?:[^$\n]*[^$\s])?\$(?!\d)|\$\$?/g

/** The indentation a block needs to stay inside the list item (or indented block) that a line belongs to. */
function blockIndent(line: string): string {
  const item = /^(\s*(?:[-*+]|\d+[.)])\s+)/.exec(line)
  return ' '.repeat(item?.[1]?.length ?? /^\s*/.exec(line)?.[0].length ?? 0)
}

/** Cuts off a display equation that has started but not finished, so a streaming answer never shows half of one. */
function holdBackOpenMath(text: string): string {
  const open = text.lastIndexOf('\\[')
  let out = open > text.lastIndexOf('\\]') ? text.slice(0, open) : text
  const fences = [...out.matchAll(/(?<!\\)\$\$/g)]
  if (fences.length % 2 === 1) out = out.slice(0, fences.at(-1)?.index)
  return out
}

/**
 * Gets a model's answer ready for the Markdown renderer, leaving code untouched:
 * \[ \] and \( \) math become $$ $$ and $ $, lone dollar signs stay text, and page citations become links
 * that the chat shows as page chips. While streaming, an unfinished display equation waits until it closes.
 */
export function prepareAnswer(text: string, streaming = false): string {
  const parts = text.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part // code
      const math = (streaming && i === parts.length - 1 ? holdBackOpenMath(part) : part)
        .replace(/\\\[([\s\S]*?)\\\]/g, (_m, tex: string, offset: number, whole: string) => {
          const indent = blockIndent(whole.slice(whole.lastIndexOf('\n', offset - 1) + 1, offset))
          const body = tex
            .trim()
            .split('\n')
            .map((line) => indent + line.trim())
            .join('\n')
          return `\n${indent}$$\n${body}\n${indent}$$\n`
        })
        .replace(/\\\(([\s\S]*?)\\\)/g, (_m, tex: string) => `$${tex.trim()}$`)
        .replace(DOLLARS, (m) => (m === '$' ? '\\$' : m === '$$' ? '\\$\\$' : m))
      return splitCitations(math)
        .map((seg) =>
          seg.kind === 'text'
            ? seg.text
            : seg.kind === 'cite'
              ? `[p. ${seg.label}](#page-${seg.page})`
              : `[S${seg.source}${seg.page === null ? '' : ` p. ${seg.label}`}](#src-${seg.source}${seg.page === null ? '' : `-${seg.page}`})`
        )
        .join('')
    })
    .join('')
}
