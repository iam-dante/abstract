import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { getDocument, type PDFDocumentProxy } from 'pdfjs-dist'
import type { PdfSpot } from '@shared/synctex'
import '@/lib/pdf'

const PDF_TO_CSS = 96 / 72

export type PdfZoom = 'fit' | number

export type PdfPreviewHandle = {
  /** Scroll to a spot (PDF points from the page's top-left) and flash it. */
  reveal: (spot: PdfSpot) => void
  scrollToPage: (page: number) => void
}

type Props = {
  bytes: Uint8Array
  zoom: PdfZoom
  onPages?: (count: number) => void
  onPageChange?: (page: number) => void
  /** Double-click on a page: the spot in PDF points. */
  onInverse?: (spot: PdfSpot) => void
}

type PageSize = { w: number; h: number }

export const PdfPreview = forwardRef<PdfPreviewHandle, Props>(function PdfPreview({ bytes, zoom, onPages, onPageChange, onInverse }, ref) {
  const scroller = useRef<HTMLDivElement>(null)
  const frames = useRef<Array<HTMLDivElement | null>>([])
  const [doc, setDoc] = useState<{ pdf: PDFDocumentProxy; sizes: PageSize[] } | null>(null)
  const [width, setWidth] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [flash, setFlash] = useState<{ page: number; y: number; key: number } | null>(null)

  useEffect(() => {
    let alive = true
    const task = getDocument({ data: bytes.slice() })
    task.promise
      .then(async (next) => {
        const sizes = await Promise.all(
          Array.from({ length: next.numPages }, (_, i) =>
            next.getPage(i + 1).then((p) => {
              const v = p.getViewport({ scale: 1 })
              return { w: v.width, h: v.height }
            })
          )
        )
        if (!alive) return
        setDoc({ pdf: next, sizes })
        setError(null)
        onPages?.(next.numPages)
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
      void task.destroy()
    }
  }, [bytes])

  useEffect(() => {
    const el = scroller.current
    if (el === null) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const observer = new ResizeObserver(([entry]) => {
      clearTimeout(timer)
      timer = setTimeout(() => setWidth(Math.floor(entry?.contentRect.width ?? 0)), width === 0 ? 0 : 150)
    })
    observer.observe(el)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [width])

  const scaleFor = useCallback((size: PageSize): number => (zoom === 'fit' ? Math.max(0.1, Math.min((width - 40) / size.w, 2.5 * PDF_TO_CSS)) : zoom * PDF_TO_CSS), [zoom, width])

  const currentPage = useCallback((): number => {
    const root = scroller.current
    if (root === null) return 1
    const line = root.scrollTop + root.clientHeight / 3
    let page = 1
    for (const [i, f] of frames.current.slice(0, doc?.sizes.length ?? 0).entries()) if (f != null && f.offsetTop <= line) page = i + 1
    return page
  }, [doc])

  useEffect(() => {
    const root = scroller.current
    if (root === null || doc === null) return
    const onScroll = (): void => onPageChange?.(currentPage())
    onScroll()
    root.addEventListener('scroll', onScroll, { passive: true })
    return () => root.removeEventListener('scroll', onScroll)
  }, [doc, currentPage, onPageChange, zoom, width])

  useImperativeHandle(
    ref,
    () => ({
      reveal: (spot) => {
        const root = scroller.current
        const frame = frames.current[spot.page - 1]
        const size = doc?.sizes[spot.page - 1]
        if (root === null || frame == null || size === undefined) return
        const y = spot.y * scaleFor(size)
        root.scrollTo({ top: Math.max(0, frame.offsetTop + y - root.clientHeight / 3), behavior: 'smooth' })
        setFlash({ page: spot.page, y, key: Date.now() })
      },
      scrollToPage: (page) => {
        const frame = frames.current[page - 1]
        if (frame != null) scroller.current?.scrollTo({ top: frame.offsetTop - 16 })
      }
    }),
    [doc, scaleFor]
  )

  if (error !== null) return <div className="p-6 text-[12px] text-red-600">Could not display the PDF: {error}</div>
  return (
    <div ref={scroller} className="scroll-thin relative h-full overflow-auto bg-muted/60 [scrollbar-gutter:stable]" data-testid="compiled-pdf">
      <div className="flex min-w-fit flex-col items-center gap-4 px-5 py-5">
        {doc !== null &&
          width > 0 &&
          doc.sizes.map((size, i) => {
            const scale = scaleFor(size)
            return (
              <div
                key={i}
                ref={(el) => {
                  frames.current[i] = el
                }}
                className="relative shrink-0 bg-white shadow-[0_1px_3px_rgb(0_0_0/0.12)]"
                style={{ width: size.w * scale, height: size.h * scale }}
                data-page={i + 1}
                onDoubleClick={(e) => {
                  if (onInverse === undefined) return
                  const box = e.currentTarget.getBoundingClientRect()
                  window.getSelection()?.removeAllRanges()
                  onInverse({ page: i + 1, x: ((e.clientX - box.left) / box.width) * size.w, y: ((e.clientY - box.top) / box.height) * size.h })
                }}
              >
                <PreviewPage pdf={doc.pdf} pageNumber={i + 1} scale={scale} />
                {flash !== null && flash.page === i + 1 && <div key={flash.key} className="paper-flash" style={{ left: 8, right: 8, top: flash.y - 12 * scale, height: 16 * scale }} />}
              </div>
            )
          })}
      </div>
    </div>
  )
})

function PreviewPage({ pdf, pageNumber, scale }: { pdf: PDFDocumentProxy; pageNumber: number; scale: number }): React.ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let cancelled = false
    let cancel = (): void => undefined
    void pdf.getPage(pageNumber).then((page) => {
      if (cancelled || canvas.current === null) return
      const ratio = Math.max(2, window.devicePixelRatio || 1)
      const render = page.getViewport({ scale: scale * ratio })
      const el = canvas.current
      // Draw off-screen and swap in when done, so a recompile never flashes a blank page.
      const off = document.createElement('canvas')
      off.width = Math.round(render.width)
      off.height = Math.round(render.height)
      const task = page.render({ canvas: off, viewport: render })
      cancel = () => task.cancel()
      task.promise
        .then(() => {
          if (cancelled) return
          el.width = off.width
          el.height = off.height
          el.getContext('2d')?.drawImage(off, 0, 0)
        })
        .catch(() => undefined)
    }).catch(() => undefined)
    return () => {
      cancelled = true
      cancel()
    }
  }, [pdf, pageNumber, scale])

  return <canvas ref={canvas} className="block h-full w-full" />
}
