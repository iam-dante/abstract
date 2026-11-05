import { useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { CheckCircle2, FileText, PenLine, Plus } from 'lucide-react'
import type { ProjectId } from '@shared/schema'
import { TEMPLATES, TEMPLATE_IDS, type TemplateId } from '@/lib/templates'
import { timeAgo } from '@/lib/time'
import { useLibrary, useStore } from '@/state/store'
import { TopBar } from '@/components/TopBar'
import { Button, inputClass } from '@/components/ui'

function TemplatePreview({ id }: { id: TemplateId }): ReactNode {
  const twoColumn = id === 'ieee' || id === 'acl'
  const slides = id === 'slides'
  return (
    <div className="flex h-[110px] items-end justify-center overflow-hidden rounded-t-lg bg-muted px-6 pt-4">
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
  const [template, setTemplate] = useState<TemplateId>(library.drafts.length === 0 ? 'tutorial' : 'blank')
  const [title, setTitle] = useState(library.drafts.length === 0 ? 'My first paper' : 'Untitled draft')
  const [projectId, setProjectId] = useState<ProjectId | null>(library.projects[0]?.id ?? null)

  const create = (): void => {
    const id = createDraft({ title: title.trim() || 'Untitled draft', template, projectId })
    navigate({ kind: 'draft', draftId: id })
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <TopBar />
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1080px] px-12 pt-6 pb-10">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <PenLine size={22} />
          </div>
          <h1 className="text-[30px] font-bold tracking-[-0.01em]">Drafts</h1>
          <p className="mt-2 text-[14px] text-fg-muted">Write a paper, thesis chapter or slides in LaTeX. Cite anything in your library as you go.</p>

          {library.drafts.length > 0 && (
            <>
              <h2 className="mt-8 mb-3 text-[13px] font-semibold">Your drafts</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
                {library.drafts.map((d) => (
                  <button key={d.id} type="button" onClick={() => navigate({ kind: 'draft', draftId: d.id })} className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left hover:border-accent">
                    <FileText size={18} className="shrink-0 text-accent" />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium">{d.title}</span>
                      <span className="block text-[11px] text-fg-subtle">
                        {d.files.length} files · edited {timeAgo(d.updatedAt)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          <h2 className="mt-8 mb-3 text-[13px] font-semibold">Start from a template</h2>
          <div className="grid grid-cols-4 gap-3">
            {TEMPLATE_IDS.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setTemplate(id)}
                aria-pressed={template === id}
                className={clsx('relative overflow-hidden rounded-lg border text-left', template === id ? 'border-accent ring-2 ring-accent/25' : 'border-line hover:border-fg-subtle')}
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
      <footer className="flex shrink-0 items-end gap-3 border-t border-line bg-sidebar/60 px-12 py-3">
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
