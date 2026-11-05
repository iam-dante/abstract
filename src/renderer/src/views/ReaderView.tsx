import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ChevronLeft, Copy, Folder, Link2, Minus, PanelRight, Plus, Quote, StickyNote, Trash2, FileWarning, Upload } from 'lucide-react'
import { HIGHLIGHT_COLORS, type HighlightColor, type HighlightId, type Paper } from '@shared/schema'
import { highlightsFor } from '@shared/library'
import { HIGHLIGHT_HEX } from '@/lib/colors'
import { loadPdf } from '@/lib/pdf'
import { useLibrary, useStore } from '@/state/store'
import { PdfViewer, type PdfSelection, type PdfViewerHandle } from '@/components/PdfViewer'
import { NotesPanel } from '@/components/NotesPanel'
import { Button, IconButton } from '@/components/ui'

type Popover = { kind: 'selection'; selection: PdfSelection } | { kind: 'highlight'; id: HighlightId; anchor: { x: number; y: number } } | null

const ZOOMS = [0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]

export function ReaderView({ paperId, focus }: { paperId: Paper['id']; focus: HighlightId | null }): ReactNode {
  const library = useLibrary()
  const paper = library.papers.find((p) => p.id === paperId)
  if (paper === undefined) return <div className="flex flex-1 items-center justify-center text-fg-muted">This paper was removed.</div>
  return <Reader key={paper.id} paper={paper} focus={focus} />
}

function Reader({ paper, focus }: { paper: Paper; focus: HighlightId | null }): ReactNode {
  const library = useLibrary()
  const back = useStore((s) => s.back)
  const navigate = useStore((s) => s.navigate)
  const updatePaper = useStore((s) => s.updatePaper)
  const addHighlight = useStore((s) => s.addHighlight)
  const notify = useStore((s) => s.notify)
  const openDialog = useStore((s) => s.openDialog)

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [zoomIndex, setZoomIndex] = useState(2)
  const [page, setPage] = useState(1)
  const [panelOpen, setPanelOpen] = useState(true)
  const [popover, setPopover] = useState<Popover>(null)
  const [active, setActive] = useState<HighlightId | null>(focus)
  const viewer = useRef<PdfViewerHandle>(null)
  const progressRef = useRef(paper.progress)

  const highlights = highlightsFor(library, paper.id)
  const project = library.projects.find((p) => paper.projectIds.includes(p.id))
  const scale = ZOOMS[zoomIndex] ?? 1

  useEffect(() => {
    if (paper.pdfFile === null) return
    let alive = true
    loadPdf(paper.pdfFile)
      .then((d) => alive && setDoc(d))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [paper.pdfFile])

  const scrolledTo = useRef<HighlightId | null>(null)
  useEffect(() => {
    if (doc === null || focus === null || scrolledTo.current === focus) return
    const target = highlights.find((h) => h.id === focus)
    if (target === undefined) return
    scrolledTo.current = focus
    setTimeout(() => viewer.current?.scrollToHighlight(target), 300)
  }, [doc, focus, highlights])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && (e.key === '=' || e.key === '+')) {
        e.preventDefault()
        setZoomIndex((z) => Math.min(ZOOMS.length - 1, z + 1))
      } else if (mod && e.key === '-') {
        e.preventDefault()
        setZoomIndex((z) => Math.max(0, z - 1))
      } else if (mod && e.key === '\\') {
        e.preventDefault()
        setPanelOpen((o) => !o)
      } else if (popover?.kind === 'selection' && !mod && /^[1-5]$/.test(e.key) && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        const color = HIGHLIGHT_COLORS[Number(e.key) - 1]
        if (color !== undefined) createHighlight(color)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onScroll = useCallback(
    ({ page: current, progress }: { page: number; progress: number }) => {
      setPage(current)
      setPopover((p) => (p?.kind === 'selection' ? null : p))
      if (progress > progressRef.current + 0.02 || progress >= 0.98) {
        progressRef.current = Math.max(progressRef.current, progress)
        updatePaper(paper.id, { progress: Math.min(1, progressRef.current), status: progressRef.current >= 0.98 ? 'finished' : 'reading' })
      }
    },
    [paper.id, updatePaper]
  )

  const createHighlight = (color: HighlightColor): HighlightId | null => {
    if (popover?.kind !== 'selection') return null
    const { selection } = popover
    const id = addHighlight({ paperId: paper.id, page: selection.page, rects: selection.rects, text: selection.text, color })
    window.getSelection()?.removeAllRanges()
    setPopover(null)
    setActive(id)
    return id
  }

  const citeSelection = async (): Promise<void> => {
    if (popover?.kind !== 'selection') return
    const quote = popover.selection.text
    await navigator.clipboard.writeText(`\`\`${quote}'' \\cite{${paper.citeKey}}`)
    notify(`Copied quote with \\cite{${paper.citeKey}} — paste it into a draft`)
    setPopover(null)
  }

  const attachPdf = async (): Promise<void> => {
    const [file] = await window.pyra.pickPdfs()
    if (file === undefined) return
    updatePaper(paper.id, { pdfFile: file.pdfFile, pageCount: file.pageCount })
  }

  return (
    <div className="flex h-full min-w-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="drag flex h-[52px] shrink-0 items-center justify-between border-b border-line px-3">
          <div className="no-drag flex min-w-0 items-center gap-1 text-[13px] text-fg-muted">
            <IconButton label="Back" onClick={back}>
              <ChevronLeft size={16} />
            </IconButton>
            {project !== undefined && (
              <button type="button" className="flex items-center gap-1 rounded px-1 hover:bg-hover" onClick={() => navigate({ kind: 'library', scope: { kind: 'project', projectId: project.id } })}>
                <Folder size={13} />
                {project.name}
              </button>
            )}
            <span className="text-fg-subtle">/</span>
            <span className="truncate text-fg">{paper.title}</span>
          </div>
          <div className="no-drag flex shrink-0 items-center gap-1 text-[12px] text-fg-muted">
            <div className="flex items-center rounded-md border border-line">
              <IconButton label="Zoom out" className="h-6" onClick={() => setZoomIndex((z) => Math.max(0, z - 1))}>
                <Minus size={13} />
              </IconButton>
              <span className="w-10 text-center tabular-nums">{Math.round(scale * 100)}%</span>
              <IconButton label="Zoom in" className="h-6" onClick={() => setZoomIndex((z) => Math.min(ZOOMS.length - 1, z + 1))}>
                <Plus size={13} />
              </IconButton>
            </div>
            <span className="ml-2 w-14 text-center tabular-nums" data-testid="page-indicator">
              {page} / {doc?.numPages ?? paper.pageCount}
            </span>
            <IconButton label="Toggle notes panel" onClick={() => setPanelOpen((o) => !o)} className={panelOpen ? 'text-accent' : ''}>
              <PanelRight size={15} />
            </IconButton>
          </div>
        </header>

        <div className="relative min-h-0 flex-1">
          {paper.pdfFile === null ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 bg-muted/50 text-center">
              <FileWarning size={28} className="text-fg-subtle" />
              <div>
                <p className="text-[14px] font-medium">No PDF attached</p>
                <p className="mt-1 max-w-sm text-[12px] text-fg-muted">This entry has metadata only. Attach the PDF to read and highlight it.</p>
              </div>
              <Button variant="primary" onClick={() => void attachPdf()}>
                <Upload size={14} /> Attach PDF
              </Button>
            </div>
          ) : error !== null ? (
            <div className="flex h-full items-center justify-center text-[13px] text-red-500">Could not open this PDF: {error}</div>
          ) : doc === null ? (
            <div className="flex h-full items-center justify-center text-[13px] text-fg-subtle">Opening…</div>
          ) : (
            <PdfViewer
              ref={viewer}
              doc={doc}
              scale={scale}
              highlights={highlights}
              activeHighlight={active}
              onScroll={onScroll}
              onSelection={(selection) => {
                setPopover(selection === null ? null : { kind: 'selection', selection })
                if (selection === null) setActive(null)
              }}
              onHighlightClick={(id, anchor) => {
                setActive(id)
                setPopover({ kind: 'highlight', id, anchor })
              }}
            />
          )}

          {popover?.kind === 'selection' && (
            <SelectionToolbar
              anchor={popover.selection.anchor}
              onColor={(c) => createHighlight(c)}
              onNote={() => {
                const id = createHighlight('yellow')
                if (id !== null) setPanelOpen(true)
                if (id !== null) setTimeout(() => document.querySelector<HTMLTextAreaElement>(`[data-comment="${id}"]`)?.focus(), 50)
              }}
              onLink={() => {
                const id = createHighlight('blue')
                if (id !== null) openDialog({ kind: 'linkPaper', highlightId: id })
              }}
              onCite={() => void citeSelection()}
              onCopy={() => {
                void navigator.clipboard.writeText(popover.selection.text)
                notify('Copied')
                setPopover(null)
              }}
            />
          )}
          {popover?.kind === 'highlight' && <HighlightPopover id={popover.id} anchor={popover.anchor} onClose={() => setPopover(null)} />}
        </div>
      </div>

      {panelOpen && (
        <NotesPanel
          paper={paper}
          highlights={highlights}
          active={active}
          onSelectHighlight={(h) => {
            setActive(h.id)
            viewer.current?.scrollToHighlight(h)
          }}
          onJumpToPage={(p) => viewer.current?.scrollToPage(p)}
          doc={doc}
        />
      )}
    </div>
  )
}

function placeAbove(anchor: { x: number; y: number }, width: number): React.CSSProperties {
  const left = Math.max(12, Math.min(window.innerWidth - width - 12, anchor.x - width / 2))
  return { position: 'fixed', left, top: Math.max(60, anchor.y - 48), width }
}

function SelectionToolbar({
  anchor,
  onColor,
  onNote,
  onLink,
  onCite,
  onCopy
}: {
  anchor: { x: number; y: number }
  onColor: (c: HighlightColor) => void
  onNote: () => void
  onLink: () => void
  onCite: () => void
  onCopy: () => void
}): ReactNode {
  const labels = useLibrary().settings.highlightLabels
  return (
    <div style={placeAbove(anchor, 470)} className="pop-in z-30 flex h-9 items-center gap-0.5 rounded-lg border border-line bg-surface px-1.5 shadow-xl" onMouseDown={(e) => e.preventDefault()} data-testid="selection-toolbar">
      {HIGHLIGHT_COLORS.map((c, i) => (
        <button key={c} type="button" aria-label={`Highlight ${c}`} title={`${labels[c] ?? c} (${i + 1})`} onClick={() => onColor(c)} className="flex h-7 w-6 items-center justify-center rounded hover:bg-hover">
          <span className="h-3.5 w-3.5 rounded-full ring-1 ring-black/10" style={{ backgroundColor: HIGHLIGHT_HEX[c] }} />
        </button>
      ))}
      <span className="mx-1 h-4 w-px bg-line" />
      <ToolbarButton icon={<StickyNote size={13} />} label="Add note" onClick={onNote} />
      <ToolbarButton icon={<Link2 size={13} />} label="Link to paper" onClick={onLink} />
      <ToolbarButton icon={<Quote size={13} />} label="Cite in draft" onClick={onCite} />
      <span className="mx-1 h-4 w-px bg-line" />
      <IconButton label="Copy" onClick={onCopy}>
        <Copy size={13} />
      </IconButton>
    </div>
  )
}

function ToolbarButton({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }): ReactNode {
  return (
    <button type="button" onClick={onClick} className="flex h-7 items-center gap-1.5 rounded px-2 text-[12px] whitespace-nowrap text-fg-muted hover:bg-hover hover:text-fg">
      {icon}
      {label}
    </button>
  )
}

function HighlightPopover({ id, anchor, onClose }: { id: HighlightId; anchor: { x: number; y: number }; onClose: () => void }): ReactNode {
  const library = useLibrary()
  const update = useStore((s) => s.updateHighlight)
  const remove = useStore((s) => s.removeHighlight)
  const openDialog = useStore((s) => s.openDialog)
  const highlight = library.highlights.find((h) => h.id === id)
  if (highlight === undefined) return null
  return (
    <div style={placeAbove(anchor, 300)} className="pop-in z-30 rounded-lg border border-line bg-surface p-2 shadow-xl" data-testid="highlight-popover">
      <div className="flex items-center gap-0.5">
        {HIGHLIGHT_COLORS.map((c) => (
          <button key={c} type="button" aria-label={`Change to ${c}`} onClick={() => update(id, { color: c })} className="flex h-7 w-6 items-center justify-center rounded hover:bg-hover">
            <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: HIGHLIGHT_HEX[c], boxShadow: highlight.color === c ? '0 0 0 2px var(--surface), 0 0 0 3.5px var(--fg-subtle)' : undefined }} />
          </button>
        ))}
        <span className="flex-1" />
        <IconButton label="Link to paper" onClick={() => openDialog({ kind: 'linkPaper', highlightId: id })}>
          <Link2 size={13} />
        </IconButton>
        <IconButton
          label="Delete highlight"
          onClick={() => {
            remove(id)
            onClose()
          }}
        >
          <Trash2 size={13} />
        </IconButton>
      </div>
      <textarea
        value={highlight.comment}
        placeholder="Add a note…"
        onChange={(e) => update(id, { comment: e.target.value })}
        className="mt-1.5 h-16 w-full resize-none rounded-md border border-line bg-app p-2 text-[12px] outline-none focus:border-accent"
      />
    </div>
  )
}
