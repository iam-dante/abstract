import { useEffect, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ArrowUpRight, BookMarked, CircleDot, Folder, Hash, Link2, Quote, X } from 'lucide-react'
import { backlinksTo, formatAuthors } from '@shared/library'
import { ReadingStatus, type Highlight, type Paper, type PaperId } from '@shared/schema'
import { HIGHLIGHT_HEX } from '@/lib/colors'
import { parseNotes } from '@/lib/notes'
import { useLibrary, useStore } from '@/state/store'
import { Chip, IconButton, NeutralChip } from './ui'

type Tab = 'notes' | 'highlights' | 'links' | 'outline'

type Props = {
  paper: Paper
  highlights: Highlight[]
  active: Highlight['id'] | null
  onSelectHighlight: (h: Highlight) => void
  onJumpToPage: (page: number) => void
  doc: PDFDocumentProxy | null
}

const STATUS_LABEL: Record<Paper['status'], string> = { unread: 'Unread', reading: 'Reading', finished: 'Finished' }

export function NotesPanel({ paper, highlights, active, onSelectHighlight, onJumpToPage, doc }: Props): ReactNode {
  const library = useLibrary()
  const [tab, setTab] = useState<Tab>('notes')
  const [peek, setPeek] = useState<{ paperId: PaperId; top: number } | null>(null)
  const linkCount = highlights.reduce((n, h) => n + h.links.length, 0) + backlinksTo(library, paper.id).length

  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'notes', label: 'Notes' },
    { id: 'highlights', label: 'Highlights', count: highlights.length },
    { id: 'links', label: 'Links', count: linkCount },
    { id: 'outline', label: 'Outline' }
  ]

  const openPeek = (paperId: PaperId, el: HTMLElement): void => setPeek({ paperId, top: el.getBoundingClientRect().bottom + 6 })

  return (
    <aside className="relative flex h-full w-[440px] shrink-0 flex-col border-l border-line bg-app" data-testid="notes-panel">
      <div className="drag flex h-[52px] shrink-0 items-center gap-1 border-b border-line px-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={clsx('no-drag flex h-7 items-center gap-1 rounded-md px-2 text-[12px]', tab === t.id ? 'bg-muted font-medium text-fg' : 'text-fg-muted hover:text-fg')}
          >
            {t.label}
            {t.count !== undefined && <span className="text-[11px] text-fg-subtle">{t.count}</span>}
          </button>
        ))}
      </div>
      <div className="scroll-thin flex-1 overflow-y-auto px-6 pt-5 pb-10">
        {tab === 'notes' && <NotesTab paper={paper} highlights={highlights} active={active} onSelectHighlight={onSelectHighlight} onPeek={openPeek} />}
        {tab === 'highlights' && <HighlightsTab highlights={highlights} active={active} onSelectHighlight={onSelectHighlight} onPeek={openPeek} />}
        {tab === 'links' && <LinksTab paper={paper} highlights={highlights} onPeek={openPeek} onSelectHighlight={onSelectHighlight} />}
        {tab === 'outline' && <OutlineTab doc={doc} onJumpToPage={onJumpToPage} />}
      </div>
      {peek !== null && <PeekCard paperId={peek.paperId} top={peek.top} from={paper} onClose={() => setPeek(null)} />}
    </aside>
  )
}

function Property({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }): ReactNode {
  return (
    <div className="flex min-h-7 items-center text-[12px]">
      <span className="flex w-24 shrink-0 items-center gap-1.5 text-fg-subtle">
        {icon}
        {label}
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">{children}</div>
    </div>
  )
}

function NotesTab({ paper, highlights, active, onSelectHighlight, onPeek }: { paper: Paper; highlights: Highlight[]; active: Highlight['id'] | null; onSelectHighlight: (h: Highlight) => void; onPeek: (id: PaperId, el: HTMLElement) => void }): ReactNode {
  const library = useLibrary()
  const updatePaper = useStore((s) => s.updatePaper)
  const projects = library.projects.filter((p) => paper.projectIds.includes(p.id))
  const tags = library.tags.filter((t) => paper.tagIds.includes(t.id))
  const font = library.settings.readingFont

  return (
    <>
      <h1 className="text-[24px] leading-tight font-bold tracking-[-0.01em]">Reading notes</h1>
      <p className="mt-1 mb-4 text-[12px] text-fg-muted">{paper.title}</p>
      <div className="space-y-0.5 border-b border-line pb-4">
        <Property icon={<CircleDot size={12} />} label="Status">
          <select
            aria-label="Reading status"
            value={paper.status}
            onChange={(e) => {
              const status = ReadingStatus.safeParse(e.target.value)
              if (status.success) updatePaper(paper.id, { status: status.data, progress: status.data === 'finished' ? 1 : paper.progress })
            }}
            className="h-6 rounded bg-amber-500/12 px-1.5 text-[11px] font-medium text-amber-700 outline-none dark:text-amber-400"
          >
            {ReadingStatus.options.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Property>
        <Property icon={<Folder size={12} />} label="Project">
          {projects.length === 0 ? <span className="text-fg-subtle">Inbox</span> : projects.map((p) => <span key={p.id} className="flex items-center gap-1"><Folder size={12} />{p.name}</span>)}
        </Property>
        <Property icon={<Hash size={12} />} label="Tags">
          {tags.length === 0 ? <span className="text-fg-subtle">None</span> : tags.map((t) => <Chip key={t.id} swatch={t.color}>{t.name}</Chip>)}
        </Property>
        <Property icon={<BookMarked size={12} />} label="Citation">
          <span className="text-fg-muted">
            {formatAuthors(paper.authors, 1)} {paper.year ?? ''} · {paper.venue || 'no venue'}
          </span>
          <code className="rounded bg-muted px-1 font-mono text-[11px] text-fg-muted">{paper.citeKey}</code>
        </Property>
      </div>

      <NotesEditor value={paper.notes} font={font} onChange={(notes) => updatePaper(paper.id, { notes })} />

      {highlights.length > 0 && (
        <>
          <h2 className="mt-4 mb-2 text-[15px] font-semibold">From the paper</h2>
          <div className="space-y-4">
            {highlights.map((h) => (
              <HighlightBlock key={h.id} highlight={h} active={active === h.id} onSelect={() => onSelectHighlight(h)} onPeek={onPeek} />
            ))}
          </div>
        </>
      )}
    </>
  )
}

function NotesEditor({ value, font, onChange }: { value: string; font: 'serif' | 'sans' | 'mono'; onChange: (next: string) => void }): ReactNode {
  const [editing, setEditing] = useState(false)
  const fontClass = font === 'serif' ? 'font-serif' : font === 'mono' ? 'font-mono text-[12.5px]' : 'font-sans'
  if (editing || value.trim() === '') {
    return (
      <textarea
        aria-label="Reading notes"
        autoFocus={editing}
        value={value}
        placeholder="Write your thoughts on this paper… Use ## for headings and - for lists."
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        rows={Math.max(5, value.split('\n').length + 1)}
        className={clsx('mt-4 w-full resize-none bg-transparent text-[14px] leading-[1.6] outline-none placeholder:text-fg-subtle', fontClass)}
      />
    )
  }
  return (
    <div role="button" tabIndex={0} aria-label="Edit reading notes" onClick={() => setEditing(true)} onKeyDown={(e) => e.key === 'Enter' && setEditing(true)} className={clsx('notes-md mt-4 cursor-text text-[14px] leading-[1.6]', fontClass)}>
      {parseNotes(value).map((block, i) =>
        block.kind === 'heading' ? (
          block.level === 2 ? <h2 key={i}>{block.text}</h2> : <h3 key={i}>{block.text}</h3>
        ) : block.kind === 'list' ? (
          <ul key={i}>{block.items.map((item, j) => <li key={j}>{item}</li>)}</ul>
        ) : (
          <p key={i}>{block.text}</p>
        )
      )}
    </div>
  )
}

function HighlightBlock({ highlight, active, onSelect, onPeek }: { highlight: Highlight; active: boolean; onSelect: () => void; onPeek: (id: PaperId, el: HTMLElement) => void }): ReactNode {
  const library = useLibrary()
  const update = useStore((s) => s.updateHighlight)
  const openDialog = useStore((s) => s.openDialog)
  const label = library.settings.highlightLabels[highlight.color]
  return (
    <div className={clsx('rounded-md transition-colors', active && 'bg-accent-soft/60')}>
      <button type="button" onClick={onSelect} className="block w-full border-l-[3px] py-0.5 pl-3 text-left" style={{ borderColor: HIGHLIGHT_HEX[highlight.color] }}>
        <p className="font-serif text-[13px] leading-[1.55] text-fg-muted italic">“{highlight.text}”</p>
        <span className="mt-1 flex items-center gap-1.5 text-[11px] text-fg-subtle">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: HIGHLIGHT_HEX[highlight.color] }} />
          p. {highlight.page}
          {label !== undefined && label !== '' && <> · {label}</>}
        </span>
      </button>
      <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-3.5">
        {highlight.links.map((id) => {
          const linked = library.papers.find((p) => p.id === id)
          if (linked === undefined) return null
          return (
            <button key={id} type="button" onClick={(e) => onPeek(id, e.currentTarget)} className="flex h-6 max-w-full items-center gap-1 rounded-md border border-line bg-surface px-1.5 text-[11px] hover:border-accent">
              <Link2 size={11} className="text-accent" />
              <span className="truncate">{linked.title}</span>
            </button>
          )
        })}
        <button type="button" onClick={() => openDialog({ kind: 'linkPaper', highlightId: highlight.id })} className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-fg-subtle hover:bg-hover hover:text-fg">
          <Link2 size={11} /> Link
        </button>
      </div>
      <textarea
        data-comment={highlight.id}
        value={highlight.comment}
        placeholder="Add a note…"
        onChange={(e) => update(highlight.id, { comment: e.target.value })}
        rows={Math.max(1, Math.ceil(highlight.comment.length / 52))}
        className="mt-1 w-full resize-none bg-transparent pl-3.5 text-[13px] leading-[1.55] outline-none placeholder:text-fg-subtle"
      />
    </div>
  )
}

function HighlightsTab({ highlights, active, onSelectHighlight, onPeek }: { highlights: Highlight[]; active: Highlight['id'] | null; onSelectHighlight: (h: Highlight) => void; onPeek: (id: PaperId, el: HTMLElement) => void }): ReactNode {
  if (highlights.length === 0) return <Empty text="Select text in the paper and pick a color to create your first highlight." />
  return (
    <div className="space-y-4">
      {highlights.map((h) => (
        <HighlightBlock key={h.id} highlight={h} active={active === h.id} onSelect={() => onSelectHighlight(h)} onPeek={onPeek} />
      ))}
    </div>
  )
}

function LinksTab({ paper, highlights, onPeek, onSelectHighlight }: { paper: Paper; highlights: Highlight[]; onPeek: (id: PaperId, el: HTMLElement) => void; onSelectHighlight: (h: Highlight) => void }): ReactNode {
  const library = useLibrary()
  const openPaper = useStore((s) => s.openPaper)
  const outgoing = highlights.flatMap((h) => h.links.map((id) => ({ h, linked: library.papers.find((p) => p.id === id) })))
  const incoming = backlinksTo(library, paper.id)
  return (
    <>
      <h3 className="mb-2 text-[12px] font-semibold text-fg-muted">Links from this paper</h3>
      {outgoing.length === 0 && <Empty text="Select a passage and choose Link to paper to connect ideas across your library." />}
      <div className="space-y-2">
        {outgoing.map(({ h, linked }) =>
          linked === undefined ? null : (
            <div key={`${h.id}-${linked.id}`} className="rounded-lg border border-line p-2.5">
              <button type="button" onClick={() => onSelectHighlight(h)} className="line-clamp-2 text-left font-serif text-[12px] text-fg-muted italic">
                “{h.text}”
              </button>
              <button type="button" onClick={(e) => onPeek(linked.id, e.currentTarget)} className="mt-1.5 flex items-center gap-1.5 text-[12px] font-medium text-accent">
                <ArrowUpRight size={12} /> {linked.title}
              </button>
            </div>
          )
        )}
      </div>
      <h3 className="mt-6 mb-2 text-[12px] font-semibold text-fg-muted">Backlinks</h3>
      {incoming.length === 0 && <Empty text="No other paper links here yet." />}
      <div className="space-y-2">
        {incoming.map((h) => {
          const source = library.papers.find((p) => p.id === h.paperId)
          return (
            <button key={h.id} type="button" onClick={() => source !== undefined && openPaper(source.id, h.id)} className="block w-full rounded-lg border border-line p-2.5 text-left hover:border-accent">
              <span className="block text-[12px] font-medium">{source?.title ?? 'Unknown paper'}</span>
              <span className="mt-1 line-clamp-2 font-serif text-[12px] text-fg-muted italic">“{h.text}”</span>
            </button>
          )
        })}
      </div>
    </>
  )
}

type OutlineItem = { title: string; page: number | null; depth: number }

function OutlineTab({ doc, onJumpToPage }: { doc: PDFDocumentProxy | null; onJumpToPage: (page: number) => void }): ReactNode {
  const [items, setItems] = useState<OutlineItem[] | null>(null)
  useEffect(() => {
    if (doc === null) return
    let alive = true
    void (async () => {
      const outline = (await doc.getOutline()) ?? []
      const flat: OutlineItem[] = []
      const walk = async (nodes: typeof outline, depth: number): Promise<void> => {
        for (const node of nodes) {
          let page: number | null = null
          try {
            const dest = typeof node.dest === 'string' ? await doc.getDestination(node.dest) : node.dest
            const ref = dest?.[0]
            if (ref !== undefined && ref !== null && typeof ref === 'object') page = (await doc.getPageIndex(ref)) + 1
          } catch {
            page = null
          }
          flat.push({ title: node.title, page, depth })
          await walk(node.items, depth + 1)
        }
      }
      await walk(outline, 0)
      if (alive) setItems(flat)
    })()
    return () => {
      alive = false
    }
  }, [doc])

  if (doc === null) return <Empty text="Open a PDF to see its outline." />
  if (items === null) return <Empty text="Reading outline…" />
  const fallback = items.length === 0
  return (
    <div className="space-y-0.5">
      {fallback && <p className="mb-2 text-[12px] text-fg-subtle">This PDF has no built-in outline. Jump by page instead.</p>}
      {(fallback ? Array.from({ length: doc.numPages }, (_, i) => ({ title: `Page ${i + 1}`, page: i + 1, depth: 0 })) : items).map((item, i) => (
        <button
          key={i}
          type="button"
          disabled={item.page === null}
          onClick={() => item.page !== null && onJumpToPage(item.page)}
          className="flex h-7 w-full items-center justify-between rounded-md px-2 text-left text-[13px] hover:bg-hover"
          style={{ paddingLeft: 8 + item.depth * 14 }}
        >
          <span className="truncate">{item.title}</span>
          {item.page !== null && <span className="text-[11px] text-fg-subtle">{item.page}</span>}
        </button>
      ))}
    </div>
  )
}

function Empty({ text }: { text: string }): ReactNode {
  return <p className="rounded-lg border border-dashed border-line p-4 text-center text-[12px] text-fg-subtle">{text}</p>
}

function PeekCard({ paperId, top, from, onClose }: { paperId: PaperId; top: number; from: Paper; onClose: () => void }): ReactNode {
  const library = useLibrary()
  const openPaper = useStore((s) => s.openPaper)
  const paper = library.papers.find((p) => p.id === paperId)
  if (paper === undefined) return null
  const backlinks = backlinksTo(library, paper.id)
  const ownHighlights = library.highlights.filter((h) => h.paperId === paper.id)
  const excerpt = ownHighlights[0]?.text ?? paper.abstract
  return (
    <div className="pop-in fixed right-4 z-30 w-[400px] rounded-xl border border-line bg-surface shadow-2xl" style={{ top: Math.min(top, window.innerHeight - 320) }} data-testid="peek-card">
      <div className="flex items-start justify-between gap-2 px-4 pt-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[13px] font-semibold">
            <Link2 size={13} className="shrink-0 text-accent" />
            <span className="truncate">{paper.title}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-fg-muted">
            {formatAuthors(paper.authors)} · {paper.venue || 'No venue'}
          </div>
        </div>
        <IconButton label="Close peek" onClick={onClose}>
          <X size={14} />
        </IconButton>
      </div>
      {excerpt !== '' && (
        <div className="mx-4 mt-3 flex gap-2 rounded-lg bg-muted p-3">
          <Quote size={13} className="mt-0.5 shrink-0 text-fg-subtle" />
          <p className="line-clamp-4 font-serif text-[12.5px] leading-[1.55] text-fg-muted italic">{excerpt}</p>
        </div>
      )}
      <div className="mx-4 mt-3 flex flex-wrap gap-1 text-[11px] text-fg-muted">
        <NeutralChip>{ownHighlights.length} highlights</NeutralChip>
        <NeutralChip>{backlinks.length} backlinks</NeutralChip>
        {backlinks.some((h) => h.paperId === from.id) && <NeutralChip>linked from this paper</NeutralChip>}
      </div>
      <div className="mt-3 flex justify-end gap-2 border-t border-line px-4 py-2.5">
        <button type="button" onClick={onClose} className="h-7 rounded-md px-2.5 text-[12px] text-fg-muted hover:bg-hover">
          Close
        </button>
        <button type="button" onClick={() => openPaper(paper.id)} className="h-7 rounded-md bg-accent px-3 text-[12px] font-medium text-white">
          Open paper
        </button>
      </div>
    </div>
  )
}
