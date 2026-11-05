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
  Trash2,
  Upload
} from 'lucide-react'
import { formatAuthors, liveProjectIds, liveProjects, queryPapers, statusCounts, type PaperFilter, type PaperQuery } from '@shared/library'
import type { Library, Paper, Project } from '@shared/schema'
import { ProjectGlyph } from '@/lib/projectIcons'
import { ContextMenu, type MenuAnchor, type MenuItem } from '@/components/Menu'
import { IconPicker } from '@/components/IconPicker'
import { PAPER_DRAG_TYPE } from '@/components/Sidebar'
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
        icon: project === undefined ? <BookOpen size={22} /> : <ProjectGlyph icon={project.icon} color={project.color} size={22} />,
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
  const liveIds = useMemo(() => liveProjectIds(library), [library])
  const scoped = useMemo(() => queryPapers(library.papers, { scope, filter: { kind: 'all' }, search: '', sort }, liveIds), [library.papers, scope, sort, liveIds])
  const papers = useMemo(() => queryPapers(library.papers, { scope, filter, search, sort }, liveIds), [library.papers, scope, filter, search, sort, liveIds])
  const project = scope.kind === 'project' ? library.projects.find((p) => p.id === scope.projectId) : undefined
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
          {project !== undefined ? (
            <ProjectHeading project={project} />
          ) : (
            <>
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft">{heading.icon}</div>
              <h1 className="text-[30px] leading-tight font-bold tracking-[-0.01em]">{heading.title}</h1>
              {heading.description !== '' && <p className="mt-2 text-[14px] text-fg-muted">{heading.description}</p>}
            </>
          )}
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

function ProjectHeading({ project }: { project: Project }): ReactNode {
  const updateProject = useStore((s) => s.updateProject)
  const [picker, setPicker] = useState<MenuAnchor | null>(null)
  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description)
  useEffect(() => {
    setName(project.name)
    setDescription(project.description)
  }, [project.id, project.name, project.description])

  const commitName = (): void => {
    const trimmed = name.trim()
    if (trimmed === '') setName(project.name)
    else if (trimmed !== project.name) updateProject(project.id, { name: trimmed })
  }

  return (
    <>
      <button
        type="button"
        aria-label="Change project icon"
        title="Change icon and color"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          setPicker({ x: box.left, y: box.bottom + 6 })
        }}
        className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft transition-shadow hover:ring-2 hover:ring-accent/40"
      >
        <ProjectGlyph icon={project.icon} color={project.color} size={22} />
      </button>
      <input
        aria-label="Project name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={commitName}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setName(project.name)
            e.currentTarget.blur()
          }
        }}
        className="-ml-1 w-full rounded-md bg-transparent px-1 text-[30px] leading-tight font-bold tracking-[-0.01em] outline-none hover:bg-hover/60 focus:bg-hover/60"
      />
      <input
        aria-label="Project description"
        value={description}
        placeholder="Add a description…"
        onChange={(e) => setDescription(e.target.value)}
        onBlur={() => description !== project.description && updateProject(project.id, { description: description.trim() })}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="-ml-1 mt-1 w-full rounded-md bg-transparent px-1 text-[14px] text-fg-muted outline-none placeholder:text-fg-subtle hover:bg-hover/60 focus:bg-hover/60"
      />
      {picker !== null && <IconPicker project={project} anchor={picker} onClose={() => setPicker(null)} />}
    </>
  )
}

function usePaperMenu(paper: Paper): { open: (anchor: MenuAnchor) => void; menu: ReactNode; dragProps: React.HTMLAttributes<HTMLElement> & { draggable: boolean } } {
  const library = useLibrary()
  const route = useStore((s) => s.route)
  const openPaper = useStore((s) => s.openPaper)
  const updatePaper = useStore((s) => s.updatePaper)
  const movePaperToProject = useStore((s) => s.movePaperToProject)
  const trashPaper = useStore((s) => s.trashPaper)
  const notify = useStore((s) => s.notify)
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null)
  const currentProject = route.kind === 'library' && route.scope.kind === 'project' ? route.scope.projectId : null

  const items: MenuItem[] = [
    { kind: 'item', label: 'Open', icon: <FileText size={13} />, onSelect: () => openPaper(paper.id) },
    { kind: 'item', label: paper.starred ? 'Remove star' : 'Star', icon: <Star size={13} />, onSelect: () => updatePaper(paper.id, { starred: !paper.starred }) },
    { kind: 'separator' },
    ...liveProjects(library)
      .filter((p) => !paper.projectIds.includes(p.id))
      .map((p): MenuItem => ({ kind: 'item', label: `Add to ${p.name}`, icon: <ProjectGlyph icon={p.icon} color={p.color} size={13} />, onSelect: () => movePaperToProject(paper.id, p.id) })),
    ...(currentProject !== null
      ? [{ kind: 'item', label: 'Remove from this project', icon: <Folder size={13} />, onSelect: () => updatePaper(paper.id, { projectIds: paper.projectIds.filter((id) => id !== currentProject) }) } satisfies MenuItem]
      : []),
    { kind: 'separator' },
    {
      kind: 'item',
      label: 'Move to trash',
      icon: <Trash2 size={13} />,
      danger: true,
      onSelect: () => {
        trashPaper(paper.id)
        notify(`Moved “${paper.title}” to trash`)
      }
    }
  ]

  return {
    open: setAnchor,
    menu: anchor === null ? null : <ContextMenu anchor={anchor} items={items} onClose={() => setAnchor(null)} />,
    dragProps: {
      draggable: true,
      onDragStart: (e) => {
        e.dataTransfer.setData(PAPER_DRAG_TYPE, paper.id)
        e.dataTransfer.effectAllowed = 'copy'
      },
      onContextMenu: (e) => {
        e.preventDefault()
        setAnchor({ x: e.clientX, y: e.clientY })
      }
    }
  }
}

function PaperCard({ paper }: { paper: Paper }): ReactNode {
  const openPaper = useStore((s) => s.openPaper)
  const { highlightCount, noteCount, venueChip, tagChip } = usePaperMeta(paper)
  const { open, menu, dragProps } = usePaperMenu(paper)
  return (
    <div className="group relative" {...dragProps}>
    <button
      type="button"
      onClick={() => openPaper(paper.id)}
      className="flex h-full w-full flex-col overflow-hidden rounded-lg border border-line bg-surface text-left transition-shadow hover:shadow-[0_4px_16px_rgb(0_0_0/0.08)]"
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
    {menu}
    <button
      type="button"
      aria-label={`Options for ${paper.title}`}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect()
        open({ x: box.left, y: box.bottom + 4 })
      }}
      className="absolute top-2 right-2 z-10 flex h-6 w-6 items-center justify-center rounded-md border border-line bg-surface text-fg-muted opacity-0 shadow-sm group-hover:opacity-100 hover:text-fg focus-visible:opacity-100"
    >
      <MoreHorizontal size={14} />
    </button>
    </div>
  )
}

function PaperRow({ paper }: { paper: Paper }): ReactNode {
  const openPaper = useStore((s) => s.openPaper)
  const { highlightCount, venueChip, tagChip } = usePaperMeta(paper)
  const { menu, dragProps } = usePaperMenu(paper)
  return (
    <>
    {menu}
    <button type="button" {...dragProps} onClick={() => openPaper(paper.id)} className="flex w-full items-center gap-4 border-b border-line px-2 py-2.5 text-left hover:bg-hover/60">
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
    </>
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
