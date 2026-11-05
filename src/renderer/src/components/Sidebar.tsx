import { useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import {
  ChevronDown,
  Clock,
  Folder,
  Hash,
  Highlighter,
  Inbox,
  Network,
  PenLine,
  Plus,
  Search,
  Settings as SettingsIcon,
  SquarePen,
  Star,
  Trash2,
  Cloud,
  HardDrive
} from 'lucide-react'
import type { Swatch } from '@shared/schema'
import { SWATCHES } from '@shared/schema'
import { SWATCH_HEX } from '@/lib/colors'
import { useLibrary, useStore, type Route } from '@/state/store'
import { Kbd } from './ui'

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
        'flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors',
        active === true ? 'bg-hover font-medium text-fg' : 'text-fg-muted hover:bg-hover/70 hover:text-fg'
      )}
    >
      <span className="flex w-4 shrink-0 justify-center">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
      {count !== undefined && <span className="text-[11px] text-fg-subtle tabular-nums">{count}</span>}
    </button>
  )
}

function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }): ReactNode {
  return (
    <div className="mt-4 mb-1 flex h-6 items-center justify-between px-2 text-[11px] font-medium text-fg-subtle">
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

export function Sidebar(): ReactNode {
  const library = useLibrary()
  const route = useStore((s) => s.route)
  const navigate = useStore((s) => s.navigate)
  const openDialog = useStore((s) => s.openDialog)
  const addProject = useStore((s) => s.addProject)
  const saveState = useStore((s) => s.saveState)
  const [newProject, setNewProject] = useState<string | null>(null)

  const countFor = (pred: (p: (typeof library.papers)[number]) => boolean): number => library.papers.filter(pred).length
  const storage = library.settings.storage

  const commitProject = (): void => {
    const name = newProject?.trim() ?? ''
    if (name !== '') {
      const color: Swatch = SWATCHES[library.projects.length % SWATCHES.length] ?? 'blue'
      const id = addProject(name, color)
      navigate({ kind: 'library', scope: { kind: 'project', projectId: id } })
    }
    setNewProject(null)
  }

  return (
    <aside className="flex h-full w-[232px] shrink-0 flex-col border-r border-line bg-sidebar">
      <div className={clsx('drag flex h-[52px] shrink-0 items-end px-3 pb-1', window.pyra.platform === 'darwin' && 'pl-3')}>
        <div className="flex w-full items-center justify-between">
          <div className="no-drag flex items-center gap-2 rounded-md px-1 py-1">
            <span className="flex h-5 w-5 items-center justify-center rounded-[5px] bg-accent text-[11px] font-bold text-white">P</span>
            <span className="text-[13px] font-semibold">Pyra</span>
            <ChevronDown size={13} className="text-fg-subtle" />
          </div>
          <button type="button" aria-label="New draft" title="New draft" className="no-drag rounded-md p-1 text-fg-muted hover:bg-hover" onClick={() => navigate({ kind: 'newDraft' })}>
            <SquarePen size={15} />
          </button>
        </div>
      </div>

      <nav className="scroll-thin flex-1 overflow-y-auto px-2 pt-2 pb-3">
        <Item icon={<Search size={15} />} label="Search" onClick={() => openDialog({ kind: 'search' })} trailing={<Kbd>⌘K</Kbd>} />
        <Item icon={<Inbox size={15} />} label="Inbox" count={countFor((p) => p.projectIds.length === 0) || undefined} active={isScope(route, 'inbox')} onClick={() => navigate({ kind: 'library', scope: { kind: 'inbox' } })} />
        <Item icon={<Clock size={15} />} label="Recently read" active={isScope(route, 'recent')} onClick={() => navigate({ kind: 'library', scope: { kind: 'recent' } })} />
        <Item icon={<Star size={15} />} label="Starred" active={isScope(route, 'starred')} onClick={() => navigate({ kind: 'library', scope: { kind: 'starred' } })} />
        <Item icon={<Highlighter size={15} />} label="All highlights" count={library.highlights.length} active={route.kind === 'highlights'} onClick={() => navigate({ kind: 'highlights' })} />
        <Item icon={<Network size={15} />} label="Knowledge graph" active={route.kind === 'graph'} onClick={() => navigate({ kind: 'graph' })} />
        <Item icon={<PenLine size={15} />} label="Drafts" count={library.drafts.length} active={route.kind === 'newDraft' || route.kind === 'draft'} onClick={() => navigate({ kind: 'newDraft' })} />

        <SectionLabel
          action={
            <button type="button" aria-label="New project" className="rounded p-0.5 hover:bg-hover" onClick={() => setNewProject('')}>
              <Plus size={13} />
            </button>
          }
        >
          Projects
        </SectionLabel>
        {library.projects.map((project) => (
          <Item
            key={project.id}
            icon={<Folder size={15} style={{ color: SWATCH_HEX[project.color] }} />}
            label={project.name}
            count={countFor((p) => p.projectIds.includes(project.id))}
            active={isScope(route, 'project', project.id)}
            onClick={() => navigate({ kind: 'library', scope: { kind: 'project', projectId: project.id } })}
          />
        ))}
        {newProject !== null && (
          <input
            autoFocus
            value={newProject}
            placeholder="Project name"
            onChange={(e) => setNewProject(e.target.value)}
            onBlur={commitProject}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitProject()
              if (e.key === 'Escape') setNewProject(null)
            }}
            className="mt-1 h-7 w-full rounded-md border border-accent bg-surface px-2 text-[13px] outline-none"
          />
        )}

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

      <div className="border-t border-line px-2 py-2">
        <Item icon={<SettingsIcon size={15} />} label="Settings" onClick={() => openDialog({ kind: 'settings', section: 'appearance' })} />
        <Item icon={<Trash2 size={15} />} label="Trash" onClick={() => useStore.getState().notify('Trash is empty. Deleted papers are removed immediately.')} />
        <button
          type="button"
          onClick={() => openDialog({ kind: 'settings', section: 'storage' })}
          className="mt-1 flex w-full items-center gap-1.5 px-2 text-[11px] text-fg-subtle hover:text-fg-muted"
        >
          {storage.kind === 'drive' ? <Cloud size={12} /> : <HardDrive size={12} />}
          <span className="truncate">
            {saveState === 'error' ? 'Save failed — retrying on next change' : storage.kind === 'drive' ? `Google Drive · ${saveState === 'saving' ? 'syncing…' : 'just now'}` : `Saved on this computer${saveState === 'saving' ? ' · saving…' : ''}`}
          </span>
        </button>
      </div>
    </aside>
  )
}
