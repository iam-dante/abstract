import { useState, type ReactNode } from 'react'
import { Check, FileText, Upload } from 'lucide-react'
import type { ImportedPdf, ProjectId, TagId } from '@shared/schema'
import { importDroppedFiles, pickAndImport } from '@/lib/importPdfs'
import { useLibrary, useStore } from '@/state/store'
import { Button, Chip, Field, Modal, ModalHeader, inputClass } from './ui'

export function AddPapersDialog({ files: initial }: { files: ImportedPdf[] }): ReactNode {
  const library = useLibrary()
  const route = useStore((s) => s.route)
  const close = useStore((s) => s.closeDialog)
  const addPapers = useStore((s) => s.addPapers)
  const notify = useStore((s) => s.notify)
  const navigate = useStore((s) => s.navigate)

  const defaultProject = route.kind === 'library' && route.scope.kind === 'project' ? route.scope.projectId : (library.projects[0]?.id ?? null)
  const [files, setFiles] = useState(initial.map((f) => ({ ...f, include: true })))
  const [projectId, setProjectId] = useState<ProjectId | null>(defaultProject)
  const [tagIds, setTagIds] = useState<TagId[]>([])

  const chosen = files.filter((f) => f.include)

  const submit = (): void => {
    addPapers(chosen, projectId, tagIds)
    close()
    notify(`Added ${chosen.length} paper${chosen.length === 1 ? '' : 's'}`)
    if (projectId !== null) navigate({ kind: 'library', scope: { kind: 'project', projectId } })
    else navigate({ kind: 'library', scope: { kind: 'inbox' } })
  }

  return (
    <Modal onClose={close} width={560} labelledBy="add-papers-title">
      <ModalHeader id="add-papers-title" title="Add papers" subtitle="Files are copied into your library. Nothing leaves this computer." onClose={close} />
      <div className="px-5 pb-4">
        <button
          type="button"
          onClick={() => void pickAndImport()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            void importDroppedFiles([...e.dataTransfer.files])
          }}
          className="flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-accent/50 bg-accent-soft/50 py-5 text-[13px]"
        >
          <Upload size={16} className="mb-1.5 text-accent" />
          <span className="font-medium">
            Drop PDFs or <span className="text-accent">browse</span>
          </span>
        </button>

        <ul className="mt-3 max-h-[220px] space-y-1.5 overflow-y-auto">
          {files.map((file, i) => (
            <li key={file.pdfFile} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
              <span className="flex h-8 w-7 shrink-0 items-center justify-center rounded bg-red-500/10 text-red-500">
                <FileText size={14} />
              </span>
              <div className="min-w-0 flex-1">
                <input
                  value={file.title}
                  aria-label="Paper title"
                  onChange={(e) => setFiles((fs) => fs.map((f, j) => (j === i ? { ...f, title: e.target.value } : f)))}
                  className="w-full truncate bg-transparent text-[13px] font-medium outline-none"
                />
                <div className="truncate text-[11px] text-fg-subtle">
                  {file.authors.length > 0 ? file.authors.join(', ') : 'No author metadata'} · {file.pageCount} pages{file.year !== null ? ` · ${file.year}` : ''}
                </div>
              </div>
              <button
                type="button"
                role="checkbox"
                aria-checked={file.include}
                aria-label={`Include ${file.title}`}
                onClick={() => setFiles((fs) => fs.map((f, j) => (j === i ? { ...f, include: !f.include } : f)))}
                className={`flex h-5 w-5 items-center justify-center rounded-full border ${file.include ? 'border-green-500 bg-green-500 text-white' : 'border-line'}`}
              >
                {file.include && <Check size={12} />}
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Field label="Project">
            <select className={inputClass} value={projectId ?? ''} onChange={(e) => setProjectId(library.projects.find((p) => p.id === e.target.value)?.id ?? null)}>
              <option value="">Inbox (no project)</option>
              {library.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tags">
            <div className="flex min-h-8 flex-wrap items-center gap-1 rounded-md border border-line px-1.5 py-1">
              {library.tags.map((tag) => {
                const on = tagIds.includes(tag.id)
                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setTagIds((ts) => (on ? ts.filter((t) => t !== tag.id) : [...ts, tag.id]))}
                    className={on ? '' : 'opacity-40 hover:opacity-80'}
                  >
                    <Chip swatch={tag.color}>{tag.name}</Chip>
                  </button>
                )
              })}
            </div>
          </Field>
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
        <Button onClick={close}>Cancel</Button>
        <Button variant="primary" disabled={chosen.length === 0} onClick={submit}>
          Add {chosen.length} paper{chosen.length === 1 ? '' : 's'}
        </Button>
      </div>
    </Modal>
  )
}
