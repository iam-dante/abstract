import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { PageSetup } from '@/lib/latex'

/**
 * Lays the live preview out on real pages, like the compiled PDF.
 *
 * The whole document flows through CSS columns, one column per page (two for
 * twocolumn papers), each the height of the page's text block. The browser then
 * breaks paragraphs, keeps headings with the next line and moves page breaks for
 * \newpage. Each sheet shows its own slice of that flow through a clipped window.
 */

export type PageLayout = {
  pages: number
  /** Page (1-based) and offset from the top of the text block, for each source mark. In document order. */
  marks: Array<{ id: number; page: number; y: number }>
}

export type PagedPreviewHandle = {
  /** Scroll so a source mark is in view and flash it. Returns false when the mark is not on any page. */
  reveal: (id: number) => boolean
  scrollToPage: (page: number) => void
}

const GAP = 120

const flowStyle = (setup: PageSetup): CSSProperties => {
  const columnWidth = setup.columns === 2 ? (setup.textWidth - setup.columnSep) / 2 : setup.textWidth
  return {
    width: setup.textWidth,
    height: setup.textHeight,
    columnWidth,
    columnGap: setup.columns === 2 ? setup.columnSep : GAP,
    columnFill: 'auto',
    fontSize: setup.fontSize
  }
}

/** Distance between the starts of two pages in the flow. */
const stride = (setup: PageSetup): number => setup.textWidth + (setup.columns === 2 ? setup.columnSep : GAP)

export function measurePages(flow: HTMLElement, setup: PageSetup): PageLayout {
  const box = flow.getBoundingClientRect()
  const step = stride(setup)
  const column = setup.columns === 2 ? (setup.textWidth - setup.columnSep) / 2 + setup.columnSep : step
  const columns = Math.max(1, Math.round((flow.scrollWidth + (step - setup.textWidth)) / column))
  const pages = Math.max(1, Math.ceil(columns / setup.columns))
  const marks: PageLayout['marks'] = []
  for (const el of flow.querySelectorAll<HTMLElement>('.src-mark')) {
    const r = el.getBoundingClientRect()
    if (r.width === 0 && r.height === 0 && r.left === 0 && r.top === 0) continue
    const x = r.left - box.left
    const page = Math.min(pages, Math.max(1, Math.floor((x + (step - setup.textWidth) / 2) / step) + 1))
    marks.push({ id: Number(el.dataset.src), page, y: r.top - box.top })
  }
  return { pages, marks }
}

/** Measures the flow off-screen and reports the page count and where each mark landed. */
export function usePageLayout(html: string, setup: PageSetup, extraClass = ''): PageLayout {
  const [layout, setLayout] = useState<PageLayout>({ pages: 1, marks: [] })
  const host = useRef<HTMLDivElement | null>(null)

  // Created in a layout effect declared before the measuring one, so it exists for the first measurement.
  useLayoutEffect(() => {
    const el = document.createElement('div')
    el.setAttribute('aria-hidden', 'true')
    el.style.cssText = 'position:fixed;left:-100000px;top:0;visibility:hidden;pointer-events:none;contain:layout style'
    document.body.appendChild(el)
    host.current = el
    return () => {
      el.remove()
      host.current = null
    }
  }, [])

  useLayoutEffect(() => {
    const el = host.current
    if (el === null) return
    el.innerHTML = ''
    const flow = document.createElement('div')
    flow.className = `tex-preview tex-paper ${extraClass}`
    flow.lang = 'en'
    Object.assign(flow.style, Object.fromEntries(Object.entries(flowStyle(setup)).map(([k, v]) => [k, typeof v === 'number' ? `${v}px` : v])))
    flow.innerHTML = html
    el.appendChild(flow)
    let frame = 0
    const measure = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!flow.isConnected) return
        const next = measurePages(flow, setup)
        setLayout((prev) => (prev.pages === next.pages && prev.marks.length === next.marks.length && prev.marks.every((m, i) => m.id === next.marks[i]?.id && m.page === next.marks[i]?.page && Math.abs(m.y - (next.marks[i]?.y ?? 0)) < 1) ? prev : next))
      })
    }
    measure()
    // Images and fonts change the layout once they load.
    flow.addEventListener('load', measure, true)
    void document.fonts.ready.then(measure)
    return () => {
      cancelAnimationFrame(frame)
      flow.removeEventListener('load', measure, true)
    }
  }, [html, setup, extraClass])

  return layout
}

type Props = {
  html: string
  setup: PageSetup
  layout: PageLayout
  zoom: number
  onDoubleClickMark?: (id: number) => void
  onPageChange?: (page: number) => void
  /** Render every page at full size for printing. */
  print?: boolean
  children?: ReactNode
}

export const PagedPreview = forwardRef<PagedPreviewHandle, Props>(function PagedPreview({ html, setup, layout, zoom, onDoubleClickMark, onPageChange, print = false }, ref) {
  const scroller = useRef<HTMLDivElement>(null)
  const sheets = useRef<Array<HTMLDivElement | null>>([])
  const [visible, setVisible] = useState<ReadonlySet<number>>(() => new Set([1, 2]))
  const [flash, setFlash] = useState<{ page: number; y: number; key: number } | null>(null)
  const scale = print ? 1 : zoom
  const pageNumbers = useMemo(() => Array.from({ length: layout.pages }, (_, i) => i + 1), [layout.pages])

  useEffect(() => {
    if (print) return
    const root = scroller.current
    if (root === null) return
    const observer = new IntersectionObserver(
      (entries) => {
        setVisible((prev) => {
          const next = new Set(prev)
          for (const e of entries) {
            const page = Number((e.target as HTMLElement).dataset.page)
            if (e.isIntersecting) next.add(page)
            else next.delete(page)
          }
          return next.size === prev.size && [...next].every((p) => prev.has(p)) ? prev : next
        })
      },
      { root, rootMargin: '800px 0px' }
    )
    for (const s of sheets.current) if (s !== null) observer.observe(s)
    return () => observer.disconnect()
  }, [layout.pages, print])

  const currentPage = useCallback((): number => {
    const root = scroller.current
    if (root === null) return 1
    const line = root.scrollTop + root.clientHeight / 3
    let page = 1
    for (const [i, s] of sheets.current.slice(0, layout.pages).entries()) if (s !== null && s.offsetTop <= line) page = i + 1
    return page
  }, [layout.pages])

  useEffect(() => {
    if (print) return
    const root = scroller.current
    if (root === null) return
    const onScroll = (): void => onPageChange?.(currentPage())
    onScroll()
    root.addEventListener('scroll', onScroll, { passive: true })
    return () => root.removeEventListener('scroll', onScroll)
  }, [currentPage, onPageChange, print, layout.pages, zoom])

  useImperativeHandle(
    ref,
    () => ({
      reveal: (id) => {
        const mark = layout.marks.find((m) => m.id === id)
        const root = scroller.current
        const sheet = mark === undefined ? null : sheets.current[mark.page - 1]
        if (mark === undefined || root === null || sheet == null) return false
        const top = sheet.offsetTop + (setup.top + mark.y) * scale
        root.scrollTo({ top: Math.max(0, top - root.clientHeight / 3), behavior: 'smooth' })
        setFlash({ page: mark.page, y: mark.y, key: Date.now() })
        return true
      },
      scrollToPage: (page) => {
        const sheet = sheets.current[page - 1]
        if (sheet != null) scroller.current?.scrollTo({ top: sheet.offsetTop - 16 })
      }
    }),
    [layout.marks, scale, setup.top]
  )

  const onDoubleClick = (e: React.MouseEvent<HTMLElement>): void => {
    if (onDoubleClickMark === undefined) return
    const flow = (e.target as HTMLElement).closest<HTMLElement>('.tex-paper')
    if (flow === null) return
    const caret = document.caretPositionFromPoint?.(e.clientX, e.clientY)
    const node: Node = caret?.offsetNode ?? (e.target as Node)
    let best: HTMLElement | null = null
    for (const mark of flow.querySelectorAll<HTMLElement>('.src-mark')) {
      if (mark === node || mark.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) best = mark
      else break
    }
    if (best !== null) {
      e.preventDefault()
      window.getSelection()?.removeAllRanges()
      onDoubleClickMark(Number(best.dataset.src))
    }
  }

  const sheet = (page: number): ReactNode => {
    const show = print || visible.has(page)
    return (
      <div
        key={page}
        ref={(el) => {
          sheets.current[page - 1] = el
        }}
        data-page={page}
        className="paper-sheet-frame"
        style={print ? undefined : { width: setup.width * scale, height: setup.height * scale }}
      >
        <div className="paper-sheet" style={{ width: setup.width, height: setup.height, transform: scale === 1 ? undefined : `scale(${scale})` }} data-testid="preview-page">
          {show && (
            <div className="paper-window" style={{ left: setup.left, top: setup.top, width: setup.textWidth, height: setup.textHeight }}>
              <div lang="en" className="tex-preview tex-paper selectable" style={{ ...flowStyle(setup), transform: `translateX(${-(page - 1) * stride(setup)}px)` }} dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          )}
          {flash !== null && flash.page === page && <div key={flash.key} className="paper-flash" style={{ left: setup.left - 8, width: setup.textWidth + 16, top: setup.top + flash.y - 2 }} />}
          <div className="paper-folio" style={{ top: setup.top + setup.textHeight + setup.footskip - setup.fontSize, fontSize: setup.fontSize }}>
            {page}
          </div>
        </div>
      </div>
    )
  }

  if (print) {
    return (
      <div className="paper-print">
        <style>{`@page { size: ${setup.width}px ${setup.height}px; margin: 0; }`}</style>
        {pageNumbers.map(sheet)}
      </div>
    )
  }

  return (
    <div ref={scroller} className="scroll-thin relative h-full overflow-auto bg-muted/60 [scrollbar-gutter:stable]" onDoubleClick={onDoubleClick} data-testid="paged-preview">
      <div className="flex min-w-fit flex-col items-center gap-4 px-5 py-5">{pageNumbers.map(sheet)}</div>
    </div>
  )
})
