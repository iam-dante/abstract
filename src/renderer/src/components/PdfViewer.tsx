import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react'
import { TextLayer, type PDFDocumentProxy } from 'pdfjs-dist'
import { clsx } from 'clsx'
import type { Highlight, HighlightId, Rect } from '@shared/schema'
import { hitTest, normalizeRects } from '@/lib/rects'
import { startTextDrag, textCaretAt, textRects } from '@/lib/textSelection'
import { numberedReferences, pageLinks, referenceForLink } from '@/lib/citations'
import { citationNumbersAt } from '@/lib/references'
import { CitationCard, type CitationPreview } from './CitationCard'

export type PdfSelection = { page: number; rects: Rect[]; text: string; anchor: { x: number; y: number } }

export type PdfViewerHandle = {
  scrollToHighlight: (highlight: Highlight) => void
  scrollToPage: (page: number) => void
}

type Props = {
  doc: PDFDocumentProxy
  zoom: number | 'fit'
  onFitZoom: (zoom: number) => void
  highlights: readonly Highlight[]
  activeHighlight: HighlightId | null
  onSelection: (selection: PdfSelection | null) => void
  onHighlightClick: (id: HighlightId, anchor: { x: number; y: number }) => void
  onScroll: (state: { page: number; progress: number }) => void
}

type Size = { width: number; height: number }

const PDF_TO_CSS_UNITS = 96 / 72
const MAX_CANVAS_PIXELS = 32_000_000

function outputPixelRatio(cssWidth: number, cssHeight: number): number {
  const wanted = Math.max(2, window.devicePixelRatio || 1)
  const fits = Math.sqrt(MAX_CANVAS_PIXELS / (cssWidth * cssHeight))
  return Math.min(wanted, fits)
}

export const PdfViewer = forwardRef<PdfViewerHandle, Props>(function PdfViewer({ doc, zoom, onFitZoom, highlights, activeHighlight, onSelection, onHighlightClick, onScroll }, ref) {
  const scroller = useRef<HTMLDivElement>(null)
  const [sizes, setSizes] = useState<Size[]>([])
  const [containerWidth, setContainerWidth] = useState(0)
  const [citation, setCitation] = useState<CitationPreview | null>(null)
  type Timer = ReturnType<typeof setTimeout> | undefined
  const hover = useRef<{ key: string | null; timer: Timer; hide: Timer; token: number; shown: boolean; inCard: boolean }>({ key: null, timer: undefined, hide: undefined, token: 0, shown: false, inCard: false })

  const clearCitation = (): void => {
    const h = hover.current
    clearTimeout(h.timer)
    clearTimeout(h.hide)
    h.key = null
    h.token++
    h.shown = false
    h.inCard = false
    setCitation(null)
  }

  /** The pointer left the citation. A card that is showing waits a moment, so the pointer can move onto it. */
  const letGo = (): void => {
    const h = hover.current
    if (h.key === null) return
    if (!h.shown) {
      clearTimeout(h.timer)
      h.key = null
      return
    }
    clearTimeout(h.hide)
    h.hide = setTimeout(() => {
      if (!hover.current.inCard) clearCitation()
    }, 320)
  }

  /** Finds a citation under the pointer: a link into the bibliography, or a "[12]" in the text when the PDF has no links. */
  const citationAt = async (clientX: number, clientY: number, pageEl: HTMLElement): Promise<{ key: string; load: () => Promise<CitationPreview | null> } | null> => {
    const page = Number(pageEl.dataset.page)
    const box = pageEl.getBoundingClientRect()
    const x = (clientX - box.left) / box.width
    const y = (clientY - box.top) / box.height
    const links = await pageLinks(doc, page)
    const hit = links.findIndex((l) => hitTest([l.rect], x, y))
    const link = links[hit]
    if (link !== undefined) {
      const anchor = { left: box.left + link.rect.x * box.width, top: box.top + link.rect.y * box.height, bottom: box.top + (link.rect.y + link.rect.h) * box.height }
      return {
        key: `${page}:${hit}`,
        load: async () => {
          const text = await referenceForLink(doc, link)
          return text === null ? null : { anchor, numbers: [], entries: [text] }
        }
      }
    }
    if (links.length > 0) return null
    const caret = textCaretAt(clientX, clientY)
    if (caret === null) return null
    const span = caret.node.parentElement
    if (span === null) return null
    // Brackets can land in neighbouring spans, so read the span with its neighbours on either side.
    const before = span.previousElementSibling?.textContent ?? ''
    const after = span.nextElementSibling?.textContent ?? ''
    const numbers = citationNumbersAt(before + caret.node.data + after, before.length + caret.offset)
    if (numbers === null) return null
    const spanBox = span.getBoundingClientRect()
    return {
      key: `${page}:${numbers.join(',')}:${Math.round(spanBox.top)}`,
      load: async () => {
        const all = await numberedReferences(doc)
        const entries = numbers.flatMap((n) => all.get(n) ?? [])
        return entries.length === 0 ? null : { anchor: { left: clientX, top: spanBox.top, bottom: spanBox.bottom }, numbers: numbers.filter((n) => all.has(n)), entries }
      }
    }
  }

  const handleMouseMove = (event: React.MouseEvent): void => {
    if (event.buttons !== 0) return
    const pageEl = (event.target as HTMLElement).closest<HTMLElement>('[data-page]')
    if (pageEl === null) {
      letGo()
      return
    }
    const { clientX, clientY } = event
    const token = ++hover.current.token
    void citationAt(clientX, clientY, pageEl).then((found) => {
      if (token !== hover.current.token) return
      if (found === null) {
        letGo()
        return
      }
      clearTimeout(hover.current.hide)
      if (found.key === hover.current.key) return
      clearTimeout(hover.current.timer)
      hover.current.key = found.key
      hover.current.shown = false
      setCitation(null)
      hover.current.timer = setTimeout(() => {
        void found.load().then((preview) => {
          if (hover.current.key !== found.key) return
          hover.current.shown = preview !== null
          setCitation(preview)
        })
      }, 220)
    })
  }

  useEffect(
    () => () => {
      clearTimeout(hover.current.timer)
      clearTimeout(hover.current.hide)
    },
    []
  )

  useEffect(() => {
    const el = scroller.current
    if (el === null) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let first = true
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width ?? 0
      clearTimeout(timer)
      if (first) {
        first = false
        setContainerWidth(width)
      } else timer = setTimeout(() => setContainerWidth((prev) => (Math.abs(prev - width) < 4 ? prev : width)), 150)
    })
    observer.observe(el)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [])

  const widest = sizes.reduce((max, s) => Math.max(max, s.width), 0)
  const fitZoom = widest > 0 && containerWidth > 0 ? Math.min(3, Math.max(0.5, (containerWidth - 64) / (widest * PDF_TO_CSS_UNITS))) : 1
  const scale = (zoom === 'fit' ? fitZoom : zoom) * PDF_TO_CSS_UNITS

  useEffect(() => {
    onFitZoom(fitZoom)
  }, [fitZoom, onFitZoom])

  useEffect(() => {
    let alive = true
    void Promise.all(
      Array.from({ length: doc.numPages }, (_, i) =>
        doc.getPage(i + 1).then((page) => {
          const vp = page.getViewport({ scale: 1 })
          return { width: vp.width, height: vp.height }
        })
      )
    ).then((all) => alive && setSizes(all))
    return () => {
      alive = false
    }
  }, [doc])

  const pageElement = (page: number): HTMLElement | null => scroller.current?.querySelector<HTMLElement>(`[data-page="${page}"]`) ?? null

  useImperativeHandle(ref, () => ({
    scrollToHighlight(highlight) {
      const el = pageElement(highlight.page)
      const container = scroller.current
      if (el === null || container === null) return
      const top = el.offsetTop + (highlight.rects[0]?.y ?? 0) * el.offsetHeight - container.clientHeight / 3
      container.scrollTo({ top, behavior: 'smooth' })
    },
    scrollToPage(page) {
      const el = pageElement(page)
      if (el !== null) scroller.current?.scrollTo({ top: el.offsetTop - 16, behavior: 'smooth' })
    }
  }))

  const handleMouseDown = (event: React.MouseEvent): void => {
    clearCitation()
    if (event.button !== 0 || event.detail > 1 || event.shiftKey) return
    const caret = textCaretAt(event.clientX, event.clientY)
    if (caret === null) return
    event.preventDefault()
    startTextDrag(caret, () => undefined)
  }

  const handleMouseUp = (event: React.MouseEvent): void => {
    const selection = window.getSelection()
    if (selection === null || selection.isCollapsed || selection.rangeCount === 0) {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-page]')
      if (target === null) return
      const box = target.getBoundingClientRect()
      const x = (event.clientX - box.left) / box.width
      const y = (event.clientY - box.top) / box.height
      const page = Number(target.dataset.page)
      const hit = highlights.find((h) => h.page === page && hitTest(h.rects, x, y))
      if (hit !== undefined) onHighlightClick(hit.id, { x: event.clientX, y: event.clientY })
      else onSelection(null)
      return
    }
    const range = selection.getRangeAt(0)
    const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
    const pageEl = start?.closest<HTMLElement>('[data-page]')
    if (pageEl === null || pageEl === undefined) return
    const text = selection.toString().replace(/\s+/g, ' ').trim()
    const pageBox = pageEl.getBoundingClientRect()
    const rects = normalizeRects(textRects(range).filter((r) => r.top >= pageBox.top - 2 && r.bottom <= pageBox.bottom + 2), pageBox)
    if (text === '' || rects.length === 0) return
    const last = range.getBoundingClientRect()
    onSelection({ page: Number(pageEl.dataset.page), rects, text, anchor: { x: last.left + last.width / 2, y: last.top } })
  }

  const handleScroll = (): void => {
    if (hover.current.key !== null) clearCitation()
    const el = scroller.current
    if (el === null) return
    const progress = el.scrollHeight <= el.clientHeight ? 1 : el.scrollTop / (el.scrollHeight - el.clientHeight)
    const middle = el.scrollTop + el.clientHeight / 3
    let page = 1
    for (const child of el.querySelectorAll<HTMLElement>('[data-page]')) {
      if (child.offsetTop <= middle) page = Number(child.dataset.page)
    }
    onScroll({ page, progress })
  }

  return (
    <div ref={scroller} onMouseDown={handleMouseDown} onMouseUp={handleMouseUp} onMouseMove={handleMouseMove} onMouseLeave={letGo} onScroll={handleScroll} className="scroll-thin h-full overflow-auto bg-muted/60 [scrollbar-gutter:stable] dark:bg-app" data-testid="pdf-scroller">
      <div className="flex flex-col items-center gap-5 px-8 py-6">
        {containerWidth > 0 && sizes.map((size, i) => (
          <PdfPage
            key={i}
            doc={doc}
            pageNumber={i + 1}
            size={size}
            scale={scale}
            highlights={highlights.filter((h) => h.page === i + 1)}
            activeHighlight={activeHighlight}
          />
        ))}
      </div>
      {citation !== null && (
        <CitationCard
          preview={citation}
          onPointer={(inside) => {
            hover.current.inCard = inside
            if (inside) clearTimeout(hover.current.hide)
            else letGo()
          }}
        />
      )}
    </div>
  )
})

function PdfPage({ doc, pageNumber, size, scale, highlights, activeHighlight }: { doc: PDFDocumentProxy; pageNumber: number; size: Size; scale: number; highlights: readonly Highlight[]; activeHighlight: HighlightId | null }): ReactNode {
  const root = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(pageNumber <= 2)

  useEffect(() => {
    const el = root.current
    if (el === null || visible) return
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setVisible(true), { rootMargin: '1200px 0px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [visible])

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    let cleanup = (): void => undefined
    void doc.getPage(pageNumber).then(async (page) => {
      if (cancelled || canvasRef.current === null || textRef.current === null) return
      const viewport = page.getViewport({ scale })
      const pixelRatio = outputPixelRatio(viewport.width, viewport.height)
      const renderViewport = page.getViewport({ scale: scale * pixelRatio })
      const canvas = canvasRef.current
      canvas.width = Math.round(renderViewport.width)
      canvas.height = Math.round(renderViewport.height)
      canvas.style.width = `${viewport.width}px`
      canvas.style.height = `${viewport.height}px`
      const task = page.render({ canvas, viewport: renderViewport })
      const container = textRef.current
      container.replaceChildren()
      const textLayer = new TextLayer({ textContentSource: page.streamTextContent(), container, viewport })
      cleanup = () => {
        task.cancel()
        textLayer.cancel()
      }
      try {
        await Promise.all([task.promise, textLayer.render()])
      } catch {
        return
      }
    })
    return () => {
      cancelled = true
      cleanup()
    }
  }, [doc, pageNumber, scale, visible])

  const width = size.width * scale
  const height = size.height * scale
  return (
    <div
      ref={root}
      data-page={pageNumber}
      className="pdf-page shrink-0"
      style={{ width, height, ['--total-scale-factor' as string]: scale, ['--scale-round-x' as string]: '1px', ['--scale-round-y' as string]: '1px' }}
    >
      <canvas ref={canvasRef} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0">
        {highlights.flatMap((h) =>
          h.rects.map((r, i) => (
            <div
              key={`${h.id}-${i}`}
              data-highlight={h.id}
              className={clsx('hl', `hl-${h.color}`, activeHighlight === h.id && 'active')}
              style={{ left: r.x * width, top: r.y * height, width: r.w * width, height: r.h * height }}
            />
          ))
        )}
      </div>
      <div ref={textRef} className="textLayer" />
    </div>
  )
}
