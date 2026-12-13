import { useEffect, useRef, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ArrowUpRight, Sparkles, BookMarked, CircleDot, Folder, Hash, Link2, Plus, Quote, X } from 'lucide-react'
import { backlinksTo, formatAuthors } from '@shared/library'
import { ReadingStatus, SWATCHES, type Highlight, type Paper, type PaperId, type Tag } from '@shared/schema'
import { HIGHLIGHT_HEX, chipStyle } from '@/lib/colors'
import { parseNotes, tidyNote } from '@/lib/notes'
import { useLibrary, useStore } from '@/state/store'
import { LabelPicker } from './LabelPicker'
import { ChatPanel } from './ChatPanel'
import { TopBar } from '@/components/TopBar'
import { IconButton, NeutralChip } from './ui'

export type PanelTab = 'notes' | 'highlights' | 'links' | 'outline' | 'ask'
type Tab = PanelTab

type Props = {
  width: number
  paper: Paper
  highlights: Highlight[]
  active: Highlight['id'] | null
  /** A highlight just made with "Note": shown on the Notes tab while its note is still being written. */
  noteFor?: Highlight['id'] | null
  onNoteDone?: () => void
  onSelectHighlight: (h: Highlight) => void
  onJumpToPage: (page: number) => void
  doc: PDFDocumentProxy | null
  /** The open tab, owned by the reader so ⌘J and "Ask AI" can switch to the assistant. */
  tab: PanelTab
  onTabChange: (tab: PanelTab) => void
  /** Bumped to focus the assistant's question box. */
  askFocus: number
}

const STATUS_LABEL: Record<Paper['status'], string> = { unread: 'Unread', reading: 'Reading', finished: 'Finished' }

export function NotesPanel({ width, paper, highlights, active, noteFor = null, onNoteDone, onSelectHighlight, onJumpToPage, doc, tab, onTabChange: setTab, askFocus }: Props): ReactNode {
  const library = useLibrary()
  useEffect(() => {
    if (noteFor !== null && tab !== 'highlights') setTab('notes')
    // Only a new note should switch tabs, not every tab change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteFor])
  const [peek, setPeek] = useState<{ paperId: PaperId; top: number } | null>(null)
  const linkCount = highlights.reduce((n, h) => n + h.links.length, 0) + backlinksTo(library, paper.id).length

  const tabs: Array<{ id: Tab; label: string; count?: number }> = [
    { id: 'notes', label: 'Notes' },
    { id: 'highlights', label: 'Highlights', count: highlights.length },
    { id: 'links', label: 'Links', count: linkCount },
    { id: 'outline', label: 'Outline' },
    { id: 'ask', label: 'Ask AI' }
  ]

  const openPeek = (paperId: PaperId, el: HTMLElement): void => setPeek({ paperId, top: el.getBoundingClientRect().bottom + 6 })

  return (
    <aside className="@container relative flex h-full shrink-0 flex-col bg-app" style={{ width }} data-testid="notes-panel">
      <TopBar className="no-scrollbar gap-1 overflow-x-auto px-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-label={t.id === 'ask' ? 'Ask AI' : undefined}
            title={t.id === 'ask' ? 'Ask AI (⌘J)' : undefined}
            className={clsx('no-drag flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] @[380px]:px-2.5 whitespace-nowrap transition-[background-color,color,box-shadow]', t.id === 'ask' && 'ml-auto', tab === t.id ? 'bg-surface font-medium text-fg shadow-xs' : 'text-fg-muted hover:bg-hover hover:text-fg')}
          >
            {t.id === 'ask' && <Sparkles size={12} className={tab === 'ask' ? 'text-accent' : ''} />}
            {/* In a narrow panel the assistant tab shrinks to its icon and counts hide, so every tab fits. */}
            <span className={t.id === 'ask' ? 'hidden @[420px]:inline' : undefined}>{t.label}</span>
            {t.count !== undefined && <span className="hidden text-[11px] text-fg-subtle @[380px]:inline">{t.count}</span>}
          </button>
        ))}
      </TopBar>
      {tab === 'ask' && <ChatPanel paper={paper} doc={doc} onJumpToPage={onJumpToPage} focusToken={askFocus} />}
      <div className={clsx('scroll-thin flex-1 overflow-y-auto px-6 pt-5 pb-10', tab === 'ask' && 'hidden')}>
        {tab === 'notes' && <NotesTab paper={paper} highlights={highlights} active={active} noteFor={noteFor} onNoteDone={onNoteDone} onSelectHighlight={onSelectHighlight} onPeek={openPeek} />}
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

function NotesTab({ paper, highlights, active, noteFor, onNoteDone, onSelectHighlight, onPeek }: { paper: Paper; highlights: Highlight[]; active: Highlight['id'] | null; noteFor: Highlight['id'] | null; onNoteDone?: () => void; onSelectHighlight: (h: Highlight) => void; onPeek: (id: PaperId, el: HTMLElement) => void }): ReactNode {
  const library = useLibrary()
  // Only highlights you wrote a note on belong here; plain highlights live on the Highlights tab.
  const noted = highlights.filter((h) => h.comment.trim() !== '' || h.id === noteFor)
  const updatePaper = useStore((s) => s.updatePaper)
  const projects = library.projects.filter((p) => paper.projectIds.includes(p.id))
  const font = library.settings.readingFont

  return (
    <>
      <h1 className="text-[18px] leading-tight font-semibold tracking-[-0.015em]">Reading notes</h1>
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
          <PaperTags paper={paper} />
        </Property>
        <Property icon={<BookMarked size={12} />} label="Citation">
          <span className="text-fg-muted">
            {formatAuthors(paper.authors, 1)} {paper.year ?? ''} · {paper.venue || 'no venue'}
          </span>
          <code className="rounded bg-muted px-1 font-mono text-[11px] text-fg-muted">{paper.citeKey}</code>
        </Property>
      </div>

      <NotesEditor value={paper.notes} font={font} onChange={(notes) => updatePaper(paper.id, { notes })} />

      {noted.length > 0 && (
        <>
          <h2 className="mt-5 mb-2 text-[12px] font-semibold text-fg-muted">From the paper</h2>
          <div className="space-y-4">
            {noted.map((h) => (
              <HighlightBlock key={h.id} highlight={h} active={active === h.id} onSelect={() => onSelectHighlight(h)} onPeek={onPeek} onCommentBlur={h.id === noteFor ? onNoteDone : undefined} />
            ))}
          </div>
        </>
      )}
    </>
  )
}

function NotesEditor({ value, font, onChange }: { value: string; font: 'serif' | 'sans' | 'mono'; onChange: (next: string) => void }): ReactNode {
  const [editing, setEditing] = useState(false)
  const fontClass = font === 'serif' ? 'font-serif' : font === 'mono' ? 'font-mono text-[12px]' : 'font-sans'
  if (editing || value.trim() === '') {
    return (
      <textarea
        aria-label="Reading notes"
        autoFocus={editing}
        value={value}
        placeholder="Write your thoughts on this paper… Use ## for headings and - for lists."
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setEditing(true)}
        onBlur={() => {
          setEditing(false)
          const tidy = tidyNote(value)
          if (tidy !== value) onChange(tidy)
        }}
        rows={Math.max(5, value.split('\n').length + 1)}
        className={clsx('mt-4 w-full resize-none bg-transparent text-[13px] leading-[1.55] outline-none placeholder:text-fg-subtle', fontClass)}
      />
    )
  }
  return (
    <div role="button" tabIndex={0} aria-label="Edit reading notes" onClick={() => setEditing(true)} onKeyDown={(e) => e.key === 'Enter' && setEditing(true)} className={clsx('notes-md mt-4 cursor-text text-[13px] leading-[1.55]', fontClass)}>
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

function HighlightBlock({ highlight, active, onSelect, onPeek, onCommentBlur }: { highlight: Highlight; active: boolean; onSelect: () => void; onPeek: (id: PaperId, el: HTMLElement) => void; onCommentBlur?: () => void }): ReactNode {
  const library = useLibrary()
  const update = useStore((s) => s.updateHighlight)
  const openDialog = useStore((s) => s.openDialog)
  return (
    <div className={clsx('rounded-md transition-colors', active && 'bg-accent-soft/60')}>
      <button type="button" onClick={onSelect} className="block w-full border-l-[3px] py-0.5 pl-3 text-left" style={{ borderColor: HIGHLIGHT_HEX[highlight.color] }}>
        <p className="highlight-quote text-[13px] leading-[1.5] text-fg">“{highlight.text}”</p>
        <span className="mt-1 flex items-center gap-1.5 text-[11px] text-fg-subtle">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: HIGHLIGHT_HEX[highlight.color] }} />
          p. {highlight.page}
        </span>
      </button>
      <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-3.5">
        <LabelPicker highlight={highlight} />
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
        onBlur={() => {
          const tidy = tidyNote(highlight.comment)
          if (tidy !== highlight.comment) update(highlight.id, { comment: tidy })
          onCommentBlur?.()
        }}
        rows={Math.max(1, highlight.comment.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 52)), 0))}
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
              <button type="button" onClick={() => onSelectHighlight(h)} className="highlight-quote line-clamp-2 text-left text-[13px] leading-[1.45] text-fg">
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
              <span className="highlight-quote mt-1 line-clamp-2 text-[13px] leading-[1.45] text-fg">“{h.text}”</span>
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
    <div className="pop-in fixed right-4 z-30 w-[400px] rounded-2xl bg-surface shadow-2xl" style={{ top: Math.min(top, window.innerHeight - 320) }} data-testid="peek-card">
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
          <p className="highlight-quote line-clamp-4 text-[13px] leading-[1.5] text-fg-muted">{excerpt}</p>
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

/** The paper's tags, each removable, plus a picker that adds an existing tag or creates one. */
function PaperTags({ paper }: { paper: Paper }): ReactNode {
  const library = useLibrary()
  const updatePaper = useStore((s) => s.updatePaper)
  const addTag = useStore((s) => s.addTag)
  const [open, setOpen] = useState(false)
  const tags = paper.tagIds.map((id) => library.tags.find((t) => t.id === id)).filter((t): t is Tag => t !== undefined)

  const remove = (tag: Tag): void => updatePaper(paper.id, { tagIds: paper.tagIds.filter((id) => id !== tag.id) })
  const add = (tagId: Tag['id']): void => {
    if (!paper.tagIds.includes(tagId)) updatePaper(paper.id, { tagIds: [...paper.tagIds, tagId] })
  }

  return (
    <div className="relative flex flex-wrap items-center gap-1">
      {tags.map((t) => (
        <span key={t.id} style={chipStyle(t.color)} className="group inline-flex h-5 items-center gap-0.5 rounded pl-1.5 pr-0.5 text-[11px] font-medium whitespace-nowrap" data-testid="paper-tag">
          {t.name}
          <button type="button" aria-label={`Remove tag ${t.name}`} onClick={() => remove(t)} className="flex h-4 w-4 items-center justify-center rounded-sm opacity-50 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10">
            <X size={10} />
          </button>
        </span>
      ))}
      <button
        type="button"
        aria-label="Add tag"
        onClick={() => setOpen((o) => !o)}
        className={clsx('flex h-5 items-center gap-0.5 rounded px-1 text-[11px] text-fg-subtle hover:bg-hover hover:text-fg', open && 'bg-hover text-fg')}
      >
        <Plus size={11} />
        {tags.length === 0 && 'Add tag'}
      </button>
      {open && (
        <TagPicker
          exclude={paper.tagIds}
          onPick={(id) => add(id)}
          onCreate={(name) => add(addTag(name, SWATCHES[library.tags.length % SWATCHES.length] ?? 'blue'))}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}

function TagPicker({ exclude, onPick, onCreate, onClose }: { exclude: Tag['id'][]; onPick: (id: Tag['id']) => void; onCreate: (name: string) => void; onClose: () => void }): ReactNode {
  const library = useLibrary()
  const ref = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const q = query.trim().toLowerCase()
  const options = library.tags.filter((t) => !exclude.includes(t.id) && t.name.toLowerCase().includes(q))
  const exact = library.tags.some((t) => t.name.toLowerCase() === q)
  const canCreate = q !== '' && !exact
  const total = options.length + (canCreate ? 1 : 0)

  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      if (ref.current !== null && !ref.current.contains(e.target as Node)) onClose()
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [onClose])

  const choose = (i: number): void => {
    const option = options[i]
    if (option !== undefined) onPick(option.id)
    else if (canCreate) onCreate(query.trim())
    setQuery('')
    setIndex(0)
  }

  return (
    <div ref={ref} className="pop-in absolute top-6 left-0 z-30 w-56 rounded-lg bg-surface p-1 shadow-xl" data-testid="tag-picker">
      <input
        autoFocus
        value={query}
        placeholder="Find or create a tag…"
        aria-label="Tag name"
        onChange={(e) => {
          setQuery(e.target.value)
          setIndex(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setIndex((i) => Math.min(i + 1, total - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setIndex((i) => Math.max(i - 1, 0))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (total > 0) choose(index)
          } else if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
        className="h-7 w-full rounded bg-muted px-2 text-[12px] outline-none placeholder:text-fg-subtle"
      />
      <div className="mt-1 max-h-48 overflow-y-auto">
        {options.map((t, i) => (
          <button
            key={t.id}
            type="button"
            onMouseEnter={() => setIndex(i)}
            onClick={() => choose(i)}
            className={clsx('flex h-7 w-full items-center gap-2 rounded px-2 text-left text-[12px]', index === i && 'bg-hover')}
          >
            <Hash size={12} style={{ color: chipStyle(t.color).color }} />
            <span className="truncate">{t.name}</span>
          </button>
        ))}
        {canCreate && (
          <button
            type="button"
            onMouseEnter={() => setIndex(options.length)}
            onClick={() => choose(options.length)}
            className={clsx('flex h-7 w-full items-center gap-2 rounded px-2 text-left text-[12px]', index === options.length && 'bg-hover')}
          >
            <Plus size={12} className="text-fg-subtle" />
            <span className="truncate">
              Create <span className="font-medium">“{query.trim()}”</span>
            </span>
          </button>
        )}
        {total === 0 && <p className="px-2 py-1.5 text-[12px] text-fg-subtle">{q !== '' ? 'This paper already has that tag.' : library.tags.length === 0 ? 'Type a name to create your first tag.' : 'This paper has every tag.'}</p>}
      </div>
    </div>
  )
}
