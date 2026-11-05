import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { StreamLanguage } from '@codemirror/language'
import { stex } from '@codemirror/legacy-modes/mode/stex'
import { autocompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { EditorView } from '@codemirror/view'
import { Bold, BookMarked, ChevronLeft, Download, Eye, FilePlus2, FileText, FolderClosed, Image, Italic, Lightbulb, Quote, Sigma, Table } from 'lucide-react'
import { bibtexFor } from '@shared/bibtex'
import { formatAuthors } from '@shared/library'
import type { Draft, DraftId } from '@shared/schema'
import { renderLatexPreview } from '@/lib/latex'
import { rankPapers } from '@/lib/citeSearch'
import { useResolvedTheme } from '@/lib/theme'
import { useLibrary, useStore } from '@/state/store'
import { EquationBuilder } from '@/components/EquationBuilder'
import { TopBar } from '@/components/TopBar'
import { Button, IconButton } from '@/components/ui'

export function DraftView({ draftId }: { draftId: DraftId }): ReactNode {
  const draft = useLibrary().drafts.find((d) => d.id === draftId)
  if (draft === undefined) return <div className="flex flex-1 items-center justify-center text-fg-muted">This draft no longer exists.</div>
  return <DraftEditor key={draft.id} draft={draft} />
}

type Side = 'preview' | 'cite'

const CHEATSHEET: Array<[string, string]> = [
  ['\\textbf{bold}', 'Bold text'],
  ['\\emph{text}', 'Emphasis'],
  ['\\section{Title}', 'Numbered section'],
  ['@vaswani + Enter', 'Cite a paper by name'],
  ['\\cite{key}', 'Citation from your library'],
  ['$x^2$', 'Inline math'],
  ['\\begin{equation}…', 'Numbered equation'],
  ['\\frac{a}{b}', 'Fraction'],
  ['\\sqrt{x}', 'Square root'],
  ['\\label{eq:x} / \\ref{eq:x}', 'Cross-reference'],
  ['\\begin{itemize} \\item', 'Bullet list'],
  ['% comment', 'Hidden from output']
]

function DraftEditor({ draft }: { draft: Draft }): ReactNode {
  const library = useLibrary()
  const back = useStore((s) => s.back)
  const updateFile = useStore((s) => s.updateDraftFile)
  const addFile = useStore((s) => s.addDraftFile)
  const notify = useStore((s) => s.notify)
  const theme = useResolvedTheme()
  const editor = useRef<ReactCodeMirrorRef>(null)
  const [fileId, setFileId] = useState(draft.files.find((f) => f.path !== 'main.tex')?.id ?? draft.files[0]?.id)
  const [side, setSide] = useState<Side>('preview')
  const [equationOpen, setEquationOpen] = useState(false)
  const [newFile, setNewFile] = useState<string | null>(null)

  const file = draft.files.find((f) => f.id === fileId) ?? draft.files[0]
  const knownKeys = useMemo(() => new Set(library.papers.map((p) => p.citeKey)), [library.papers])
  const preview = useMemo(() => renderLatexPreview({ entry: 'main.tex', files: draft.files, knownKeys }), [draft.files, knownKeys])
  const outline = useMemo(
    () =>
      (file?.content ?? '')
        .split('\n')
        .map((line, i) => ({ line: i, match: /\\(chapter|section|subsection)\*?\{([^}]*)\}/.exec(line) }))
        .filter((o) => o.match !== null)
        .map((o) => ({ line: o.line, level: o.match?.[1] ?? 'section', title: o.match?.[2] ?? '' })),
    [file?.content]
  )

  const citeCompletion = useMemo(() => {
    const option = (p: (typeof library.papers)[number], apply: string) => ({
      label: p.citeKey,
      displayLabel: p.title,
      detail: `${formatAuthors(p.authors, 1)} ${p.year ?? ''}`,
      apply,
      type: 'text',
      boost: 0
    })
    return autocompletion({
      activateOnTyping: true,
      icons: false,
      override: [
        (ctx: CompletionContext): CompletionResult | null => {
          const inCite = ctx.matchBefore(/\\cite[pt]?\*?(?:\[[^\]]*\])?\{[^}]*/)
          if (inCite !== null) {
            const braceAt = inCite.text.indexOf('{')
            const inside = inCite.text.slice(braceAt + 1)
            const lastComma = inside.lastIndexOf(',')
            const query = inside.slice(lastComma + 1).trimStart()
            const from = inCite.to - query.length
            const after = ctx.state.sliceDoc(ctx.pos, ctx.pos + 1)
            return {
              from,
              filter: false,
              options: rankPapers(library.papers, query).slice(0, 30).map((p) => option(p, after === '}' ? p.citeKey : `${p.citeKey}}`))
            }
          }
          const at = ctx.matchBefore(/(^|[\s(\[{~])@[^\s@]*/)
          if (at === null) return null
          const atIndex = at.text.lastIndexOf('@')
          const query = at.text.slice(atIndex + 1).replace(/[-_]/g, ' ')
          return {
            from: at.from + atIndex,
            filter: false,
            options: rankPapers(library.papers, query).slice(0, 30).map((p) => option(p, `\\cite{${p.citeKey}}`))
          }
        }
      ]
    })
  }, [library.papers])

  const view = (): EditorView | undefined => editor.current?.view

  const insert = (text: string, wrap?: [string, string]): void => {
    const v = view()
    if (v === undefined) return
    const { from, to } = v.state.selection.main
    const selected = v.state.sliceDoc(from, to)
    const content = wrap === undefined ? text : `${wrap[0]}${selected || text}${wrap[1]}`
    v.dispatch({ changes: { from, to, insert: content }, selection: { anchor: from + content.length } })
    v.focus()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault()
        setEquationOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const exportProject = async (): Promise<void> => {
    const bib = bibtexFor(library.papers, draft.files.map((f) => f.content))
    try {
      const folder = await window.pyra.exportDraft(draft, bib)
      if (folder !== null) notify(`Exported to ${folder}`)
    } catch (error) {
      notify(`Export failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const folders = [...new Set(draft.files.map((f) => f.path.split('/').slice(0, -1).join('/')).filter((d) => d !== ''))]

  return (
    <div className="flex h-full min-w-0 flex-1">
      <aside className="flex w-[220px] shrink-0 flex-col border-r border-line bg-sidebar/60">
        <TopBar className="gap-1 px-2">
          <IconButton label="Back" className="no-drag" onClick={back}>
            <ChevronLeft size={16} />
          </IconButton>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold">{draft.title}</div>
            <div className="text-[11px] text-fg-subtle">{draft.files.length} files · LaTeX</div>
          </div>
        </TopBar>
        <div className="scroll-thin flex-1 overflow-y-auto px-2 pb-3">
          <div className="mt-2 mb-1 flex items-center justify-between px-2 text-[11px] font-medium text-fg-subtle">
            Files
            <button type="button" aria-label="New file" onClick={() => setNewFile('sections/')} className="rounded p-0.5 hover:bg-hover">
              <FilePlus2 size={12} />
            </button>
          </div>
          {draft.files
            .filter((f) => !f.path.includes('/'))
            .map((f) => (
              <FileItem key={f.id} name={f.path} active={f.id === file?.id} onClick={() => setFileId(f.id)} />
            ))}
          {folders.map((folder) => (
            <div key={folder}>
              <div className="flex h-7 items-center gap-2 px-2 text-[12.5px] text-fg-muted">
                <FolderClosed size={13} /> {folder}
              </div>
              {draft.files
                .filter((f) => f.path.startsWith(`${folder}/`))
                .map((f) => (
                  <FileItem key={f.id} name={f.path.slice(folder.length + 1)} indent active={f.id === file?.id} onClick={() => setFileId(f.id)} />
                ))}
            </div>
          ))}
          {newFile !== null && (
            <input
              autoFocus
              value={newFile}
              onChange={(e) => setNewFile(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setNewFile(null)
                if (e.key === 'Enter') {
                  const path = newFile.trim().replace(/^\/+/, '')
                  if (/\.(tex|bib)$/.test(path) && !draft.files.some((f) => f.path === path) && !path.includes('..')) addFile(draft.id, path)
                  else notify('Use a new path ending in .tex or .bib')
                  setNewFile(null)
                }
              }}
              onBlur={() => setNewFile(null)}
              className="mt-1 h-7 w-full rounded-md border border-accent bg-surface px-2 font-mono text-[12px] outline-none"
            />
          )}

          <div className="mt-5 mb-1 px-2 text-[11px] font-medium text-fg-subtle">Outline</div>
          {outline.length === 0 && <p className="px-2 text-[12px] text-fg-subtle">No headings in this file.</p>}
          {outline.map((o) => (
            <button
              key={o.line}
              type="button"
              onClick={() => {
                const v = view()
                if (v === undefined) return
                const pos = v.state.doc.line(o.line + 1).from
                v.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 40 }) })
                v.focus()
              }}
              className="block h-6 w-full truncate rounded px-2 text-left text-[12px] text-fg-muted hover:bg-hover"
              style={{ paddingLeft: o.level === 'chapter' ? 8 : o.level === 'section' ? 18 : 28 }}
            >
              {o.title}
            </button>
          ))}
        </div>
        <div className="m-2 rounded-lg border border-line bg-surface p-3 text-[11px] text-fg-muted">
          <div className="mb-1 flex items-center gap-1.5 font-medium text-fg">
            <Lightbulb size={12} className="text-amber-500" /> New to LaTeX?
          </div>
          Type <code className="font-mono">@</code> and part of a title or author to cite a paper, then press Enter. Press <code className="font-mono">⌘E</code> for the equation builder.
          <button type="button" onClick={() => setSide('cite')} className="mt-1.5 block text-accent">
            Open the guide →
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar className="justify-between px-3">
          <div className="no-drag flex items-center gap-0.5">
            <IconButton label="Bold" onClick={() => insert('bold', ['\\textbf{', '}'])}>
              <Bold size={14} />
            </IconButton>
            <IconButton label="Italic" onClick={() => insert('text', ['\\emph{', '}'])}>
              <Italic size={14} />
            </IconButton>
            <span className="mx-1 h-4 w-px bg-line" />
            <ToolButton icon={<Sigma size={14} />} label="Equation" onClick={() => setEquationOpen(true)} />
            <ToolButton icon={<Table size={14} />} label="Table" onClick={() => insert('\\begin{table}[h]\n  \\centering\n  \\begin{tabular}{lcc}\n    \\toprule\n    Model & Params & Score \\\\\n    \\midrule\n     &  &  \\\\\n    \\bottomrule\n  \\end{tabular}\n  \\caption{}\n  \\label{tab:}\n\\end{table}\n')} />
            <ToolButton icon={<Image size={14} />} label="Figure" onClick={() => insert('\\begin{figure}[h]\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{figures/}\n  \\caption{}\n  \\label{fig:}\n\\end{figure}\n')} />
            <ToolButton icon={<Quote size={14} />} label="Cite" active={side === 'cite'} onClick={() => setSide(side === 'cite' ? 'preview' : 'cite')} />
          </div>
          <div className="no-drag flex items-center gap-2">
            {preview.missing.length > 0 && <span className="text-[11px] text-amber-600">Unknown keys: {preview.missing.join(', ')}</span>}
            <Button size="sm" onClick={() => setSide('preview')}>
              <Eye size={13} /> Preview
            </Button>
            <Button size="sm" variant="primary" onClick={() => void exportProject()}>
              <Download size={13} /> Export .tex
            </Button>
          </div>
        </TopBar>
        <div className="flex min-h-0 flex-1">
          <div className="min-w-0 flex-1 border-r border-line" data-testid="latex-editor">
            {file !== undefined && (
              <CodeMirror
                key={file.id}
                ref={editor}
                value={file.content}
                height="100%"
                theme={theme}
                extensions={[StreamLanguage.define(stex), EditorView.lineWrapping, citeCompletion]}
                onChange={(value) => updateFile(draft.id, file.id, value)}
                basicSetup={{ foldGutter: false, highlightActiveLineGutter: true, autocompletion: false }}
                className="h-full"
              />
            )}
          </div>
          <div className="w-[46%] shrink-0">
            {side === 'preview' ? (
              <div className="scroll-thin h-full overflow-y-auto bg-muted/50 p-6">
                <div className="mx-auto max-w-[640px] rounded-sm bg-page px-12 py-12 shadow-[0_1px_3px_rgb(0_0_0/0.08)]">
                  <div className="tex-preview selectable" data-testid="latex-preview" dangerouslySetInnerHTML={{ __html: preview.html }} />
                  {preview.citations.length > 0 && (
                    <div className="tex-preview mt-8 border-t border-line pt-4">
                      <h3>References</h3>
                      <ol className="text-[13px]">
                        {preview.citations.map((key) => {
                          const paper = library.papers.find((p) => p.citeKey === key)
                          return <li key={key}>{paper === undefined ? <span className="text-amber-600">Unknown key “{key}”</span> : `${formatAuthors(paper.authors)}. ${paper.title}. ${paper.venue}.`}</li>
                        })}
                      </ol>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <CitePanel onCite={(key) => insert(`\\cite{${key}}`)} />
            )}
          </div>
        </div>
      </div>
      {equationOpen && (
        <EquationBuilder
          onClose={() => setEquationOpen(false)}
          onInsert={(latex) => {
            setEquationOpen(false)
            setTimeout(() => insert(latex), 0)
          }}
        />
      )}
    </div>
  )
}

function FileItem({ name, active, onClick, indent = false }: { name: string; active: boolean; onClick: () => void; indent?: boolean }): ReactNode {
  return (
    <button type="button" onClick={onClick} className={clsx('flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[12.5px]', indent && 'pl-6', active ? 'bg-hover font-medium text-fg' : 'text-fg-muted hover:bg-hover/70')}>
      {name.endsWith('.bib') ? <BookMarked size={13} /> : <FileText size={13} />}
      <span className="truncate">{name}</span>
    </button>
  )
}

function ToolButton({ icon, label, onClick, active = false }: { icon: ReactNode; label: string; onClick: () => void; active?: boolean }): ReactNode {
  return (
    <button type="button" onClick={onClick} className={clsx('flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px]', active ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:bg-hover hover:text-fg')}>
      {icon}
      {label}
    </button>
  )
}

function CitePanel({ onCite }: { onCite: (key: string) => void }): ReactNode {
  const library = useLibrary()
  const [query, setQuery] = useState('')
  const papers = rankPapers(library.papers, query)
  return (
    <div className="scroll-thin h-full overflow-y-auto p-4">
      <h3 className="text-[13px] font-semibold">Cite from library</h3>
      <p className="mt-0.5 mb-2 text-[12px] text-fg-muted">Click a paper to insert its key at the cursor. In the editor you can also type @ and a name. BibTeX is generated on export.</p>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search papers…" className="mb-2 h-8 w-full rounded-md border border-line bg-surface px-2.5 text-[12px] outline-none focus:border-accent" />
      <div className="space-y-1">
        {papers.map((p) => (
          <button key={p.id} type="button" onClick={() => onCite(p.citeKey)} className="flex w-full items-center gap-2 rounded-md border border-line px-2.5 py-2 text-left hover:border-accent">
            <code className="shrink-0 rounded bg-muted px-1 font-mono text-[11px] text-fg-muted">{p.citeKey}</code>
            <span className="min-w-0 flex-1 truncate text-[12px]">{p.title}</span>
          </button>
        ))}
      </div>
      <h3 className="mt-6 text-[13px] font-semibold">Cheat sheet</h3>
      <div className="mt-2 divide-y divide-line rounded-lg border border-line">
        {CHEATSHEET.map(([code, meaning]) => (
          <div key={code} className="flex items-center justify-between px-3 py-1.5 text-[12px]">
            <code className="font-mono text-[11.5px] text-accent">{code}</code>
            <span className="text-fg-muted">{meaning}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
