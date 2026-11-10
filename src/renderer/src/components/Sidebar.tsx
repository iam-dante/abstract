import { useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { CircleHelp, Clock, Cloud, HardDrive, Hash, Highlighter, Inbox, MoreHorizontal, Network, Palette, PenLine, Plus, Search, Settings as SettingsIcon, SquarePen, Star, TextCursorInput, Trash2 } from 'lucide-react'
import { liveDrafts, livePapers, liveProjectIds, liveProjects } from '@shared/library'
import { PaperId, SWATCHES, type Project, type Swatch } from '@shared/schema'
import { SWATCH_HEX } from '@/lib/colors'
import { ProjectGlyph } from '@/lib/projectIcons'
import { useLibrary, useStore, type Route } from '@/state/store'
import { TopBar } from '@/components/TopBar'
import { ContextMenu, type MenuAnchor } from './Menu'
import { IconPicker } from './IconPicker'
import { Kbd } from './ui'

export const PAPER_DRAG_TYPE = 'application/x-abstract-paper'
const PROJECT_DRAG_TYPE = 'application/x-abstract-project'

function Item({
  icon,
  label,
  count,
  active,
  onClick,
  trailing
}: {
  icon: ReactNode
  label: string
  count?: number | string
  active?: boolean
  onClick: () => void
  trailing?: ReactNode
}): ReactNode {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'flex h-[30px] w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13px] transition-[background-color,color,box-shadow] duration-150',
        active === true ? 'bg-surface font-medium text-fg shadow-xs' : 'text-fg-muted hover:bg-hover hover:text-fg'
      )}
    >
      <span className={clsx('flex w-4 shrink-0 justify-center', active === true ? 'text-fg' : 'text-fg-subtle')}>{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
      {count !== undefined && <span className="text-[11px] text-fg-subtle tabular-nums">{count}</span>}
    </button>
  )
}

function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }): ReactNode {
  return (
    <div className="mt-5 mb-1 flex h-6 items-center justify-between px-2 text-[12px] font-[480] text-fg-subtle">
      <span>{children}</span>
      {action}
    </div>
  )
}

const isScope = (route: Route, kind: string, id?: string): boolean => {
  if (route.kind !== 'library') return false
  const scope = route.scope
  if (scope.kind !== kind) return false
  if (scope.kind === 'project') return scope.projectId === id
  if (scope.kind === 'tag') return scope.tagId === id
  return true
}

type ProjectUi = { kind: 'none' } | { kind: 'menu'; project: Project; anchor: MenuAnchor } | { kind: 'icon'; project: Project; anchor: MenuAnchor } | { kind: 'rename'; projectId: Project['id'] }

export function Sidebar(): ReactNode {
  const library = useLibrary()
  const route = useStore((s) => s.route)
  const navigate = useStore((s) => s.navigate)
  const openDialog = useStore((s) => s.openDialog)
  const addProject = useStore((s) => s.addProject)
  const updateProject = useStore((s) => s.updateProject)
  const reorderProject = useStore((s) => s.reorderProject)
  const trashProject = useStore((s) => s.trashProject)
  const movePaperToProject = useStore((s) => s.movePaperToProject)
  const notify = useStore((s) => s.notify)
  const saveState = useStore((s) => s.saveState)
  const [creating, setCreating] = useState(false)
  const [projectUi, setProjectUi] = useState<ProjectUi>({ kind: 'none' })
  const [dropTarget, setDropTarget] = useState<string | null>(null)

  const papers = livePapers(library)
  const projects = liveProjects(library)
  const liveIds = liveProjectIds(library)
  const trashCount = library.papers.filter((p) => p.trashedAt !== null).length + library.projects.filter((p) => p.trashedAt !== null).length + library.drafts.filter((d) => d.trashedAt !== null).length
  const countFor = (pred: (p: (typeof papers)[number]) => boolean): number => papers.filter(pred).length
  const storage = library.settings.storage

  const openProjectMenu = (project: Project, anchor: MenuAnchor): void => setProjectUi({ kind: 'menu', project, anchor })

  const onProjectDrop = (project: Project, e: React.DragEvent): void => {
    e.preventDefault()
    setDropTarget(null)
    const movingProject = e.dataTransfer.getData(PROJECT_DRAG_TYPE)
    if (movingProject !== '') {
      const moving = library.projects.find((p) => p.id === movingProject)
      if (moving !== undefined) reorderProject(moving.id, project.id)
      return
    }
    const paperId = PaperId.safeParse(e.dataTransfer.getData(PAPER_DRAG_TYPE))
    if (paperId.success) {
      movePaperToProject(paperId.data, project.id)
      notify(`Added to ${project.name}`)
    }
  }

  return (
    <aside className="flex h-full w-[236px] shrink-0 flex-col border-r border-line bg-sidebar">
      <TopBar className="justify-end border-b-transparent pr-2.5">
        <button type="button" aria-label="New draft" title="New draft" className="press no-drag rounded-md p-1.5 text-fg-muted transition-colors hover:bg-hover hover:text-fg" onClick={() => navigate({ kind: 'newDraft' })}>
          <SquarePen size={15} />
        </button>
      </TopBar>

      <nav className="scroll-thin flex-1 space-y-px overflow-y-auto px-2.5 pt-1 pb-3">
        <Item icon={<Search size={15} />} label="Search" onClick={() => openDialog({ kind: 'search' })} trailing={<Kbd>⌘K</Kbd>} />
        <Item icon={<Inbox size={15} />} label="Inbox" count={countFor((p) => !p.projectIds.some((id) => liveIds.has(id))) || undefined} active={isScope(route, 'inbox')} onClick={() => navigate({ kind: 'library', scope: { kind: 'inbox' } })} />
        <Item icon={<Clock size={15} />} label="Recently read" active={isScope(route, 'recent')} onClick={() => navigate({ kind: 'library', scope: { kind: 'recent' } })} />
        <Item icon={<Star size={15} />} label="Starred" active={isScope(route, 'starred')} onClick={() => navigate({ kind: 'library', scope: { kind: 'starred' } })} />
        <Item icon={<Highlighter size={15} />} label="All highlights" count={library.highlights.length} active={route.kind === 'highlights'} onClick={() => navigate({ kind: 'highlights' })} />
        <Item icon={<Network size={15} />} label="Knowledge graph" active={route.kind === 'graph'} onClick={() => navigate({ kind: 'graph' })} />
        <Item icon={<PenLine size={15} />} label="Drafts" count={liveDrafts(library).length} active={route.kind === 'newDraft' || route.kind === 'draft'} onClick={() => navigate({ kind: 'newDraft' })} />

        <SectionLabel
          action={
            <button type="button" aria-label="New project" title="New project" className="press rounded-md p-1 transition-colors hover:bg-hover hover:text-fg" onClick={() => setCreating(true)}>
              <Plus size={13} />
            </button>
          }
        >
          Projects
        </SectionLabel>
        {projects.map((project) => {
          const active = isScope(route, 'project', project.id)
          if (projectUi.kind === 'rename' && projectUi.projectId === project.id) {
            return (
              <RenameInput
                key={project.id}
                initial={project.name}
                onDone={(name) => {
                  if (name !== null && name.trim() !== '') updateProject(project.id, { name: name.trim() })
                  setProjectUi({ kind: 'none' })
                }}
              />
            )
          }
          return (
            <div
              key={project.id}
              draggable
              data-testid={`project-${project.name}`}
              onDragStart={(e) => {
                e.dataTransfer.setData(PROJECT_DRAG_TYPE, project.id)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes(PROJECT_DRAG_TYPE) || e.dataTransfer.types.includes(PAPER_DRAG_TYPE)) {
                  e.preventDefault()
                  setDropTarget(project.id)
                }
              }}
              onDragLeave={() => setDropTarget((t) => (t === project.id ? null : t))}
              onDrop={(e) => onProjectDrop(project, e)}
              onContextMenu={(e) => {
                e.preventDefault()
                openProjectMenu(project, { x: e.clientX, y: e.clientY })
              }}
              className={clsx('group relative rounded-lg transition-shadow', dropTarget === project.id && 'ring-2 ring-accent/60')}
            >
              <Item
                icon={<ProjectGlyph icon={project.icon} color={project.color} />}
                label={project.name}
                count={countFor((p) => p.projectIds.includes(project.id))}
                active={active}
                onClick={() => navigate({ kind: 'library', scope: { kind: 'project', projectId: project.id } })}
              />
              <button
                type="button"
                aria-label={`Options for ${project.name}`}
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect()
                  openProjectMenu(project, { x: box.left, y: box.bottom + 4 })
                }}
                className="absolute top-1/2 right-1 flex h-[22px] w-[22px] -translate-y-1/2 items-center justify-center rounded-md bg-sidebar text-fg-muted opacity-0 transition-opacity group-hover:opacity-100 hover:text-fg focus-visible:opacity-100"
              >
                <MoreHorizontal size={13} />
              </button>
            </div>
          )
        })}
        {creating && <RenameInput initial="" placeholder="Project name" onDone={createProject} />}

        <SectionLabel>Tags</SectionLabel>
        {library.tags.map((tag) => (
          <Item
            key={tag.id}
            icon={<Hash size={15} style={{ color: SWATCH_HEX[tag.color] }} />}
            label={tag.name}
            count={countFor((p) => p.tagIds.includes(tag.id))}
            active={isScope(route, 'tag', tag.id)}
            onClick={() => navigate({ kind: 'library', scope: { kind: 'tag', tagId: tag.id } })}
          />
        ))}
      </nav>

      <div className="space-y-px border-t border-line px-2.5 py-2.5">
        <Item icon={<CircleHelp size={15} />} label="Guide" onClick={() => openDialog({ kind: 'guide' })} />
        <Item icon={<SettingsIcon size={15} />} label="Settings" onClick={() => openDialog({ kind: 'settings', section: 'appearance' })} />
        <Item icon={<Trash2 size={15} />} label="Trash" count={trashCount || undefined} active={route.kind === 'trash'} onClick={() => navigate({ kind: 'trash' })} />
        <button
          type="button"
          onClick={() => openDialog({ kind: 'settings', section: 'storage' })}
          className="mt-1.5 flex w-full items-center gap-1.5 px-2 text-[11px] text-fg-subtle transition-colors hover:text-fg-muted"
        >
          <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', saveState === 'error' ? 'bg-red-500' : saveState === 'saving' ? 'animate-pulse bg-amber-400' : 'bg-emerald-500')} />
          {storage.kind === 'drive' ? <Cloud size={12} /> : <HardDrive size={12} />}
          <span className="truncate">
            {saveState === 'error' ? 'Save failed — retrying on next change' : storage.kind === 'drive' ? `Google Drive · ${storage.account}` : `Saved on this computer${saveState === 'saving' ? ' · saving…' : ''}`}
          </span>
        </button>
      </div>

      {projectUi.kind === 'menu' && (
        <ContextMenu
          anchor={projectUi.anchor}
          onClose={() => setProjectUi((ui) => (ui.kind === 'menu' ? { kind: 'none' } : ui))}
          items={[
            { kind: 'item', label: 'Open', icon: <ProjectGlyph icon={projectUi.project.icon} color={projectUi.project.color} size={13} />, onSelect: () => navigate({ kind: 'library', scope: { kind: 'project', projectId: projectUi.project.id } }) },
            { kind: 'item', label: 'Rename', icon: <TextCursorInput size={13} />, onSelect: () => setProjectUi({ kind: 'rename', projectId: projectUi.project.id }) },
            { kind: 'item', label: 'Change icon and color', icon: <Palette size={13} />, onSelect: () => setProjectUi({ kind: 'icon', project: projectUi.project, anchor: projectUi.anchor }) },
            { kind: 'separator' },
            {
              kind: 'item',
              label: 'Move to trash',
              icon: <Trash2 size={13} />,
              danger: true,
              onSelect: () => {
                trashProject(projectUi.project.id)
                notify(`Moved “${projectUi.project.name}” to trash. Its papers stay in your library.`)
              }
            }
          ]}
        />
      )}
      {projectUi.kind === 'icon' && <IconPicker project={library.projects.find((p) => p.id === projectUi.project.id) ?? projectUi.project} anchor={projectUi.anchor} onClose={() => setProjectUi({ kind: 'none' })} />}
    </aside>
  )

  function createProject(name: string | null): void {
    setCreating(false)
    const trimmed = name?.trim() ?? ''
    if (trimmed === '') return
    const color: Swatch = SWATCHES[library.projects.length % SWATCHES.length] ?? 'blue'
    navigate({ kind: 'library', scope: { kind: 'project', projectId: addProject(trimmed, color) } })
  }
}

function RenameInput({ initial, placeholder, onDone }: { initial: string; placeholder?: string; onDone: (value: string | null) => void }): ReactNode {
  const [value, setValue] = useState(initial)
  return (
    <input
      autoFocus
      value={value}
      placeholder={placeholder}
      aria-label={placeholder ?? 'Project name'}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => onDone(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onDone(value)
        if (e.key === 'Escape') onDone(null)
      }}
      className="my-0.5 h-[30px] w-full rounded-lg bg-surface px-2 text-[13px] shadow-[0_0_0_1px_var(--accent),0_0_0_4px_color-mix(in_srgb,var(--accent)_18%,transparent)] outline-none"
    />
  )
}
