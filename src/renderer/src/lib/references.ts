/**
 * Pure helpers for reading a paper's bibliography: pulling one entry out of a page's text,
 * splitting a numbered reference list, and guessing the authors and title of an entry.
 * Kept free of pdf.js so it can be tested with plain objects.
 */

/** One run of text on a PDF page, in PDF user space (origin bottom left, y grows upward). */
export type PageText = { str: string; x: number; y: number; width: number; height: number }

/** A place a link points to: a point in PDF user space on a page. */
export type Spot = { x: number; y: number }

export type ParsedReference = { authors: string | null; title: string | null; rest: string | null }

const MAX_ENTRY_CHARS = 900

/** Joins lines of an entry, mending words split by a hyphen at a line end ("mod- els" → "models"). */
export function tidyReference(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/(\p{Ll})- (\p{Ll})/gu, '$1$2')
    .replace(/\s+([,.;:)])/g, '$1')
    .replace(/\(\s+/g, '(')
    .trim()
}

type Line = { x: number; y: number; text: string; size: number }

function groupLines(items: readonly PageText[]): Line[] {
  const sorted = items.filter((i) => i.str.trim() !== '').sort((a, b) => b.y - a.y || a.x - b.x)
  const lines: Line[] = []
  for (const item of sorted) {
    const size = Math.max(item.height, 1)
    const line = lines.find((l) => Math.abs(l.y - item.y) < size * 0.45)
    if (line === undefined) lines.push({ x: item.x, y: item.y, text: item.str, size })
    else {
      line.text = item.x < line.x ? `${item.str} ${line.text}` : `${line.text} ${item.str}`
      line.x = Math.min(line.x, item.x)
    }
  }
  return lines.sort((a, b) => b.y - a.y)
}

/**
 * Reads the bibliography entry a link lands on. `target` is where the link points, `others` are the
 * landing spots of every other citation link on the same page: an entry stops where the next one starts.
 * Two-column pages are handled by only reading text in the column the target sits in.
 */
export function entryAt(items: readonly PageText[], pageWidth: number, target: Spot, others: readonly Spot[]): string {
  const middle = pageWidth / 2
  // A link lands a little above and to the left of its entry. The entry's first line is the nearest text below it.
  const below = (i: PageText): boolean => i.str.trim() !== '' && i.y < target.y - Math.max(i.height, 1) * 0.25 && i.y > target.y - Math.max(i.height, 1) * 3 && i.x >= target.x - 6 && i.x < target.x + 60
  const first = items.filter(below).sort((a, b) => b.y - a.y || a.x - b.x)[0]
  if (first === undefined) return ''
  const left = Math.min(first.x, target.x)
  // Two columns only when the entry's first line stops short of the page middle.
  // Columns share baselines, so follow the line only while the text is contiguous.
  const size = Math.max(first.height, 1)
  const sameLine = items.filter((i) => i.str !== '' && Math.abs(i.y - first.y) < size * 0.45 && i.x >= left - 4).sort((a, b) => a.x - b.x)
  let firstLineEnd = first.x + first.width
  for (const i of sameLine) if (i.x <= firstLineEnd + size * 0.8) firstLineEnd = Math.max(firstLineEnd, i.x + i.width)
  const leftColumn = left < middle - 10 && firstLineEnd < middle + 10
  const inColumn = items.filter((i) => i.x >= left - 4 && (!leftColumn || i.x < middle - 4))
  const lines = groupLines(inColumn).filter((l) => l.y <= first.y + 0.5)
  const stops = others
    .filter((o) => o.y < target.y - 1 && Math.abs(o.x - target.x) < 40)
    .map((o) => o.y)
    .sort((a, b) => b - a)
  const stop = stops[0] ?? -Infinity
  const numbered = /^\s*\[\s*\d+\s*\]/

  const picked: string[] = []
  let length = 0
  let hanging: boolean | null = null
  let spacing = 0
  for (const [i, line] of lines.entries()) {
    // A link usually lands at the top of its entry's first line; the next entry's line top sits above its baseline.
    if (i > 0 && line.y + line.size * 0.6 <= stop) break
    if (i > 0 && numbered.test(line.text)) break
    if (i === 1) hanging = line.x > (lines[0]?.x ?? line.x) + 3
    // With a hanging indent, a line back at the margin starts the next entry.
    if (i > 1 && hanging === true && line.x < (lines[0]?.x ?? 0) + 2) break
    const previous = lines[i - 1]
    if (previous !== undefined) {
      // Entries are usually set apart by extra space: a gap clearly wider than the entry's own line spacing ends it.
      const gap = previous.y - line.y
      const size = Math.max(previous.size, line.size)
      if (gap > size * 2.2 || (size >= 3 && gap > Math.max(size * 1.45, spacing * 1.3))) break
      if (gap >= size * 0.8) spacing = spacing === 0 ? gap : Math.min(spacing, gap)
    }
    picked.push(line.text)
    length += line.text.length
    if (length > MAX_ENTRY_CHARS) break
  }
  return tidyReference(picked.join(' '))
}

/** Finds the bracketed citation under a character offset in a line of text: "as in [3, 7–9]" → [3, 7, 8, 9]. */
export function citationNumbersAt(text: string, offset: number): number[] | null {
  for (const match of text.matchAll(/\[([\d\s,–—-]+)\]/g)) {
    const start = match.index
    const end = start + match[0].length
    if (offset < start || offset > end) continue
    const numbers: number[] = []
    for (const part of (match[1] ?? '').split(',')) {
      const range = part.split(/[–—-]/).map((s) => Number(s.trim()))
      const [from, to] = range
      if (from === undefined || !Number.isInteger(from) || from <= 0) continue
      if (to !== undefined && Number.isInteger(to) && to >= from && to - from < 30) for (let n = from; n <= to; n++) numbers.push(n)
      else numbers.push(from)
    }
    return numbers.length > 0 ? numbers : null
  }
  return null
}

/**
 * Splits the text that follows a "References" heading into numbered entries. Numbers must climb
 * one at a time, which stops a stray "[3]" inside an entry from splitting it.
 */
export function splitNumberedReferences(text: string): Map<number, string> {
  const marks = [...text.matchAll(/\[(\d{1,3})\]/g)]
  const collect = (strict: boolean): Array<{ n: number; index: number; length: number }> => {
    let expected = 1
    const starts: Array<{ n: number; index: number; length: number }> = []
    for (const mark of marks) {
      const n = Number(mark[1])
      // Strictly, an entry starts the text or follows the end of the previous one (". ", a closing bracket or a digit).
      const before = text.slice(0, mark.index).trimEnd()
      if (n !== expected || (strict && before !== '' && !/[.)\d]$/.test(before))) continue
      starts.push({ n, index: mark.index, length: mark[0].length })
      expected++
    }
    return starts
  }
  const loose = collect(false)
  const strict = collect(true)
  const starts = strict.length >= loose.length * 0.8 ? strict : loose
  const entries = new Map<number, string>()
  for (const [i, start] of starts.entries()) {
    const end = starts[i + 1]?.index ?? Math.min(text.length, start.index + MAX_ENTRY_CHARS)
    entries.set(start.n, tidyReference(text.slice(start.index + start.length, end)))
  }
  return entries
}

/** Text after the last "References" or "Bibliography" heading, or null if the paper has none. */
export function referencesSection(fullText: string): string | null {
  const headings = [...fullText.matchAll(/(?:^|\s)(?:\d+\.?\s*)?(References|REFERENCES|Bibliography|BIBLIOGRAPHY)(?=\s)/g)]
  const last = headings[headings.length - 1]
  return last === undefined ? null : fullText.slice(last.index + last[0].length)
}

const INITIAL_END = /(?:^|[\s.(-])\p{Lu}$/u

/** Guesses authors and title from one entry. Returns nulls when it is not confident; callers then show the raw text. */
export function parseReference(raw: string): ParsedReference {
  const text = raw.replace(/^\s*\[\s*\d+\s*\]\s*/, '').trim()
  const titleOnly = text.match(/^[“"](.+?)[,.]?[”"]\s*[,.]?\s*(.*)$/s)
  if (titleOnly !== null) return { authors: null, title: clean(titleOnly[1]), rest: clean(titleOnly[2]) }
  const quoted = text.match(/^(.*?)[,.]?\s*[“"](.+?)[,.]?[”"]\s*[,.]?\s*(.*)$/s)
  if (quoted !== null && (quoted[1] ?? '').length > 1 && (quoted[2] ?? '').length > 8) {
    return { authors: clean(quoted[1]), title: clean(quoted[2]), rest: clean(quoted[3]) }
  }

  // "Authors. Title. Venue, year." Split on full stops that do not end an initial like "J." or "et al."
  const pieces = text.split(/(?<=\.)\s+/)
  const sentences: string[] = []
  let current = ''
  for (const [i, piece] of pieces.entries()) {
    current = current === '' ? piece : `${current} ${piece}`
    const body = current.replace(/\.$/, '')
    const next = pieces[i + 1] ?? ''
    // "…, and Hooker, S. The data provenance…": an initial followed by a capitalised word and a lowercase one ends the author list.
    const titleNext = /^\p{Lu}[\p{Ll}'’-]*\s+(?!et al|and\b)\p{Ll}/u.test(next) || /^(?:A|An|The|On|Towards?)\s/.test(next)
    const keepGoing = (INITIAL_END.test(body) && !(sentences.length === 0 && body.length > 4 && titleNext)) || /\b\p{Ll}\.\p{Ll}$/u.test(body) || /\b(?:pp|vol|no|Proc|eds?|Inc|Univ|Conf)$/i.test(body)
    if (keepGoing) continue
    sentences.push(current)
    current = ''
  }
  if (current !== '') sentences.push(current)

  let [authors, title, ...rest] = sentences
  // ACL style puts the year in a sentence of its own: "Authors. 2023. Title."
  let yearAlone: string | undefined
  if (title !== undefined && /^(?:19|20)\d{2}[a-z]?\.$/.test(title)) {
    yearAlone = title.replace(/\.$/, '')
    ;[title, ...rest] = rest
  }
  // Author-year style: "Vaswani, A., Shazeer, N. (2017). Title."
  const year = authors?.match(/^(.*?)\s*\(((?:19|20)\d{2}[a-z]?)\)\.?$/)
  if (year !== null && year !== undefined) authors = year[1]
  const who = (authors ?? '').replace(/\.$/, '')
  const looksLikeAuthors = who !== '' && who.length < 600 && (/,|\band\b|&|\bet al$/.test(who) || /^\p{Lu}[\p{L}'-]+(?: \p{Lu}\.?)+$/u.test(who) || /^\p{Lu}\. ?\p{Lu}?[\p{L}'-]+/u.test(who) || /^\p{Lu}[\p{L}'-]+ \p{Lu}[\p{L}'-]+$/u.test(who))
  if (!looksLikeAuthors || title === undefined || title.replace(/\.$/, '').length < 8 || /^(?:In|Proc|arXiv)\b/.test(title)) return { authors: null, title: null, rest: null }
  return { authors: clean(authors), title: clean(title), rest: clean([year?.[2] ?? yearAlone, ...rest].filter(Boolean).join(' ')) }
}

function clean(s: string | undefined): string | null {
  const out = (s ?? '').trim().replace(/^[,.;:\s]+|[,;:\s]+$/g, '').replace(/\.$/, '')
  return out === '' ? null : out
}
