import { useEffect, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'

/**
 * Highlight quotes are shown in the paper's own typeface, so a quote looks like the page it
 * came from. Most papers are set in Times or Computer Modern, so Times is the fallback.
 */
export const DEFAULT_PAPER_FONT = "'Times New Roman', Times, 'Nimbus Roman', 'Liberation Serif', serif"

const STACKS: Array<[RegExp, string]> = [
  [/cmr\d|cmunrm|lmroman|latinmodern|computermodern|sfrm\d/i, "KaTeX_Main, 'Latin Modern Roman', 'CMU Serif', 'Times New Roman', serif"],
  [/times|nimbusrom|termes|stix|ptmr|txr/i, DEFAULT_PAPER_FONT],
  [/palatino|pplr|bookantiqua|pagella|palladio/i, "Palatino, 'Palatino Linotype', 'Book Antiqua', 'TeX Gyre Pagella', serif"],
  [/charter|bchr/i, "Charter, 'Bitstream Charter', 'Iowan Old Style', serif"],
  [/georgia/i, 'Georgia, serif'],
  [/garamond/i, "'EB Garamond', Garamond, 'Times New Roman', serif"],
  [/libertin/i, "'Linux Libertine O', 'Libertinus Serif', 'Times New Roman', serif"],
  [/cambria/i, 'Cambria, Caladea, serif'],
  [/minion/i, "'Minion Pro', 'Times New Roman', serif"],
  [/helvetica|arial|nimbussan|phvr|heros|liberationsans/i, "Helvetica, Arial, 'Nimbus Sans', sans-serif"],
  [/calibri|carlito/i, 'Calibri, Carlito, sans-serif'],
  [/opensans/i, "'Open Sans', Helvetica, Arial, sans-serif"],
  [/source ?sans/i, "'Source Sans 3', 'Source Sans Pro', Helvetica, sans-serif"]
]

/** Maps a PDF font name (for example "ABCDEF+NimbusRomNo9L-Regu" or "CMR10") to a CSS font stack. */
export function fontStackFor(pdfFontName: string): string {
  const name = pdfFontName.replace(/^[A-Z]{6}\+/, '')
  for (const [pattern, stack] of STACKS) if (pattern.test(name)) return stack
  // Unknown names get Times. pdf.js's own generic family is not used: it reports
  // "sans-serif" for most embedded fonts, serif ones included.
  return DEFAULT_PAPER_FONT
}

type TextItemLike = { str: string; fontName: string }
const isTextItem = (item: unknown): item is TextItemLike => typeof item === 'object' && item !== null && 'str' in item && 'fontName' in item

/** Finds the font used for most of the text on an early page, which is the body font. */
export async function detectPaperFont(doc: PDFDocumentProxy): Promise<string> {
  const page = await doc.getPage(Math.min(2, doc.numPages))
  try {
    const content = await page.getTextContent()
    const counts = new Map<string, number>()
    for (const item of content.items) {
      if (isTextItem(item) && item.str.trim() !== '') counts.set(item.fontName, (counts.get(item.fontName) ?? 0) + item.str.length)
    }
    const body = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
    if (body === undefined) return DEFAULT_PAPER_FONT
    // The real font name is only known once the page's fonts are loaded, and only when the
    // document was opened with fontExtraProperties (see lib/pdf.ts).
    await page.getOperatorList()
    const font: unknown = page.commonObjs.has(body) ? page.commonObjs.get(body) : null
    const name = typeof font === 'object' && font !== null && 'name' in font && typeof font.name === 'string' ? font.name : ''
    return fontStackFor(name)
  } catch {
    return DEFAULT_PAPER_FONT
  }
}

const cache = new Map<string, string>()

/** The CSS font stack for an open paper. Starts with the default and updates once detected. */
export function usePaperFont(doc: PDFDocumentProxy | null, key: string | null): string {
  const [font, setFont] = useState(() => (key !== null ? cache.get(key) : undefined) ?? DEFAULT_PAPER_FONT)
  useEffect(() => {
    if (doc === null || key === null) return
    const known = cache.get(key)
    if (known !== undefined) {
      setFont(known)
      return
    }
    let alive = true
    void detectPaperFont(doc).then((stack) => {
      cache.set(key, stack)
      if (alive) setFont(stack)
    })
    return () => {
      alive = false
    }
  }, [doc, key])
  return font
}
