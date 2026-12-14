import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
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
  const scroller = useRef<HTMLDivElement>(null)
  // Whether the table is scrolled away from its left or top edge: the pinned column and header then cast a shadow.
  const [edges, setEdges] = useState({ x: false, y: false })
  const onScroll = (): void => {
    const el = scroller.current
    if (el === null) return
    const next = { x: el.scrollLeft > 0, y: el.scrollTop > 0 }
    if (next.x !== edges.x || next.y !== edges.y) setEdges(next)
  }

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
    // Wider than the page text: the table grows to the right, up to 1600 px. Columns are 240 px at least,
    // the paper column 200 to 300 px; the table fills the width it has and scrolls sideways past that.
    <div data-testid="compare" className="compare-breakout">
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

      <div
        ref={scroller}
        onScroll={onScroll}
        data-testid="compare-scroll"
        data-scrolled-x={edges.x ? '' : undefined}
        data-scrolled-y={edges.y ? '' : undefined}
        className="compare-scroll scroll-thin rounded-xl bg-surface shadow-xs"
      >
        <table className="compare-table" style={{ '--cols': table.columns.length } as React.CSSProperties}>
          <colgroup>
            <col style={{ width: 'var(--paper)' }} />
            {table.columns.map((column) => (
              <col key={column.id} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th>
                <span className="compare-th-name">Paper</span>
              </th>
              {table.columns.map((column, i) => (
                <th key={column.id} className="group/th">
                  <div className="flex items-start gap-1">
                    <span className="min-w-0 flex-1" title={column.prompt === '' ? column.name : `${column.name}: ${column.prompt}`}>
                      <span className="compare-th-name block truncate">{column.name}</span>
                      {column.prompt !== '' && <span className="block truncate text-[11px] font-normal text-fg-subtle">{column.prompt}</span>}
                    </span>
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
                      className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-fg-subtle opacity-0 transition-opacity group-hover/th:opacity-100 hover:bg-hover hover:text-fg focus-visible:opacity-100"
                    >
                      <ChevronDown size={13} />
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
                  <td>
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
          taken={table.columns.map((c) => c.name)}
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

/** The tallest the cell editor grows, in px, before it scrolls. Matches `.compare-editor` in styles.css. */
const EDITOR_MAX = 260

/**
 * Scrolls the table just enough to show an element in full: clear of the pinned paper column and header, and
 * inside the table's box; then the page, only if the cell is outside the window.
 */
function revealInTable(el: HTMLElement): void {
  const scroller = el.closest<HTMLElement>('[data-testid="compare-scroll"]')
  if (scroller === null) return
  const box = scroller.getBoundingClientRect()
  const pinnedRight = scroller.querySelector('tbody td:first-child')?.getBoundingClientRect().right ?? box.left
  const headerBottom = scroller.querySelector('thead')?.getBoundingClientRect().bottom ?? box.top
  const r = el.getBoundingClientRect()
  let dx = 0
  let dy = 0
  if (r.left < pinnedRight + 8) dx = r.left - pinnedRight - 8
  else if (r.right > box.right - 8) dx = Math.min(r.right - box.right + 8, r.left - pinnedRight - 8)
  if (r.top < headerBottom + 8) dy = r.top - headerBottom - 8
  else if (r.bottom > box.bottom - 8) dy = Math.min(r.bottom - box.bottom + 8, r.top - headerBottom - 8)
  if (dx !== 0 || dy !== 0) scroller.scrollBy({ left: dx, top: dy })
  // Then the page, if the cell is above or below the window.
  const page = scroller.parentElement?.closest<HTMLElement>('.overflow-y-auto')
  if (page == null) return
  const view = page.getBoundingClientRect()
  const after = el.getBoundingClientRect()
  let py = 0
  if (after.bottom > view.bottom - 16) py = Math.min(after.bottom - view.bottom + 16, after.top - view.top - 16)
  else if (after.top < view.top + 16) py = after.top - view.top - 16
  if (py !== 0) page.scrollBy({ top: py, behavior: 'smooth' })
}

function Cell({ cell, loading, waiting, onPage, onSave }: { cell: CompareCell | undefined; loading: boolean; waiting: boolean; onPage: (page: number) => void; onSave: (text: string) => void }): ReactNode {
  const [draft, setDraft] = useState<string | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const editing = draft !== null

  // Open the editor without the browser's own scroll-into-view, which would move the page and the table.
  useLayoutEffect(() => {
    const el = box.current
    if (!editing || el === null) return
    el.focus({ preventScroll: true })
    el.setSelectionRange(el.value.length, el.value.length)
    revealInTable(el)
  }, [editing])
  // The editor floats over the cell and grows with its text, so the row itself never changes height.
  useLayoutEffect(() => {
    const el = box.current
    if (el === null) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
    // A scrollbar only once the text is taller than the editor can grow.
    el.style.overflowY = el.scrollHeight > EDITOR_MAX ? 'auto' : 'hidden'
  }, [draft])

  // A double-click would also select a word, and flash a selection before the editor opens.
  const noWordSelect = (e: React.MouseEvent): void => {
    if (e.detail > 1) e.preventDefault()
  }

  if (loading)
    return (
      <div className="flex flex-col gap-1.5 py-0.5" aria-label={waiting ? 'Waiting for the rate limit' : 'Filling'} data-testid="compare-loading">
        <span className="h-2 w-[85%] animate-pulse rounded bg-muted" />
        <span className="h-2 w-[60%] animate-pulse rounded bg-muted" />
        {waiting && <span className="text-[10.5px] text-fg-subtle">Waiting for the rate limit…</span>}
      </div>
    )
  const editor =
    draft === null ? null : (
      <textarea
        ref={box}
        aria-label="Edit cell"
        value={draft}
        rows={1}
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
        className="compare-editor scroll-thin"
      />
    )
  if (cell === undefined)
    return (
      <>
        <div onMouseDown={noWordSelect} onDoubleClick={() => setDraft('')} className="h-full min-h-[18px] cursor-text text-[12.5px] text-fg-subtle/60 select-none" title="Double-click to write your own">
          —
        </div>
        {editor}
      </>
    )
  return (
    <>
    <div onMouseDown={noWordSelect} onDoubleClick={() => setDraft(cell.text)} className="cursor-text" data-testid="compare-cell">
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
    {editor}
    </>
  )
}

function StarterTable({ onCreate, papers }: { onCreate: (columns: Array<Omit<CompareColumn, 'id'>>) => void; papers: number }): ReactNode {
  const [picked, setPicked] = useState<string[]>(STARTER_COLUMNS)
  const [custom, setCustom] = useState<Array<Omit<CompareColumn, 'id'>>>([])
  const [adding, setAdding] = useState(false)
  const options = [...PRESET_COLUMNS, ...custom]
  const chosen = options.filter((c) => picked.includes(c.name))
  const toggle = (name: string): void => setPicked((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name]))
  return (
    <div className="fade-in rounded-2xl bg-surface px-8 pt-9 pb-8 shadow-xs" data-testid="compare-empty">
      <div className="text-center">
        <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Table2 size={18} />
        </span>
        <h2 className="mt-3.5 text-[17px] font-semibold tracking-[-0.015em]">Compare papers side by side</h2>
        <p className="mx-auto mt-1 max-w-[420px] text-[12.5px] leading-[1.5] text-fg-muted">Pick the columns. The AI fills one row per paper and shows the pages each answer came from.</p>
      </div>

      <div className="mx-auto mt-6 grid max-w-[720px] grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2" role="group" aria-label="Columns">
        {options.map((c) => {
          const on = picked.includes(c.name)
          return (
            <button
              key={c.name}
              type="button"
              aria-pressed={on}
              aria-label={c.name}
              onClick={() => toggle(c.name)}
              className={clsx(
                'press flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition-[box-shadow,background-color]',
                on ? 'bg-accent-soft/60 shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-app shadow-[0_0_0_1px_var(--line)] hover:shadow-[0_0_0_1px_color-mix(in_srgb,var(--fg)_22%,transparent)]'
              )}
            >
              <span className={clsx('mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] transition-colors', on ? 'bg-accent text-white' : 'shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--fg)_25%,transparent)]')}>
                {on && <Check size={11} strokeWidth={3} />}
              </span>
              <span className="min-w-0">
                <span className="block text-[12.5px] font-medium text-fg">{c.name}</span>
                <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-[1.4] text-fg-muted">{c.prompt === '' ? 'Your own column' : c.prompt}</span>
              </span>
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="press flex items-center gap-2.5 rounded-xl border border-dashed border-[color-mix(in_srgb,var(--fg)_18%,transparent)] px-3 py-2.5 text-left text-fg-muted transition-colors hover:bg-hover hover:text-fg"
        >
          <Plus size={14} className="shrink-0" />
          <span>
            <span className="block text-[12.5px] font-medium">Your own column</span>
            <span className="mt-0.5 block text-[11.5px] leading-[1.4] text-fg-subtle">Say what to pull out</span>
          </span>
        </button>
      </div>

      <div className="mt-7 flex flex-col items-center gap-2">
        <Button variant="primary" disabled={chosen.length === 0} onClick={() => onCreate(chosen)}>
          Create table{chosen.length > 0 && ` with ${chosen.length} ${chosen.length === 1 ? 'column' : 'columns'}`}
        </Button>
        <p className="text-[11.5px] text-fg-subtle">
          {papers} {papers === 1 ? 'paper' : 'papers'} · nothing is sent until you click Fill
        </p>
      </div>

      {adding && (
        <ColumnDialog
          column={null}
          taken={options.map((c) => c.name)}
          onClose={() => setAdding(false)}
          onSave={(name, prompt) => {
            setCustom((list) => [...list, { name, prompt }])
            setPicked((p) => [...p, name])
            setAdding(false)
          }}
        />
      )}
    </div>
  )
}

const EXAMPLE_COLUMNS: ReadonlyArray<Omit<CompareColumn, 'id'>> = [
  { name: 'Sample size', prompt: 'How many participants, examples or documents, with the unit.' },
  { name: 'Baselines', prompt: 'The methods the paper compares against.' },
  { name: 'Compute', prompt: 'Hardware and training time, if stated.' }
]

function ColumnDialog({ column, taken = [], onClose, onSave }: { column: CompareColumn | null; taken?: readonly string[]; onClose: () => void; onSave: (name: string, prompt: string) => void }): ReactNode {
  const [name, setName] = useState(column?.name ?? '')
  const [prompt, setPrompt] = useState(column?.prompt ?? '')
  const clash = column === null && taken.some((t) => t.toLowerCase() === name.trim().toLowerCase())
  const valid = name.trim() !== '' && !clash
  return (
    <Modal onClose={onClose} width={440} labelledBy="column-title">
      <ModalHeader id="column-title" title={column === null ? 'New column' : 'Edit column'} onClose={onClose} />
      <form
        className="flex flex-col gap-3.5 px-5 pb-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onSave(name.trim(), prompt.trim())
        }}
      >
        <Field label="Column name">
          <input autoFocus aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Sample size" maxLength={60} className={inputClass} />
        </Field>
        {clash && <p className="-mt-2 text-[11.5px] text-red-600 dark:text-red-400">There is already a column with this name.</p>}
        <Field label="What should the AI pull out?">
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} maxLength={400} placeholder="How many participants or examples, with the unit." className={clsx(inputClass, 'h-auto resize-none py-2 leading-[1.45]')} />
        </Field>
        <p className="-mt-1.5 text-[11.5px] leading-[1.45] text-fg-subtle">
          {column === null ? 'Be specific: name the unit or the kind of answer you want. Each answer is kept under 25 words.' : 'Fill the column again to use the new wording.'}
        </p>
        {column === null && name === '' && prompt === '' && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11.5px] text-fg-subtle">Try</span>
            {EXAMPLE_COLUMNS.filter((x) => !taken.includes(x.name)).map((x) => (
              <button
                key={x.name}
                type="button"
                onClick={() => {
                  setName(x.name)
                  setPrompt(x.prompt)
                }}
                className="h-6 rounded-full bg-muted px-2.5 text-[11.5px] text-fg-muted transition-colors hover:bg-hover hover:text-fg"
              >
                {x.name}
              </button>
            ))}
          </div>
        )}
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

