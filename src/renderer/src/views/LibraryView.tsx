import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Folder,
  Hash,
  Highlighter,
  Inbox,
  LayoutGrid,
  Link2,
  List,
  ListFilter,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Search,
  Star,
  Upload
} from 'lucide-react'
import { formatAuthors, queryPapers, statusCounts, type PaperFilter, type PaperQuery } from '@shared/library'
import type { Library, Paper } from '@shared/schema'
import { SWATCH_HEX } from '@/lib/colors'
import { pdfThumbnail } from '@/lib/pdf'
import { timeAgo } from '@/lib/time'
import { importDroppedFiles, pickAndImport } from '@/lib/importPdfs'
import { useLibrary, useStore } from '@/state/store'
import { TopBar } from '@/components/TopBar'
import { Button, Chip, IconButton, NeutralChip, Progress } from '@/components/ui'

type Heading = { icon: ReactNode; title: string; description: string; crumb: string }

function headingFor(library: Library, scope: PaperQuery['scope']): Heading {
  switch (scope.kind) {
    case 'project': {
      const project = library.projects.find((p) => p.id === scope.projectId)
      return {
        icon: <BookOpen size={22} style={{ color: SWATCH_HEX[project?.color ?? 'blue'] }} />,
        title: project?.name ?? 'Project',
        description: project?.description ?? '',
        crumb: 'Projects'
      }
    }
    case 'tag': {
      const tag = library.tags.find((t) => t.id === scope.tagId)
      return { icon: <Hash size={22} style={{ color: SWATCH_HEX[tag?.color ?? 'gray'] }} />, title: tag?.name ?? 'Tag', description: 'Papers with this tag across every project.', crumb: 'Tags' }
    }
    case 'starred':
      return { icon: <Star size={22} className="text-amber-500" />, title: 'Starred', description: 'Papers you marked to come back to.', crumb: 'Library' }
    case 'recent':
      return { icon: <Clock size={22} className="text-accent" />, title: 'Recently read', description: 'Everything you have opened, most recent first.', crumb: 'Library' }
    case 'inbox':
      return { icon: <Inbox size={22} className="text-accent" />, title: 'Inbox', description: 'New papers that are not filed in a project yet.', crumb: 'Library' }
    default: {
      const exhaustive: never = scope
      return exhaustive
    }
  }
}

const FILTERS: Array<{ label: string; filter: PaperFilter; key: 'all' | Paper['status'] }> = [
  { label: 'All papers', filter: { kind: 'all' }, key: 'all' },
  { label: 'Unread', filter: { kind: 'status', status: 'unread' }, key: 'unread' },
  { label: 'Reading', filter: { kind: 'status', status: 'reading' }, key: 'reading' },
  { label: 'Finished', filter: { kind: 'status', status: 'finished' }, key: 'finished' }
]

const SORT_LABELS: Record<PaperQuery['sort'], string> = { lastOpened: 'Last opened', added: 'Date added', title: 'Title', year: 'Year' }
const SORT_OPTIONS: ReadonlyArray<PaperQuery['sort']> = ['lastOpened', 'added', 'title', 'year']

export function LibraryView({ scope }: { scope: PaperQuery['scope'] }): ReactNode {
  const library = useLibrary()
  const back = useStore((s) => s.back)
  const [filter, setFilter] = useState<PaperFilter>({ kind: 'all' })
  const [search, setSearch] = useState('')
  const [searching, setSearching] = useState(false)
  const [sort, setSort] = useState<PaperQuery['sort']>('lastOpened')
  const [layout, setLayout] = useState<'grid' | 'list'>('grid')
  const [dragging, setDragging] = useState(false)

  const heading = headingFor(library, scope)
  const scoped = useMemo(() => queryPapers(library.papers, { scope, filter: { kind: 'all' }, search: '', sort }), [library.papers, scope, sort])
  const papers = useMemo(() => queryPapers(library.papers, { scope, filter, search, sort }), [library.papers, scope, filter, search, sort])
  const counts = statusCounts(scoped)
  const scopedIds = new Set(scoped.map((p) => p.id))
  const highlights = library.highlights.filter((h) => scopedIds.has(h.paperId))
  const notes = highlights.filter((h) => h.comment.trim() !== '').length + scoped.filter((p) => p.notes.trim() !== '').length
  const links = highlights.reduce((n, h) => n + h.links.length, 0)
  const lastEdit = Math.max(0, ...scoped.map((p) => p.lastOpenedAt ?? p.addedAt))

  return (
    <div
      className="relative flex h-full min-w-0 flex-1 flex-col"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        void importDroppedFiles([...e.dataTransfer.files])
      }}
    >
      <TopBar className="justify-between px-4">
        <div className="no-drag flex items-center gap-1 text-[13px] text-fg-muted">
          <IconButton label="Back" onClick={back}>
            <ChevronLeft size={16} />
          </IconButton>
          <IconButton label="Forward" disabled>
            <ChevronRight size={16} />
          </IconButton>
          <span className="ml-1">{heading.crumb}</span>
          <span className="text-fg-subtle">/</span>
          <Folder size={14} className="text-fg-subtle" />
          <span className="text-fg">{heading.title}</span>
        </div>
        <div className="no-drag flex items-center gap-1 text-[12px] text-fg-subtle">
          {lastEdit > 0 && <span className="mr-2">Edited {timeAgo(lastEdit)}</span>}
          <IconButton label="Star">
            <Star size={15} />
          </IconButton>
          <IconButton label="More">
            <MoreHorizontal size={15} />
          </IconButton>
        </div>
      </TopBar>

      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1080px] px-12 pt-6 pb-16">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft">{heading.icon}</div>
          <h1 className="text-[30px] leading-tight font-bold tracking-[-0.01em]">{heading.title}</h1>
          {heading.description !== '' && <p className="mt-2 text-[14px] text-fg-muted">{heading.description}</p>}
          <div className="mt-3 flex items-center gap-4 text-[12px] text-fg-muted">
            <span className="flex items-center gap-1.5"><FileText size={13} />{scoped.length} papers</span>
            <span className="flex items-center gap-1.5"><Highlighter size={13} />{highlights.length} highlights</span>
            <span className="flex items-center gap-1.5"><MessageSquare size={13} />{notes} notes</span>
            <span className="flex items-center gap-1.5"><Link2 size={13} />{links} links</span>
          </div>

          <div className="mt-7 flex items-center justify-between border-b border-line pb-2.5">
            <div className="flex items-center gap-1" role="tablist">
              {FILTERS.map((f) => {
                const active = filter.kind === f.filter.kind && (f.filter.kind === 'all' || (filter.kind === 'status' && filter.status === f.filter.status))
                return (
                  <button
                    key={f.key}
                    role="tab"
                    aria-selected={active}
                    type="button"
                    onClick={() => setFilter(f.filter)}
                    className={clsx('flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px]', active ? 'bg-muted font-medium text-fg' : 'text-fg-muted hover:text-fg')}
                  >
                    {f.label}
                    <span className="text-[11px] text-fg-subtle">{counts[f.key]}</span>
                  </button>
                )
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <IconButton label="Filter" onClick={() => setFilter({ kind: 'all' })}>
                <ListFilter size={15} />
              </IconButton>
              {searching ? (
                <input
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onBlur={() => search === '' && setSearching(false)}
                  placeholder="Filter by title, author, venue…"
                  className="h-7 w-56 rounded-md border border-line bg-surface px-2 text-[12px] outline-none focus:border-accent"
                />
              ) : (
                <IconButton label="Search papers" onClick={() => setSearching(true)}>
                  <Search size={15} />
                </IconButton>
              )}
              <select
                aria-label="Sort"
                value={sort}
                onChange={(e) => {
                  const next = SORT_OPTIONS.find((o) => o === e.target.value)
                  if (next !== undefined) setSort(next)
                }}
                className="h-7 rounded-md bg-transparent px-1 text-[12px] text-fg-muted outline-none hover:bg-hover"
              >
                {SORT_OPTIONS.map((value) => (
                  <option key={value} value={value}>
                    {SORT_LABELS[value]}
                  </option>
                ))}
              </select>
              <div className="flex rounded-md border border-line p-0.5">
                <IconButton label="Grid view" className={clsx('h-6 min-w-6', layout === 'grid' && 'bg-muted text-fg')} onClick={() => setLayout('grid')}>
                  <LayoutGrid size={13} />
                </IconButton>
                <IconButton label="List view" className={clsx('h-6 min-w-6', layout === 'list' && 'bg-muted text-fg')} onClick={() => setLayout('list')}>
                  <List size={13} />
                </IconButton>
              </div>
              <Button variant="primary" size="sm" onClick={() => void pickAndImport()}>
                <Plus size={14} /> Add papers
              </Button>
            </div>
          </div>

          {layout === 'grid' ? (
            <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
              {papers.map((paper) => (
                <PaperCard key={paper.id} paper={paper} />
              ))}
              <DropCard />
            </div>
          ) : (
            <div className="mt-3">
              {papers.map((paper) => (
                <PaperRow key={paper.id} paper={paper} />
              ))}
            </div>
          )}
          {papers.length === 0 && <p className="mt-6 text-center text-[13px] text-fg-subtle">{search !== '' ? `No papers match “${search}”.` : 'No papers here yet. Drop PDFs anywhere in this window to add them.'}</p>}
        </div>
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-40 flex items-center justify-center rounded-xl border-2 border-dashed border-accent bg-accent-soft/80">
          <div className="text-center">
            <Upload size={24} className="mx-auto mb-2 text-accent" />
            <p className="text-[14px] font-medium">Drop PDFs to add them to {heading.title}</p>
          </div>
        </div>
      )}
    </div>
  )
}

function usePaperMeta(paper: Paper): { highlightCount: number; noteCount: number; venueChip: ReactNode; tagChip: ReactNode } {
  const library = useLibrary()
  const hl = library.highlights.filter((h) => h.paperId === paper.id)
  const tag = library.tags.find((t) => paper.tagIds.includes(t.id))
  return {
    highlightCount: hl.length,
    noteCount: hl.filter((h) => h.comment.trim() !== '').length + (paper.notes.trim() === '' ? 0 : 1),
    venueChip: paper.venue !== '' ? <NeutralChip>{paper.venue}</NeutralChip> : null,
    tagChip: tag !== undefined ? <Chip swatch={tag.color}>{tag.name}</Chip> : null
  }
}

function Thumbnail({ paper }: { paper: Paper }): ReactNode {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    if (paper.pdfFile === null) return
    let alive = true
    pdfThumbnail(paper.pdfFile)
      .then((url) => alive && setSrc(url))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [paper.pdfFile])

  return (
    <div className="flex h-[132px] items-end justify-center overflow-hidden rounded-t-lg bg-muted px-8 pt-4">
      {src !== null ? (
        <img src={src} alt="" className="h-full w-auto rounded-t-sm object-cover object-top shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_4px_12px_rgb(0_0_0/0.08)]" />
      ) : (
        <div className="flex h-full w-[118px] flex-col gap-1.5 rounded-t-sm bg-white p-3 shadow-[0_0_0_1px_rgb(0_0_0/0.06),0_4px_12px_rgb(0_0_0/0.08)] dark:bg-[#ddd]">
          <div className="mx-auto h-1.5 w-3/4 rounded bg-neutral-400" />
          <div className="mx-auto mb-1 h-1 w-1/2 rounded bg-neutral-300" />
          {[90, 100, 80, 95].map((w, i) => (
            <div key={i} className="h-1 rounded bg-neutral-200" style={{ width: `${w}%` }} />
          ))}
          <div className="mt-1 h-6 w-1/2 rounded-sm bg-blue-200/70" />
        </div>
      )}
    </div>
  )
}

function PaperCard({ paper }: { paper: Paper }): ReactNode {
  const openPaper = useStore((s) => s.openPaper)
  const { highlightCount, noteCount, venueChip, tagChip } = usePaperMeta(paper)
  return (
    <button
      type="button"
      onClick={() => openPaper(paper.id)}
      className="group flex flex-col overflow-hidden rounded-lg border border-line bg-surface text-left transition-shadow hover:shadow-[0_4px_16px_rgb(0_0_0/0.08)]"
    >
      <Thumbnail paper={paper} />
      <div className="flex flex-1 flex-col border-t border-line px-3.5 pt-3 pb-3">
        <h3 className="line-clamp-2 min-h-[38px] text-[13.5px] leading-[19px] font-semibold">{paper.title}</h3>
        <p className="mt-2 truncate text-[12px] text-fg-muted">{formatAuthors(paper.authors)}</p>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {venueChip}
          {tagChip}
        </div>
        <div className="mt-3 flex items-center justify-between text-[11px] text-fg-subtle">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1"><Highlighter size={12} />{highlightCount}</span>
            <span className="flex items-center gap-1"><MessageSquare size={12} />{noteCount}</span>
          </div>
          <Progress value={paper.progress} />
        </div>
      </div>
    </button>
  )
}

function PaperRow({ paper }: { paper: Paper }): ReactNode {
  const openPaper = useStore((s) => s.openPaper)
  const { highlightCount, venueChip, tagChip } = usePaperMeta(paper)
  return (
    <button type="button" onClick={() => openPaper(paper.id)} className="flex w-full items-center gap-4 border-b border-line px-2 py-2.5 text-left hover:bg-hover/60">
      <FileText size={16} className="shrink-0 text-fg-subtle" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium">{paper.title}</div>
        <div className="truncate text-[12px] text-fg-muted">{formatAuthors(paper.authors)}</div>
      </div>
      <div className="flex shrink-0 gap-1">
        {venueChip}
        {tagChip}
      </div>
      <span className="flex w-10 shrink-0 items-center gap-1 text-[11px] text-fg-subtle"><Highlighter size={12} />{highlightCount}</span>
      <Progress value={paper.progress} />
    </button>
  )
}

function DropCard(): ReactNode {
  return (
    <button
      type="button"
      onClick={() => void pickAndImport()}
      className="flex min-h-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-line text-fg-muted hover:border-accent hover:text-fg"
    >
      <span className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-muted">
        <Upload size={16} />
      </span>
      <span className="text-[13px] font-medium">Drop PDFs here</span>
      <span className="mt-1 text-[11px] text-fg-subtle">or click to browse · PDF</span>
    </button>
  )
}
