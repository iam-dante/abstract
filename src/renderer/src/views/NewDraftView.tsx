import { useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { CheckCircle2, FileText, MoreHorizontal, PenLine, Plus, Trash2 } from 'lucide-react'
import { liveDrafts } from '@shared/library'
import type { Draft, ProjectId } from '@shared/schema'
import { ContextMenu, type MenuAnchor } from '@/components/Menu'
import { TEMPLATES, TEMPLATE_IDS, type TemplateId } from '@/lib/templates'
import { timeAgo } from '@/lib/time'
import { useLibrary, useStore } from '@/state/store'
import { TopBar } from '@/components/TopBar'
import { Button, inputClass } from '@/components/ui'

function TemplatePreview({ id }: { id: TemplateId }): ReactNode {
  const twoColumn = id === 'ieee' || id === 'acl'
  const slides = id === 'slides'
  return (
    <div className="flex h-[110px] items-end justify-center overflow-hidden bg-muted px-6 pt-4">
      <div className={clsx('flex h-full flex-col gap-1 rounded-t-sm bg-white p-2.5 shadow-[0_0_0_1px_rgb(0_0_0/0.06)] dark:bg-[#ddd]', slides ? 'w-[150px]' : 'w-[100px]')}>
        <div className="mx-auto h-1.5 w-2/3 rounded bg-neutral-400" />
        {id !== 'blank' && <div className="mx-auto mb-1 h-1 w-1/3 rounded bg-neutral-300" />}
        {twoColumn ? (
          <div className="flex gap-1.5">
            {[0, 1].map((c) => (
              <div key={c} className="flex-1 space-y-1">
                {[100, 90, 100, 70].map((w, i) => (
                  <div key={i} className="h-0.5 rounded bg-neutral-200" style={{ width: `${w}%` }} />
                ))}
              </div>
            ))}
          </div>
        ) : (
          [100, 95, 85, 100].map((w, i) => <div key={i} className="h-0.5 rounded bg-neutral-200" style={{ width: `${w}%` }} />)
        )}
        {id === 'literature' && <div className="mt-1 grid grid-cols-3 gap-0.5">{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-1.5 rounded-sm bg-blue-100" />)}</div>}
      </div>
    </div>
  )
}

export function NewDraftView(): ReactNode {
  const library = useLibrary()
  const navigate = useStore((s) => s.navigate)
  const createDraft = useStore((s) => s.createDraft)
  const drafts = liveDrafts(library)
  const [template, setTemplate] = useState<TemplateId>(drafts.length === 0 ? 'tutorial' : 'blank')
  const [title, setTitle] = useState(drafts.length === 0 ? 'My first paper' : 'Untitled draft')
  const [projectId, setProjectId] = useState<ProjectId | null>(library.projects[0]?.id ?? null)

  const create = (): void => {
    const id = createDraft({ title: title.trim() || 'Untitled draft', template, projectId })
    navigate({ kind: 'draft', draftId: id })
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <TopBar />
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1080px] px-12 pt-10 pb-12">
          <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent shadow-[inset_0_0_0_1px_var(--ring)]">
            <PenLine size={22} />
          </div>
          <h1 className="page-title">Drafts</h1>
          <p className="mt-2 text-[14px] text-fg-muted">Write a paper, thesis chapter or slides in LaTeX. Cite anything in your library as you go.</p>

          {drafts.length > 0 && (
            <>
              <h2 className="eyebrow mt-10 mb-3">Your drafts</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
                {drafts.map((d) => (
                  <DraftCard key={d.id} draft={d} />
                ))}
              </div>
            </>
          )}

          <h2 className="eyebrow mt-10 mb-3">Start from a template</h2>
          <div className="grid grid-cols-4 gap-3">
            {TEMPLATE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setTemplate(id)}
                aria-pressed={template === id}
                className={clsx('lift relative overflow-hidden rounded-xl bg-surface text-left', template === id ? 'shadow-[0_0_0_2px_var(--accent),0_0_0_6px_color-mix(in_srgb,var(--accent)_16%,transparent)]' : 'shadow-xs')}
              >
                <TemplatePreview id={id} />
                <div className="border-t border-line bg-surface px-3 py-2.5">
                  <div className="flex items-center gap-1.5 text-[13px] font-medium">
                    {TEMPLATES[id].name}
                    {id === 'tutorial' && <span className="rounded bg-accent-soft px-1.5 py-px text-[10px] font-semibold text-accent">Start here</span>}
                  </div>
                  <div className="text-[11px] text-fg-subtle">{TEMPLATES[id].description}</div>
                </div>
                {template === id && <CheckCircle2 size={16} className="absolute top-2 right-2 fill-accent text-white" />}
              </button>
            ))}
          </div>
        </div>
      </div>
      <footer className="frosted flex shrink-0 items-end gap-3 border-t border-line px-12 py-3">
        <label className="flex w-72 flex-col gap-1">
          <span className="text-[11px] font-medium text-fg-muted">Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} className={inputClass} aria-label="Draft title" />
        </label>
        <label className="flex w-60 flex-col gap-1">
          <span className="text-[11px] font-medium text-fg-muted">Project</span>
          <select value={projectId ?? ''} onChange={(e) => setProjectId(library.projects.find((p) => p.id === e.target.value)?.id ?? null)} className={inputClass}>
            <option value="">No project</option>
            {library.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <span className="flex-1" />
        <Button variant="primary" onClick={create}>
          <Plus size={14} /> Create draft
        </Button>
      </footer>
    </div>
  )
}

function DraftCard({ draft }: { draft: Draft }): ReactNode {
  const navigate = useStore((s) => s.navigate)
  const trashDraft = useStore((s) => s.trashDraft)
  const notify = useStore((s) => s.notify)
  const [menu, setMenu] = useState<MenuAnchor | null>(null)
  const open = (): void => navigate({ kind: 'draft', draftId: draft.id })
  const trash = (): void => {
    trashDraft(draft.id)
    notify(`Moved “${draft.title}” to trash`)
  }
  return (
    <div
      className="group relative"
      data-testid="draft-card"
      onContextMenu={(e) => {
        e.preventDefault()
        setMenu({ x: e.clientX, y: e.clientY })
      }}
    >
      <button type="button" onClick={open} className="lift flex w-full items-center gap-3 rounded-xl bg-surface p-3.5 pr-10 text-left shadow-xs">
        <FileText size={18} className="shrink-0 text-accent" />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-medium">{draft.title}</span>
          <span className="block text-[11px] text-fg-subtle">
            {draft.files.length} files · edited {timeAgo(draft.updatedAt)}
          </span>
        </span>
      </button>
      <button
        type="button"
        aria-label={`Options for ${draft.title}`}
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          setMenu({ x: box.left, y: box.bottom + 4 })
        }}
        className="absolute top-1/2 right-2.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-fg-muted opacity-0 transition-opacity group-hover:opacity-100 hover:bg-hover hover:text-fg focus-visible:opacity-100"
      >
        <MoreHorizontal size={14} />
      </button>
      {menu !== null && (
        <ContextMenu
          anchor={menu}
          onClose={() => setMenu(null)}
          items={[
            { kind: 'item', label: 'Open', icon: <FileText size={13} />, onSelect: open },
            { kind: 'separator' },
            { kind: 'item', label: 'Move to trash', icon: <Trash2 size={13} />, danger: true, onSelect: trash }
          ]}
        />
      )}
    </div>
  )
}
