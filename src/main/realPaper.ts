import type { Rect } from '@shared/schema'

/**
 * The sample library opens the real "Attention Is All You Need" from arXiv, so a new user
 * sees a real paper with real highlights. The PDF is downloaded when the library is first
 * created, the same as if the user had imported it. It is never bundled with the app or
 * committed to the repository. Without a network, the seed falls back to a short paraphrase
 * generated on the spot (see samplePdf.ts).
 */
export const ATTENTION_ARXIV_URL = 'https://arxiv.org/pdf/1706.03762v7'

export type FoundPassage = { page: number; rects: Rect[]; text: string }

/** Downloads a PDF. Resolves to null on any failure, timeout, or a response that is not a PDF. */
export async function downloadPdf(url: string, timeoutMs = 15_000): Promise<Uint8Array | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'Abstract (desktop paper reader)' } })
    if (!response.ok) return null
    const bytes = new Uint8Array(await response.arrayBuffer())
    const magic = new TextDecoder().decode(bytes.subarray(0, 5))
    return magic === '%PDF-' ? bytes : null
  } catch {
    return null
  }
}

type TextItem = { str: string; transform: number[]; width: number; height: number }

const isTextItem = (item: unknown): item is TextItem =>
  typeof item === 'object' && item !== null && 'str' in item && 'transform' in item && Array.isArray((item as TextItem).transform)

/** Letters and digits only, lowercased: line breaks, spacing and punctuation spacing do not matter. */
const compact = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/**
 * Finds each passage in the PDF's text layer and returns its page and highlight rectangles
 * (fractions of the page, origin at the top left, one rectangle per line). Matching ignores
 * whitespace and punctuation, so line breaks in the PDF do not matter. A passage that is not
 * found comes back as null.
 */
export async function findPassages(bytes: Uint8Array, passages: string[]): Promise<{ pageCount: number; found: Array<FoundPassage | null> }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: bytes.slice(), disableFontFace: true, verbosity: 0 }).promise
  const found: Array<FoundPassage | null> = passages.map(() => null)
  try {
    for (let pageNo = 1; pageNo <= doc.numPages && found.some((f) => f === null); pageNo++) {
      const page = await doc.getPage(pageNo)
      const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view
      const width = x1 - x0
      const height = y1 - y0
      const items = (await page.getTextContent()).items.flatMap((item): TextItem[] => (isTextItem(item) ? [item] : []))

      // One compact string for the page, with each character mapped back to its item.
      let text = ''
      const owner: Array<{ item: number; offset: number; length: number }> = []
      items.forEach((item, index) => {
        const chars = [...item.str]
        chars.forEach((ch, offset) => {
          const c = compact(ch)
          for (const k of c) {
            text += k
            owner.push({ item: index, offset, length: chars.length })
          }
        })
      })

      passages.forEach((passage, p) => {
        if (found[p] !== null) return
        const needle = compact(passage)
        const start = text.indexOf(needle)
        if (needle === '' || start < 0) return
        const end = start + needle.length - 1
        // The covered character range in each item.
        const spans = new Map<number, { from: number; to: number; length: number }>()
        for (let i = start; i <= end; i++) {
          const o = owner[i]
          if (o === undefined) continue
          const span = spans.get(o.item)
          if (span === undefined) spans.set(o.item, { from: o.offset, to: o.offset + 1, length: o.length })
          else span.to = Math.max(span.to, o.offset + 1)
        }
        // Merge the pieces that share a baseline into one rectangle per line.
        const lines = new Map<number, { left: number; right: number; top: number; bottom: number }>()
        for (const [index, span] of spans) {
          const item = items[index]
          if (item === undefined) continue
          const [, , , , ex = 0, fy = 0] = item.transform
          const size = Math.abs(item.transform[3] ?? item.height) || item.height
          const left = ex + (item.width * span.from) / span.length
          const right = ex + (item.width * span.to) / span.length
          const top = fy + size * 0.9
          const bottom = fy - size * 0.25
          const key = Math.round(fy)
          const line = lines.get(key)
          if (line === undefined) lines.set(key, { left, right, top, bottom })
          else lines.set(key, { left: Math.min(line.left, left), right: Math.max(line.right, right), top: Math.max(line.top, top), bottom: Math.min(line.bottom, bottom) })
        }
        const rects = [...lines.values()]
          .sort((a, b) => b.top - a.top)
          .map((l) => ({ x: (l.left - x0) / width, y: (y1 - l.top) / height, w: (l.right - l.left) / width, h: (l.top - l.bottom) / height }))
        if (rects.length > 0) found[p] = { page: pageNo, rects, text: passage }
      })
      page.cleanup()
    }
    return { pageCount: doc.numPages, found }
  } finally {
    await doc.loadingTask?.destroy?.() ?? doc.cleanup?.()
  }
}
