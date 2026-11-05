import { useEffect, useRef, useState, type ReactNode } from 'react'
import { getDocument, type PDFDocumentProxy } from 'pdfjs-dist'
import '@/lib/pdf'

const PDF_TO_CSS = 96 / 72

export function PdfPreview({ bytes }: { bytes: Uint8Array }): ReactNode {
  const scroller = useRef<HTMLDivElement>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [width, setWidth] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const shown = useRef<{ destroy: () => Promise<void> } | null>(null)

  useEffect(() => {
    let alive = true
    const task = getDocument({ data: bytes.slice() })
    task.promise
      .then((next) => {
        if (!alive) return void task.destroy()
        void shown.current?.destroy()
        shown.current = task
        setDoc(next)
        setError(null)
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [bytes])

  useEffect(() => () => void shown.current?.destroy(), [])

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

  if (error !== null) return <div className="p-6 text-[12px] text-red-600">Could not display the PDF: {error}</div>
  return (
    <div ref={scroller} className="scroll-thin h-full overflow-auto bg-muted/60 [scrollbar-gutter:stable]" data-testid="compiled-pdf">
      <div className="flex flex-col items-center gap-4 px-5 py-5">
        {doc !== null && width > 0 && Array.from({ length: doc.numPages }, (_, i) => <PreviewPage key={i} doc={doc} pageNumber={i + 1} available={width - 40} />)}
      </div>
    </div>
  )
}

function PreviewPage({ doc, pageNumber, available }: { doc: PDFDocumentProxy; pageNumber: number; available: number }): ReactNode {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    let cancel = (): void => undefined
    void doc.getPage(pageNumber).then((page) => {
      if (cancelled || canvas.current === null) return
      const base = page.getViewport({ scale: 1 })
      const scale = Math.min(available / base.width, 1.6 * PDF_TO_CSS)
      const css = page.getViewport({ scale })
      const ratio = Math.max(2, window.devicePixelRatio || 1)
      const render = page.getViewport({ scale: scale * ratio })
      const el = canvas.current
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
          setSize({ w: css.width, h: css.height })
        })
        .catch(() => undefined)
    })
    return () => {
      cancelled = true
      cancel()
    }
  }, [doc, pageNumber, available])

  return <canvas ref={canvas} className="block bg-white shadow-[0_1px_3px_rgb(0_0_0/0.12)]" style={size === null ? { width: available, aspectRatio: '1 / 1.414' } : { width: size.w, height: size.h }} />
}
