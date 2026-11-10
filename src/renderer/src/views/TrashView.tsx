import { type ReactNode } from 'react'
import { FileText, PenLine, RotateCcw, Trash2 } from 'lucide-react'
import { formatAuthors } from '@shared/library'
import { ProjectGlyph } from '@/lib/projectIcons'
import { timeAgo } from '@/lib/time'
import { useLibrary, useStore } from '@/state/store'
import { TopBar } from '@/components/TopBar'
import { Button } from '@/components/ui'

export function TrashView(): ReactNode {
  const library = useLibrary()
  const restorePaper = useStore((s) => s.restorePaper)
  const restoreProject = useStore((s) => s.restoreProject)
  const deletePaperForever = useStore((s) => s.deletePaperForever)
  const deleteProjectForever = useStore((s) => s.deleteProjectForever)
  const restoreDraft = useStore((s) => s.restoreDraft)
  const deleteDraftForever = useStore((s) => s.deleteDraftForever)
  const emptyTrash = useStore((s) => s.emptyTrash)
  const openDialog = useStore((s) => s.openDialog)

  const papers = library.papers.filter((p) => p.trashedAt !== null).sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0))
  const projects = library.projects.filter((p) => p.trashedAt !== null)
  const drafts = library.drafts.filter((d) => d.trashedAt !== null).sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0))
  const total = papers.length + projects.length + drafts.length
  const empty = total === 0

  const confirmDelete = (what: string, onConfirm: () => void, body = 'This cannot be undone. PDF files are removed from your library folder.'): void =>
    openDialog({ kind: 'confirm', title: `Delete ${what} forever?`, body, confirmLabel: 'Delete forever', onConfirm })

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col" data-testid="trash-view">
      <TopBar className="justify-end px-4">
        <Button size="sm" variant="danger" className="no-drag" disabled={empty} onClick={() => confirmDelete(`${total} item${total === 1 ? '' : 's'}`, emptyTrash, 'This cannot be undone. PDF files, draft images and compiled PDFs are removed from your library folder.')}>
          <Trash2 size={13} /> Empty trash
        </Button>
      </TopBar>
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[820px] px-12 pt-6 pb-16">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-fg-muted">
            <Trash2 size={22} />
          </div>
          <h1 className="page-title">Trash</h1>
          <p className="mt-2 text-[14px] text-fg-muted">Restore anything you removed, or delete it for good.</p>

          {empty && <p className="mt-10 rounded-lg border border-dashed border-line p-8 text-center text-[13px] text-fg-subtle">Trash is empty.</p>}

          {projects.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-2 text-[12px] font-semibold text-fg-muted">Projects</h2>
              {projects.map((project) => (
                <Row
                  key={project.id}
                  icon={<ProjectGlyph icon={project.icon} color={project.color} />}
                  title={project.name}
                  subtitle={`Removed ${timeAgo(project.trashedAt ?? 0)} · papers stay in your library`}
                  onRestore={() => restoreProject(project.id)}
                  onDelete={() => confirmDelete(`“${project.name}”`, () => deleteProjectForever(project.id))}
                />
              ))}
            </section>
          )}

          {drafts.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-2 text-[12px] font-semibold text-fg-muted">Drafts</h2>
              {drafts.map((draft) => (
                <Row
                  key={draft.id}
                  icon={<PenLine size={15} className="text-fg-subtle" />}
                  title={draft.title}
                  subtitle={`${draft.files.length} file${draft.files.length === 1 ? '' : 's'} · removed ${timeAgo(draft.trashedAt ?? 0)}`}
                  onRestore={() => restoreDraft(draft.id)}
                  onDelete={() => confirmDelete(`“${draft.title}”`, () => deleteDraftForever(draft.id), 'This cannot be undone. The draft, its images and its compiled PDF are removed from your library folder.')}
                />
              ))}
            </section>
          )}

          {papers.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-2 text-[12px] font-semibold text-fg-muted">Papers</h2>
              {papers.map((paper) => (
                <Row
                  key={paper.id}
                  icon={<FileText size={15} className="text-fg-subtle" />}
                  title={paper.title}
                  subtitle={`${formatAuthors(paper.authors)} · removed ${timeAgo(paper.trashedAt ?? 0)}`}
                  onRestore={() => restorePaper(paper.id)}
                  onDelete={() => confirmDelete(`“${paper.title}”`, () => deletePaperForever(paper.id))}
                />
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

function Row({ icon, title, subtitle, onRestore, onDelete }: { icon: ReactNode; title: string; subtitle: string; onRestore: () => void; onDelete: () => void }): ReactNode {
  return (
    <div className="flex items-center gap-3 border-b border-line px-2 py-2.5">
      <span className="flex w-5 shrink-0 justify-center">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium">{title}</div>
        <div className="truncate text-[12px] text-fg-muted">{subtitle}</div>
      </div>
      <Button size="sm" onClick={onRestore}>
        <RotateCcw size={13} /> Restore
      </Button>
      <Button size="sm" variant="danger" onClick={onDelete}>
        Delete forever
      </Button>
    </div>
  )
}
