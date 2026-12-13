import { useMemo, useRef, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { nanoid } from 'nanoid'
import { AlertCircle, ArrowLeft, ArrowRight, Check, ChevronDown, Copy, Download, PenLine, Plus, RotateCcw, Sparkles, Table2, Trash2 } from 'lucide-react'
import type { CompareCell, CompareColumn, Comparison, Paper, PaperId, Project } from '@shared/schema'
import { NOT_REPORTED, PRESET_COLUMNS, STARTER_COLUMNS, toCsv, toLatex, toMarkdown, type TableRow } from '@/lib/compare'
import { orderPapers, sourceLabels } from '@/lib/projectChat'
import { useLibrary, useStore } from '@/state/store'
import { isFilling, useCompare, type RowState } from '@/state/compare'
import { useAiReady } from './ChatPanel'
import { ContextMenu, type MenuAnchor, type MenuItem } from './Menu'
import { Button, Field, Modal, ModalHeader, inputClass } from './ui'

const EMPTY_TABLE = { columns: [] as CompareColumn[], cells: {} as Record<string, Record<string, CompareCell>> }

/** The project page's Compare tab: one row per paper, one column per question, filled by the AI. */
export function ProjectCompare({ project, papers }: { project: Project; papers: readonly Paper[] }): ReactNode {
  const library = useLibrary()
  const updateComparison = useStore((s) => s.updateComparison)
  const openPaper = useStore((s) => s.openPaper)
  const openDialog = useStore((s) => s.openDialog)
  const notify = useStore((s) => s.notify)
  const job = useCompare((s) => s.jobs[project.id])
  const { fill, stop, dismiss } = useCompare.getState()
  const { ready, keysLoaded, model } = useAiReady()
  const table = library.comparisons.find((c) => c.projectId === project.id) ?? EMPTY_TABLE
  const [editing, setEditing] = useState<CompareColumn | 'new' | null>(null)
  const [menu, setMenu] = useState<{ anchor: MenuAnchor; items: MenuItem[] } | null>(null)

  const rows = useMemo(() => orderPapers(papers.map((paper) => ({ paper }))).map((r) => r.paper), [papers])
  const labels = useMemo(() => sourceLabels(rows), [rows])
  const filling = isFilling(job)
  const missing = rows.filter((p) => table.columns.some((c) => table.cells[p.id]?.[c.id] === undefined))

  const update = (fn: (t: Comparison) => Comparison): void => updateComparison(project.id, fn)
  const fillMissing = (): void =>
    fill(
      project.id,
      missing.map((paper) => ({ paper, columns: table.columns.filter((c) => table.cells[paper.id]?.[c.id] === undefined).map((c) => c.id) }))
    )
  // Cells the user edited are kept, so they are not asked for again.
  const edited = (paper: Paper, column: CompareColumn): boolean => table.cells[paper.id]?.[column.id]?.edited === true
  const fillColumn = (column: CompareColumn): void => fill(project.id, rows.filter((paper) => !edited(paper, column)).map((paper) => ({ paper, columns: [column.id] })))
  const fillPaper = (paper: Paper): void => {
    const columns = table.columns.filter((c) => !edited(paper, c)).map((c) => c.id)
    if (columns.length > 0) fill(project.id, [{ paper, columns }])
  }

  const addColumns = (columns: Array<Omit<CompareColumn, 'id'>>): void => update((t) => ({ ...t, columns: [...t.columns, ...columns.map((c) => ({ ...c, id: nanoid(8) }))] }))
  const moveColumn = (id: string, by: -1 | 1): void =>
    update((t) => {
      const i = t.columns.findIndex((c) => c.id === id)
      const j = i + by
      if (i === -1 || j < 0 || j >= t.columns.length) return t
      const columns = [...t.columns]
      ;[columns[i], columns[j]] = [columns[j] as CompareColumn, columns[i] as CompareColumn]
      return { ...t, columns }
    })
  const deleteColumn = (id: string): void =>
    update((t) => ({ ...t, columns: t.columns.filter((c) => c.id !== id), cells: Object.fromEntries(Object.entries(t.cells).map(([pid, row]) => [pid, Object.fromEntries(Object.entries(row).filter(([cid]) => cid !== id))])) }))
  const setCell = (paperId: PaperId, columnId: string, text: string): void =>
    update((t) => ({ ...t, cells: { ...t.cells, [paperId]: { ...(t.cells[paperId] ?? {}), [columnId]: { text, pages: t.cells[paperId]?.[columnId]?.pages ?? [], edited: true, model: '', at: Date.now() } } } }))

  const tableRows = (): TableRow[] => rows.map((paper, i) => ({ label: labels[i] ?? paper.title, title: paper.title, citeKey: paper.citeKey, cells: table.columns.map((c) => table.cells[paper.id]?.[c.id]) }))
  const copy = (text: string, what: string): void => {
    void navigator.clipboard.writeText(text).then(
      () => notify(`Copied as ${what}`),
      () => notify('Could not copy. Click the window and try again.')
    )
  }
  const saveCsv = (): void => {
    const url = URL.createObjectURL(new Blob([toCsv(table.columns, tableRows())], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${project.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Comparison'}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const openMenu = (e: React.MouseEvent, items: MenuItem[]): void => {
    const box = e.currentTarget.getBoundingClientRect()
    setMenu({ anchor: { x: box.left, y: box.bottom + 4 }, items })
  }

  if (table.columns.length === 0) return <StarterTable onCreate={addColumns} papers={rows.length} />

  const unused = PRESET_COLUMNS.filter((p) => !table.columns.some((c) => c.name.toLowerCase() === p.name.toLowerCase()))
  const done = job?.finished ?? 0
  const total = job?.total ?? 0

  return (
    <div data-testid="compare">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-[12px] text-fg-subtle">
          {rows.length} {rows.length === 1 ? 'paper' : 'papers'} · {table.columns.length} {table.columns.length === 1 ? 'column' : 'columns'}
        </span>
        <span className="flex-1" />
        <Button
          size="sm"
          variant="ghost"
          onClick={(e) =>
            openMenu(e, [
              ...unused.map<MenuItem>((p) => ({ kind: 'item', label: p.name, onSelect: () => addColumns([p]) })),
              ...(unused.length > 0 ? [{ kind: 'separator' } as const] : []),
              { kind: 'item', label: 'Custom column…', icon: <PenLine size={13} />, onSelect: () => setEditing('new') }
            ])
          }
        >
          <Plus size={13} /> Column
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={(e) =>
            openMenu(e, [
              { kind: 'item', label: 'Copy as Markdown', icon: <Copy size={13} />, onSelect: () => copy(toMarkdown(table.columns, tableRows()), 'Markdown') },
              { kind: 'item', label: 'Copy as LaTeX', icon: <Copy size={13} />, onSelect: () => copy(toLatex(table.columns, tableRows()), 'LaTeX') },
              { kind: 'item', label: 'Save as CSV…', icon: <Download size={13} />, onSelect: saveCsv }
            ])
          }
        >
          Export <ChevronDown size={12} />
        </Button>
        {filling ? (
          <div className="flex h-7 items-center gap-2 rounded-lg bg-surface pr-1 pl-2.5 shadow-xs" data-testid="compare-progress">
            <span className="h-1 w-16 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${total === 0 ? 0 : (done / total) * 100}%` }} />
            </span>
            <span className="text-[12px] text-fg-muted tabular-nums">
              {done} of {total}
            </span>
            <Button size="sm" variant="ghost" className="h-6 px-2" onClick={() => stop(project.id)}>
              Stop
            </Button>
          </div>
        ) : !ready && keysLoaded ? (
          <Button size="sm" variant="primary" onClick={() => openDialog({ kind: 'settings', section: 'ai' })}>
            Set up AI
          </Button>
        ) : (
          ready &&
          missing.length > 0 && (
            <Button size="sm" variant="primary" onClick={fillMissing} title={`Sends each paper to ${model}, one request per paper`}>
              <Sparkles size={13} /> Fill {missing.length} {missing.length === 1 ? 'paper' : 'papers'}
            </Button>
          )
        )}
      </div>

      <div className="scroll-thin overflow-x-auto rounded-2xl bg-surface shadow-xs">
        <table className="compare-table">
          <thead>
            <tr>
              <th className="sticky left-0 z-[1] w-[230px] min-w-[230px] bg-surface">Paper</th>
              {table.columns.map((column, i) => (
                <th key={column.id} title={column.prompt} className="group/th">
                  <div className="flex items-center gap-1">
                    <span className="truncate">{column.name}</span>
                    <button
                      type="button"
                      aria-label={`${column.name} options`}
                      onClick={(e) =>
                        openMenu(e, [
                          { kind: 'item', label: 'Edit column…', icon: <PenLine size={13} />, onSelect: () => setEditing(column) },
                          { kind: 'item', label: 'Fill column again', icon: <RotateCcw size={13} />, onSelect: () => fillColumn(column) },
                          ...(i > 0 ? [{ kind: 'item', label: 'Move left', icon: <ArrowLeft size={13} />, onSelect: () => moveColumn(column.id, -1) } as const] : []),
                          ...(i < table.columns.length - 1 ? [{ kind: 'item', label: 'Move right', icon: <ArrowRight size={13} />, onSelect: () => moveColumn(column.id, 1) } as const] : []),
                          { kind: 'separator' },
                          { kind: 'item', label: 'Delete column', icon: <Trash2 size={13} />, danger: true, onSelect: () => deleteColumn(column.id) }
                        ])
                      }
                      className="ml-auto flex h-5 w-5 shrink-0 items-center justify-center rounded text-fg-subtle opacity-0 transition-opacity group-hover/th:opacity-100 hover:bg-hover hover:text-fg focus-visible:opacity-100"
                    >
                      <ChevronDown size={12} />
                    </button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((paper, r) => {
              const state = job?.rows[paper.id]
              return (
                <tr key={paper.id} className="group/row" data-testid="compare-row">
                  <td className="sticky left-0 z-[1] bg-surface">
                    <PaperCell paper={paper} label={labels[r] ?? ''} state={state} onOpen={() => openPaper(paper.id)} onFill={() => fillPaper(paper)} onDismiss={() => dismiss(project.id, paper.id)} canFill={ready && !filling} />
                  </td>
                  {table.columns.map((column) => (
                    <td key={column.id}>
                      <Cell
                        cell={table.cells[paper.id]?.[column.id]}
                        loading={state !== undefined && state.status !== 'error' && state.columns.includes(column.id)}
                        waiting={state?.status === 'waiting'}
                        onPage={(page) => openPaper(paper.id, null, page)}
                        onSave={(text) => setCell(paper.id, column.id, text)}
                      />
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="px-4 py-6 text-center text-[12.5px] text-fg-subtle">Add papers to this project to compare them.</p>}
      </div>
      <p className="mt-2 text-[11.5px] text-fg-subtle">Double-click a cell to edit it. Check answers against the pages before citing them.</p>

      {menu !== null && <ContextMenu anchor={menu.anchor} items={menu.items} onClose={() => setMenu(null)} />}
      {editing !== null && (
        <ColumnDialog
          column={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(name, prompt) => {
            if (editing === 'new') addColumns([{ name, prompt }])
            else update((t) => ({ ...t, columns: t.columns.map((c) => (c.id === editing.id ? { ...c, name, prompt } : c)) }))
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

function PaperCell({ paper, label, state, onOpen, onFill, onDismiss, canFill }: { paper: Paper; label: string; state: RowState | undefined; onOpen: () => void; onFill: () => void; onDismiss: () => void; canFill: boolean }): ReactNode {
  return (
    <div className="flex min-h-full flex-col gap-1">
      <button type="button" onClick={onOpen} className="line-clamp-2 text-left text-[12.5px] leading-[1.4] font-medium text-fg hover:text-accent" title={paper.title}>
        {paper.title}
      </button>
      <div className="flex items-center gap-1 text-[11px] text-fg-subtle">
        <span className="truncate">{label}</span>
        {paper.pdfFile === null && <span title="No PDF: only the title and abstract are used">· no PDF</span>}
        {canFill && state === undefined && (
          <button type="button" onClick={onFill} title="Fill this row again" aria-label={`Fill ${paper.title} again`} className="ml-auto flex h-5 w-5 items-center justify-center rounded opacity-0 transition-opacity group-hover/row:opacity-100 hover:bg-hover hover:text-fg focus-visible:opacity-100">
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      {state?.status === 'error' && (
        <div className="mt-0.5 flex items-start gap-1.5 rounded-md bg-red-500/[0.07] px-2 py-1.5 text-[11px] leading-[1.35] text-red-700 dark:text-red-400" role="alert">
          <AlertCircle size={11} className="mt-px shrink-0" />
          <span className="line-clamp-3 min-w-0 flex-1" title={state.error}>
            {state.error}
          </span>
          <span className="flex shrink-0 flex-col items-end gap-0.5">
            {canFill && (
              <button type="button" onClick={onFill} className="font-medium hover:underline">
                Retry
              </button>
            )}
            <button type="button" onClick={onDismiss} className="text-fg-subtle hover:underline">
              Hide
            </button>
          </span>
        </div>
      )}
    </div>
  )
}

function Cell({ cell, loading, waiting, onPage, onSave }: { cell: CompareCell | undefined; loading: boolean; waiting: boolean; onPage: (page: number) => void; onSave: (text: string) => void }): ReactNode {
  const [draft, setDraft] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  if (loading)
    return (
      <div className="flex flex-col gap-1.5 py-0.5" aria-label={waiting ? 'Waiting for the rate limit' : 'Filling'} data-testid="compare-loading">
        <span className="h-2 w-[85%] animate-pulse rounded bg-muted" />
        <span className="h-2 w-[60%] animate-pulse rounded bg-muted" />
        {waiting && <span className="text-[10.5px] text-fg-subtle">Waiting for the rate limit…</span>}
      </div>
    )
  if (draft !== null)
    return (
      <textarea
        ref={box}
        autoFocus
        aria-label="Edit cell"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft.trim() !== (cell?.text ?? '')) onSave(draft.trim())
          setDraft(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            e.currentTarget.blur()
          } else if (e.key === 'Escape') {
            e.stopPropagation()
            setDraft(null)
          }
        }}
        className="block min-h-[64px] w-full resize-y rounded-md bg-app p-1.5 text-[12.5px] leading-[1.45] outline-none shadow-[0_0_0_1px_var(--accent)]"
      />
    )
  if (cell === undefined)
    return (
      <div onDoubleClick={() => setDraft('')} className="h-full min-h-[18px] cursor-text text-[12.5px] text-fg-subtle/60 select-none" title="Double-click to write your own">
        —
      </div>
    )
  return (
    <div onDoubleClick={() => setDraft(cell.text)} className="cursor-text" data-testid="compare-cell">
      <span className={clsx('text-[12.5px] leading-[1.45]', cell.text === NOT_REPORTED ? 'text-fg-subtle italic' : 'text-fg')}>{cell.text}</span>
      {(cell.pages.length > 0 || cell.edited) && (
        <span className="mt-1 flex flex-wrap items-center gap-1">
          {cell.pages.map((p) => (
            <button key={p} type="button" onClick={() => onPage(p)} title={`Open page ${p}`} className="page-cite-chip">
              p.{' '}
              {p}
            </button>
          ))}
          {cell.edited && (
            <span className="flex items-center gap-0.5 text-[10.5px] text-fg-subtle" title="Edited by you">
              <PenLine size={9} /> edited
            </span>
          )}
        </span>
      )}
    </div>
  )
}

function StarterTable({ onCreate, papers }: { onCreate: (columns: Array<Omit<CompareColumn, 'id'>>) => void; papers: number }): ReactNode {
  const [picked, setPicked] = useState<string[]>(STARTER_COLUMNS)
  return (
    <div className="fade-in rounded-2xl bg-surface px-8 py-10 text-center shadow-xs" data-testid="compare-empty">
      <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
        <Table2 size={18} />
      </span>
      <h2 className="mt-3.5 text-[17px] font-semibold tracking-[-0.015em]">Compare papers side by side</h2>
      <p className="mx-auto mt-1 max-w-[400px] text-[12.5px] leading-[1.5] text-fg-muted">Choose what to pull out. The AI fills one row per paper, with the pages it used.</p>
      <div className="mx-auto mt-5 flex max-w-[480px] flex-wrap justify-center gap-1.5" role="group" aria-label="Columns">
        {PRESET_COLUMNS.map((c) => {
          const on = picked.includes(c.name)
          return (
            <button
              key={c.name}
              type="button"
              aria-pressed={on}
              title={c.prompt}
              onClick={() => setPicked((p) => (on ? p.filter((n) => n !== c.name) : [...p, c.name]))}
              className={clsx('press flex h-7 items-center gap-1 rounded-full px-3 text-[12px] transition-[box-shadow,background-color]', on ? 'bg-accent-soft font-medium text-accent shadow-[0_0_0_1px_var(--accent)]' : 'bg-app text-fg-muted shadow-[inset_0_0_0_1px_var(--ring)] hover:text-fg')}
            >
              {on && <Check size={11} strokeWidth={2.5} />}
              {c.name}
            </button>
          )
        })}
      </div>
      <Button variant="primary" className="mt-6" disabled={picked.length === 0} onClick={() => onCreate(PRESET_COLUMNS.filter((c) => picked.includes(c.name)))}>
        Create table
      </Button>
      <p className="mt-2 text-[11.5px] text-fg-subtle">
        {papers} {papers === 1 ? 'paper' : 'papers'}. Nothing is sent until you fill the table.
      </p>
    </div>
  )
}

function ColumnDialog({ column, onClose, onSave }: { column: CompareColumn | null; onClose: () => void; onSave: (name: string, prompt: string) => void }): ReactNode {
  const [name, setName] = useState(column?.name ?? '')
  const [prompt, setPrompt] = useState(column?.prompt ?? '')
  const valid = name.trim() !== ''
  return (
    <Modal onClose={onClose} width={420} labelledBy="column-title">
      <ModalHeader id="column-title" title={column === null ? 'New column' : 'Edit column'} onClose={onClose} />
      <form
        className="flex flex-col gap-3 px-5 pb-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onSave(name.trim(), prompt.trim())
        }}
      >
        <Field label="Name">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Sample size" className={inputClass} />
        </Field>
        <Field label="What to pull out">
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} placeholder="How many participants or examples, with the unit." className={clsx(inputClass, 'h-auto resize-none py-2 leading-[1.45]')} />
        </Field>
        {column !== null && <p className="text-[11.5px] text-fg-subtle">Fill the column again to use the new wording.</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!valid}>
            {column === null ? 'Add column' : 'Save'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

