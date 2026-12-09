/**
 * Most papers (arXiv preprints in particular) leave the PDF's Title and Author fields empty
 * or fill them with tool names. The real title, authors and abstract are printed on the
 * first page, so they are read from there: the title is the largest text near the top,
 * the authors are the lines between the title and the abstract, and the abstract runs
 * from its heading to the first section.
 */

export type FrontMatter = { title: string | null; authors: string[]; abstract: string }

/**
 * One line of text on the page. `y` grows upwards, as in PDF space. `parts` splits the line
 * at wide gaps and at footnote markers, which is where one author's name ends on lines such
 * as "Roy Xie    Junlin Wang" or "Fei Kong¹ Jinhao Duan²".
 */
export type TextLine = { text: string; parts: string[]; size: number; y: number }

type TextItem = { str: string; transform: number[]; width?: number }

const isTextItem = (item: unknown): item is TextItem =>
  typeof item === 'object' && item !== null && 'str' in item && 'transform' in item && Array.isArray((item as TextItem).transform)

/** Reads the first page's lines. Resolves to an empty list when the PDF has no text layer. */
export async function readFirstPageLines(bytes: Uint8Array): Promise<TextLine[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = pdfjs.getDocument({ data: bytes.slice(), disableFontFace: true, verbosity: 0 })
  try {
    const doc = await task.promise
    const page = await doc.getPage(1)
    const content = await page.getTextContent()
    return groupLines(content.items.flatMap((item): TextItem[] => (isTextItem(item) ? [item] : [])))
  } finally {
    await task.destroy()
  }
}

type OpenLine = { y: number; size: number; parts: string[]; current: string; endX: number }

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim()

export function groupLines(items: TextItem[]): TextLine[] {
  const lines: OpenLine[] = []
  const breakPart = (line: OpenLine): void => {
    if (tidy(line.current).length > 0) line.parts.push(tidy(line.current))
    line.current = ''
  }
  for (const item of items) {
    const [a = 0, b = 0, c = 0, d = 0, x = 0, y = 0] = item.transform
    // Skip rotated text, such as the arXiv stamp down the left margin.
    if (Math.abs(b) > 0.01 || Math.abs(c) > 0.01 || a <= 0) continue
    const size = Math.abs(d)
    const width = item.width ?? 0
    const last = lines.at(-1)
    if (item.str.trim().length === 0) {
      if (last !== undefined && !last.current.endsWith(' ')) last.current += ' '
      continue
    }
    if (last === undefined || Math.abs(last.y - y) >= Math.max(last.size, size) * 0.6) {
      lines.push({ y, size, parts: [], current: item.str, endX: x + width })
      continue
    }
    const raised = y - last.y > last.size * 0.15 && size < last.size * 0.85
    if (raised) {
      // A superscript footnote marker: it ends a name but is not part of the text.
      breakPart(last)
      last.endX = Math.max(last.endX, x + width)
      continue
    }
    const gap = x - last.endX
    if (gap > size * 0.8) breakPart(last)
    else if (gap > size * 0.12 && !last.current.endsWith(' ') && !item.str.startsWith(' ')) last.current += ' '
    last.current += item.str
    last.endX = x + width
    // Small capitals and stray markers must not set the line's size.
    if (item.str.trim().length > 1) last.size = Math.max(last.size, size)
  }
  return lines
    .map((line) => {
      breakPart(line)
      return { text: line.parts.join(' '), parts: line.parts, size: line.size, y: line.y }
    })
    .filter((l) => l.text.length > 0)
}

const ABSTRACT_HEADING = /^\s*a\s?b\s?s\s?t\s?r\s?a\s?c\s?t\b[\s.:—–-]*/i
const SECTION_START = /^\s*((\d+|[IVX]+)\.?\s+)?(introduction|keywords|key\s?words|index terms|ccs concepts|acm reference)\b/i
/** Running headers and footers that can be printed larger than the body text. */
const PAGE_NOISE = /@|https?:|www\.|\b(preprint|under review|published|conference|proceedings|workshop|journal|arxiv|vol\.|pages?\s\d)/i
const AFFILIATION =
  /@|https?:|www\.|\.(com|org|edu|io)\b|\b(universit|institut|department|dept\b|school|college|laborator|lab\b|labs\b|research|centre|center|tech\b|inc\b|corp|ltd|google|microsoft|meta\b|openai|deepmind|amazon|ibm|nvidia|academy|faculty|hospital|usa\b|china\b|germany|canada|france|japan|korea|uk\b|equal contribution|correspond|work done|preprint|under review|conference|proceedings|arxiv)/i

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

/** Joins wrapped lines, undoing hyphenation: "pre-" + "trained" reads "pretrained", "Self-" + "Supervised" keeps its hyphen. */
const joinLines = (lines: string[]): string =>
  lines.reduce((out, line) => {
    if (out.length === 0) return line
    if (/\p{L}-$/u.test(out)) return /^\p{Ll}/u.test(line) ? out.slice(0, -1) + line : out + line
    return `${out} ${line}`
  }, '')

/** Strips footnote markers such as 1, *, †, ‡ and a trailing comma from a name. */
const cleanName = (name: string): string =>
  name
    .replace(/[*†‡§¶∗⋆♠♣♥♦#]+/g, ' ')
    .replace(/(?<=[A-Za-z.])\d+(,\d+)*/g, '')
    .replace(/^\d+\s*/, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;]+|[\s,;]+$/g, '')

const looksLikeName = (name: string): boolean => {
  const words = name.split(' ')
  return (
    words.length >= 2 &&
    words.length <= 5 &&
    name.length <= 40 &&
    !/\d/.test(name) &&
    words.every((w) => /^(\p{Lu}[\p{L}'’.-]*|de|da|del|der|di|van|von|le|la|du|dos|bin|al|el)$/u.test(w))
  )
}

export function frontMatterFromLines(lines: TextLine[]): FrontMatter {
  const empty: FrontMatter = { title: null, authors: [], abstract: '' }
  if (lines.length === 0) return empty

  const abstractAt = lines.findIndex((l) => ABSTRACT_HEADING.test(l.text))
  const bodySize = median(lines.map((l) => l.size))
  const top = Math.max(...lines.map((l) => l.y))
  const bottom = Math.min(...lines.map((l) => l.y))
  // The title sits above the abstract, or in the top half of the page when there is no heading.
  const head = abstractAt > 0 ? lines.slice(0, abstractAt) : lines.filter((l) => l.y >= (top + bottom) / 2)

  const candidates = head.filter((l) => /\p{L}{3}/u.test(l.text) && !PAGE_NOISE.test(l.text) && l.text.length > 3)
  const biggest = Math.max(0, ...candidates.map((l) => l.size))

  let title: string | null = null
  let titleEnd = -1
  if (biggest >= bodySize * 1.15) {
    const start = lines.findIndex((l) => candidates.includes(l) && Math.abs(l.size - biggest) < 0.5)
    let end = start
    const continues = (next: TextLine | undefined, prev: TextLine | undefined): boolean =>
      next !== undefined &&
      prev !== undefined &&
      prev.y - next.y < biggest * 2 &&
      (Math.abs(next.size - biggest) < 0.5 || (/-$/.test(prev.text) && next.size > biggest * 0.7))
    while (continues(lines[end + 1], lines[end])) end++
    const text = joinLines(lines.slice(start, end + 1).map((l) => l.text)).replace(/[*†‡∗]+$/, '').trim()
    if (text.length >= 4 && text.length <= 300) {
      title = text
      titleEnd = end
    }
  }

  const authors: string[] = []
  if (titleEnd >= 0) {
    const stop = abstractAt > titleEnd ? abstractAt : Math.min(lines.length, titleEnd + 12)
    for (const line of lines.slice(titleEnd + 1, stop)) {
      if (AFFILIATION.test(line.text) || SECTION_START.test(line.text)) continue
      for (const part of line.parts.flatMap((p) => p.split(/\s*(?:,|;|\band\b|&|(?<=\s|^)[\d*†‡§∗⋆]+(?=\s|$))\s*/))) {
        const name = cleanName(part)
        if (looksLikeName(name) && !AFFILIATION.test(name) && !authors.includes(name)) authors.push(name)
      }
    }
  }

  let abstract = ''
  const heading = lines[abstractAt]
  if (heading !== undefined) {
    const parts = [heading.text.replace(ABSTRACT_HEADING, '')]
    for (const line of lines.slice(abstractAt + 1)) {
      if (SECTION_START.test(line.text) || line.size > bodySize * 1.15) break
      parts.push(line.text)
    }
    abstract = joinLines(parts.map((p) => p.trim()).filter((p) => p.length > 0))
  }

  return { title, authors: authors.slice(0, 30), abstract }
}

/** True for titles that tools write in place of a real one, such as a file name or "untitled". */
export function isPlaceholderTitle(title: string): boolean {
  const t = title.trim()
  return (
    t.length < 4 ||
    /^(untitled|title|document|paper|main|manuscript|slides?)$/i.test(t) ||
    /^microsoft (word|powerpoint) - /i.test(t) ||
    /\.(pdf|dvi|tex|docx?|pptx?)$/i.test(t) ||
    /^(arxiv:)?\d{4}\.\d{4,5}(v\d+)?$/i.test(t) ||
    /^[\w-]+$/.test(t) && /\d/.test(t)
  )
}

/** True for author fields that name a tool or are otherwise not people. */
export function isPlaceholderAuthor(author: string): boolean {
  return /\b(latex|hyperref|tex|acrobat|microsoft word|writer|pdf\w*|unknown|administrator)\b|^(user|owner|author|admin)$/i.test(author.trim())
}
