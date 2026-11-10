import { useMemo, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { FileText, Quote } from 'lucide-react'
import { cleanQuote } from '@shared/library'
import type { Draft } from '@shared/schema'
import { useLibrary, useStore } from '@/state/store'
import { Button, Field, Modal, inputClass } from './ui'

type Format = 'quote' | 'cite'

const escapeLatex = (text: string): string => text.replace(/([%&#_$])/g, '\\$1')

export function citationSnippet(format: Format, text: string, citeKey: string): string {
  return format === 'quote' ? `\`\`${escapeLatex(cleanQuote(text))}'' \\cite{${citeKey}}` : `\\cite{${citeKey}}`
}

function defaultFile(draft: Draft): Draft['files'][number] | undefined {
  const tex = draft.files.filter((f) => f.path.endsWith('.tex'))
  return tex.filter((f) => f.path !== 'main.tex').at(-1) ?? tex[0]
}

export function CiteInDraftDialog({ text, citeKey }: { text: string; citeKey: string }): ReactNode {
  const library = useLibrary()
  const close = useStore((s) => s.closeDialog)
  const appendToDraft = useStore((s) => s.appendToDraft)
  const navigate = useStore((s) => s.navigate)
  const notify = useStore((s) => s.notify)
  const drafts = useMemo(() => library.drafts.filter((d) => d.trashedAt === null).sort((a, b) => b.updatedAt - a.updatedAt), [library.drafts])
  const [draftId, setDraftId] = useState(drafts[0]?.id)
  const draft = drafts.find((d) => d.id === draftId)
  const [fileId, setFileId] = useState(draft === undefined ? undefined : defaultFile(draft)?.id)
  const [format, setFormat] = useState<Format>('quote')
  const snippet = citationSnippet(format, text, citeKey)

  const insert = (open: boolean): void => {
    if (draft === undefined || fileId === undefined) return
    appendToDraft(draft.id, fileId, snippet)
    close()
    if (open) navigate({ kind: 'draft', draftId: draft.id })
    else notify(`Added to ${draft.title}`)
  }

  return (
    <Modal onClose={close} width={520} labelledBy="cite-title">
      <div className="px-5 pt-4 pb-3">
        <h2 id="cite-title" className="flex items-center gap-2 text-[15px] font-semibold">
          <Quote size={15} className="text-accent" /> Cite in draft
        </h2>
        <p className="mt-0.5 text-[12px] text-fg-muted">Line breaks and hyphenation from the PDF are cleaned up before inserting.</p>
      </div>
      {drafts.length === 0 ? (
        <p className="mx-5 mb-4 rounded-lg border border-dashed border-line p-4 text-center text-[12px] text-fg-subtle">You have no drafts yet. Create one from Drafts in the sidebar.</p>
      ) : (
        <div className="space-y-3 px-5 pb-4">
          <div className="flex gap-1 rounded-lg bg-muted p-0.5">
            {(['quote', 'cite'] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFormat(f)} className={clsx('h-7 flex-1 rounded-md text-[12px]', format === f ? 'bg-surface font-medium shadow-sm' : 'text-fg-muted')}>
                {f === 'quote' ? 'Quote with citation' : 'Citation only'}
              </button>
            ))}
          </div>
          <pre className="max-h-32 overflow-auto rounded-lg border border-line bg-app p-3 font-mono text-[12px] whitespace-pre-wrap" data-testid="cite-snippet">
            {snippet}
          </pre>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Draft">
              <select
                className={inputClass}
                value={draftId}
                onChange={(e) => {
                  const next = drafts.find((d) => d.id === e.target.value)
                  setDraftId(next?.id)
                  setFileId(next === undefined ? undefined : defaultFile(next)?.id)
                }}
              >
                {drafts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Append to file">
              <select className={inputClass} value={fileId} onChange={(e) => setFileId(draft?.files.find((f) => f.id === e.target.value)?.id)}>
                {draft?.files
                  .filter((f) => f.path.endsWith('.tex'))
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.path}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
        </div>
      )}
      <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
        <span className="mr-auto flex items-center gap-1.5 text-[11px] text-fg-subtle">
          <FileText size={12} /> {citeKey}
        </span>
        <Button onClick={close}>Cancel</Button>
        <Button disabled={draft === undefined} onClick={() => insert(true)}>
          Insert and open
        </Button>
        <Button variant="primary" disabled={draft === undefined} onClick={() => insert(false)} data-testid="cite-insert">
          Insert
        </Button>
      </div>
    </Modal>
  )
}
