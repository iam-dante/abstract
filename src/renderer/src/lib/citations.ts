import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { Rect } from '@shared/schema'
import { entryAt, referencesSection, splitNumberedReferences, type PageText, type Spot } from './references'

/** An internal link on a page, with its box as fractions of the page (top left origin). */
export type PageLink = { rect: Rect; dest: string | unknown[] }

type Ref = { num: number; gen: number }
type Target = { pageIndex: number; spot: Spot | null }

type DocCache = {
  links: Map<number, Promise<PageLink[]>>
  references: Map<string, Promise<string | null>>
  text: Map<number, Promise<PageText[]>>
  named: Promise<Map<string, unknown[]>> | null
  numbered: Promise<Map<number, string>> | null
  referencesFrom: Promise<number> | null
}

const caches = new WeakMap<PDFDocumentProxy, DocCache>()

function cacheFor(doc: PDFDocumentProxy): DocCache {
  let cache = caches.get(doc)
  if (cache === undefined) {
    cache = { links: new Map(), references: new Map(), text: new Map(), named: null, numbered: null, referencesFrom: null }
    caches.set(doc, cache)
  }
  return cache
}

function memo<K, V>(map: Map<K, Promise<V>>, key: K, make: () => Promise<V>): Promise<V> {
  let pending = map.get(key)
  if (pending === undefined) {
    pending = make()
    pending.catch(() => map.delete(key))
    map.set(key, pending)
  }
  return pending
}

/** Internal links (ones that jump inside the PDF, not to a web address) on a page. */
export function pageLinks(doc: PDFDocumentProxy, pageNumber: number): Promise<PageLink[]> {
  return memo(cacheFor(doc).links, pageNumber, async () => {
    const page = await doc.getPage(pageNumber)
    const viewport = page.getViewport({ scale: 1 })
    const annotations = (await page.getAnnotations()) as Array<{ subtype?: string; dest?: unknown; url?: string; rect?: number[] }>
    const links: PageLink[] = []
    for (const a of annotations) {
      if (a.subtype !== 'Link' || a.url !== undefined || a.rect === undefined) continue
      if (typeof a.dest !== 'string' && !Array.isArray(a.dest)) continue
      const [ax = 0, ay = 0, bx = 0, by = 0] = a.rect
      const [x1 = 0, y1 = 0] = viewport.convertToViewportPoint(ax, ay) as number[]
      const [x2 = 0, y2 = 0] = viewport.convertToViewportPoint(bx, by) as number[]
      links.push({
        rect: { x: Math.min(x1, x2) / viewport.width, y: Math.min(y1, y2) / viewport.height, w: Math.abs(x2 - x1) / viewport.width, h: Math.abs(y2 - y1) / viewport.height },
        dest: a.dest
      })
    }
    return links
  })
}

function pageText(doc: PDFDocumentProxy, pageIndex: number): Promise<PageText[]> {
  return memo(cacheFor(doc).text, pageIndex, async () => {
    const page = await doc.getPage(pageIndex + 1)
    return textOf(page)
  })
}

async function textOf(page: PDFPageProxy): Promise<PageText[]> {
  const content = await page.getTextContent()
  const out: PageText[] = []
  for (const item of content.items) {
    if (!('str' in item)) continue
    const [, , c = 0, d = 0, e = 0, f = 0] = item.transform as number[]
    out.push({ str: item.str, x: e, y: f, width: item.width, height: item.height || Math.hypot(c, d) })
  }
  return out
}

function namedDestinations(doc: PDFDocumentProxy): Promise<Map<string, unknown[]>> {
  const cache = cacheFor(doc)
  cache.named ??= doc.getDestinations().then(
    (d: unknown) => (d instanceof Map ? (d as Map<string, unknown[]>) : new Map(Object.entries((d ?? {}) as Record<string, unknown[]>))),
    () => new Map()
  )
  return cache.named
}

function isRef(value: unknown): value is Ref {
  return typeof value === 'object' && value !== null && 'num' in value && 'gen' in value
}

async function targetOf(doc: PDFDocumentProxy, dest: string | unknown[]): Promise<Target | null> {
  const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest
  if (explicit === null || explicit.length === 0) return null
  const [where, mode, ...args] = explicit as [unknown, { name?: string } | undefined, ...Array<number | null>]
  const pageIndex = isRef(where) ? await doc.getPageIndex(where) : typeof where === 'number' ? where : null
  if (pageIndex === null) return null
  const name = mode?.name
  if (name === 'XYZ' && typeof args[1] === 'number') return { pageIndex, spot: { x: args[0] ?? 0, y: args[1] } }
  if ((name === 'FitH' || name === 'FitBH') && typeof args[0] === 'number') return { pageIndex, spot: { x: 0, y: args[0] } }
  return { pageIndex, spot: null }
}

/** First page (0-based) of the bibliography, or the page count when the paper has no "References" heading. */
function referencesStart(doc: PDFDocumentProxy): Promise<number> {
  const cache = cacheFor(doc)
  cache.referencesFrom ??= (async () => {
    for (let i = doc.numPages - 1; i >= Math.max(0, doc.numPages - 30); i--) {
      const text = (await pageText(doc, i)).map((t) => t.str).join(' ')
      if (/(?:^|\s)(?:\d+\.?\s*)?(?:References|REFERENCES|Bibliography|BIBLIOGRAPHY)(?:\s|$)/.test(text)) return i
    }
    return doc.numPages
  })()
  return cache.referencesFrom
}

/**
 * The bibliography entry a link points to, or null when the link goes somewhere else
 * (a figure, a section, a footnote). Citation links made by LaTeX carry names like "cite.vaswani2017".
 */
export function referenceForLink(doc: PDFDocumentProxy, link: PageLink): Promise<string | null> {
  const key = typeof link.dest === 'string' ? link.dest : JSON.stringify(link.dest)
  return memo(cacheFor(doc).references, key, async () => {
    const target = await targetOf(doc, link.dest)
    if (target === null || target.spot === null) return null
    const named = typeof link.dest === 'string' && /^(?:cite|bib)[.:]/i.test(link.dest)
    if (!named && target.pageIndex < (await referencesStart(doc))) return null

    const page = await doc.getPage(target.pageIndex + 1)
    const width = page.getViewport({ scale: 1 }).width
    const others: Spot[] = []
    const all = await namedDestinations(doc)
    for (const [name, value] of all) {
      if (name === link.dest || !/^(?:cite|bib)[.:]/i.test(name)) continue
      const [where, mode, x, y] = value as [unknown, { name?: string } | undefined, number | null, number | null]
      if (!isRef(where) || mode?.name !== 'XYZ' || typeof y !== 'number') continue
      if ((await doc.getPageIndex(where)) === target.pageIndex) others.push({ x: x ?? 0, y })
    }
    const text = entryAt(await pageText(doc, target.pageIndex), width, target.spot, others)
    if (text.length < 12) return null
    // Links that are not named as citations must at least land on something shaped like a reference.
    if (!named && !/^\[\d+\]/.test(text) && !/\b(?:19|20)\d{2}\b/.test(text)) return null
    return text
  })
}

/** Numbered entries ("[12] …") read from the bibliography, for PDFs that have no citation links. */
export function numberedReferences(doc: PDFDocumentProxy): Promise<Map<number, string>> {
  const cache = cacheFor(doc)
  cache.numbered ??= (async () => {
    const from = await referencesStart(doc)
    if (from >= doc.numPages) return new Map()
    const pages: string[] = []
    for (let i = from; i < doc.numPages; i++) pages.push((await pageText(doc, i)).map((t) => t.str).join(' '))
    const section = referencesSection(pages.join(' '))
    return section === null ? new Map() : splitNumberedReferences(section)
  })()
  return cache.numbered
}
