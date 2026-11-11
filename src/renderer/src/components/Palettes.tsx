import { useMemo, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { CornerDownLeft, FileText, Highlighter, Link2, PenLine, Search } from 'lucide-react'
import { formatAuthors } from '@shared/library'
import type { HighlightId, Paper } from '@shared/schema'
import { useLibrary, useStore } from '@/state/store'
import { Kbd, Modal } from './ui'

function usePaletteKeys<T>(items: readonly T[], onPick: (item: T) => void): { index: number; setIndex: (i: number) => void; onKeyDown: (e: React.KeyboardEvent) => void } {
  const [index, setIndex] = useState(0)
  const clamped = Math.min(index, Math.max(0, items.length - 1))
  return {
    index: clamped,
    setIndex,
    onKeyDown(e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setIndex(Math.min(items.length - 1, clamped + 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setIndex(Math.max(0, clamped - 1))
      } else if (e.key === 'Enter') {
        const item = items[clamped]
        if (item !== undefined) onPick(item)
      }
    }
  }
}

export function LinkPaperDialog({ highlightId }: { highlightId: HighlightId }): ReactNode {
  const library = useLibrary()
  const close = useStore((s) => s.closeDialog)
  const update = useStore((s) => s.updateHighlight)
  const notify = useStore((s) => s.notify)
  const [query, setQuery] = useState('')
  const highlight = library.highlights.find((h) => h.id === highlightId)
  const source = library.papers.find((p) => p.id === highlight?.paperId)

  const candidates = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter((t) => t !== '')
    const inSourceProject = (p: Paper): boolean => p.projectIds.some((id) => source?.projectIds.includes(id) ?? false)
    return library.papers
      .filter((p) => p.id !== source?.id)
      .filter((p) => terms.every((t) => `${p.title} ${p.authors.join(' ')} ${p.venue}`.toLowerCase().includes(t)))
      .sort((a, b) => Number(inSourceProject(b)) - Number(inSourceProject(a)) || a.title.localeCompare(b.title))
  }, [library.papers, query, source])

  const pick = (paperId: Paper['id']): void => {
    if (highlight === undefined) return
    if (!highlight.links.includes(paperId)) update(highlight.id, { links: [...highlight.links, paperId] })
    close()
    notify('Linked')
  }
  const keys = usePaletteKeys(candidates, (p) => pick(p.id))

  if (highlight === undefined) return null
  return (
    <Modal onClose={close} width={600} className="flex flex-col" labelledBy="link-title">
      <div className="border-b border-line px-4 pt-3 pb-3">
        <div id="link-title" className="text-[11px] font-medium text-fg-subtle">LINK SELECTION</div>
        <p className="highlight-quote mt-1 line-clamp-2 text-[14px] leading-[1.45] text-fg">“{highlight.text}”</p>
      </div>
      <div className="flex items-center gap-2 border-b border-line px-4">
        <Search size={15} className="text-fg-subtle" />
        <input
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            keys.setIndex(0)
          }}
          onKeyDown={keys.onKeyDown}
          placeholder="Search your library…"
          className="h-11 flex-1 bg-transparent text-[14px] outline-none"
        />
      </div>
      <div className="max-h-[340px] overflow-y-auto p-1.5">
        <div className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-fg-subtle">Papers{source !== undefined ? ' — this project first' : ''}</div>
        {candidates.map((paper, i) => {
          const linked = highlight.links.includes(paper.id)
          return (
            <button
              key={paper.id}
              type="button"
              onMouseEnter={() => keys.setIndex(i)}
              onClick={() => pick(paper.id)}
              className={clsx('flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left', keys.index === i && 'bg-accent-soft')}
            >
              <FileText size={15} className="shrink-0 text-fg-subtle" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{paper.title}</span>
                <span className="block truncate text-[11px] text-fg-muted">
                  {formatAuthors(paper.authors)} · {paper.venue || 'no venue'}
                </span>
              </span>
              {linked ? <span className="text-[11px] text-fg-subtle">Linked</span> : keys.index === i && <span className="flex items-center gap-1 text-[11px] text-accent"><CornerDownLeft size={11} /> Link</span>}
            </button>
          )
        })}
        {candidates.length === 0 && <p className="p-4 text-center text-[12px] text-fg-subtle">No papers match.</p>}
      </div>
      <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-[11px] text-fg-subtle">
        <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd> navigate</span>
        <span className="flex items-center gap-1"><Kbd>↵</Kbd> link</span>
        <span className="flex items-center gap-1"><Kbd>esc</Kbd> close</span>
        <span className="ml-auto flex items-center gap-1"><Link2 size={11} /> Linked papers appear as backlinks</span>
      </div>
    </Modal>
  )
}

type Result =
  | { kind: 'paper'; id: string; title: string; subtitle: string; run: () => void }
  | { kind: 'highlight'; id: string; title: string; subtitle: string; run: () => void }
  | { kind: 'draft'; id: string; title: string; subtitle: string; run: () => void }

export function SearchDialog(): ReactNode {
  const library = useLibrary()
  const close = useStore((s) => s.closeDialog)
  const openPaper = useStore((s) => s.openPaper)
  const navigate = useStore((s) => s.navigate)
  const [query, setQuery] = useState('')

  const results = useMemo((): Result[] => {
    const q = query.trim().toLowerCase()
    const papers = library.papers
      .filter((p) => q === '' || `${p.title} ${p.authors.join(' ')} ${p.venue} ${p.citeKey}`.toLowerCase().includes(q))
      .slice(0, 8)
      .map((p): Result => ({ kind: 'paper', id: p.id, title: p.title, subtitle: `${formatAuthors(p.authors)} · ${p.venue}`, run: () => openPaper(p.id) }))
    const highlights =
      q === ''
        ? []
        : library.highlights
            .filter((h) => `${h.text} ${h.comment}`.toLowerCase().includes(q))
            .slice(0, 6)
            .map((h): Result => ({ kind: 'highlight', id: h.id, title: h.text, subtitle: library.papers.find((p) => p.id === h.paperId)?.title ?? '', run: () => openPaper(h.paperId, h.id) }))
    const drafts = library.drafts.filter((d) => d.trashedAt === null)
      .filter((d) => q === '' || d.title.toLowerCase().includes(q) || d.files.some((f) => f.content.toLowerCase().includes(q)))
      .slice(0, 4)
      .map((d): Result => ({ kind: 'draft', id: d.id, title: d.title, subtitle: `${d.files.length} files`, run: () => navigate({ kind: 'draft', draftId: d.id }) }))
    return [...papers, ...highlights, ...drafts]
  }, [library, query, openPaper, navigate])

  const run = (r: Result): void => {
    close()
    r.run()
  }
  const keys = usePaletteKeys(results, run)
  const icon = { paper: <FileText size={15} />, highlight: <Highlighter size={15} />, draft: <PenLine size={15} /> }

  return (
    <Modal onClose={close} width={600}>
      <div className="flex items-center gap-2 border-b border-line px-4">
        <Search size={16} className="text-fg-subtle" />
        <input
          autoFocus
          aria-label="Search everything"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            keys.setIndex(0)
          }}
          onKeyDown={keys.onKeyDown}
          placeholder="Search papers, highlights and drafts…"
          className="h-12 flex-1 bg-transparent text-[15px] outline-none"
        />
      </div>
      <div className="max-h-[400px] overflow-y-auto p-1.5">
        {results.map((r, i) => (
          <button key={`${r.kind}-${r.id}`} type="button" onMouseEnter={() => keys.setIndex(i)} onClick={() => run(r)} className={clsx('flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left', keys.index === i && 'bg-accent-soft')}>
            <span className="shrink-0 text-fg-subtle">{icon[r.kind]}</span>
            <span className="min-w-0 flex-1">
              <span className={clsx('block truncate text-[13px]', r.kind === 'highlight' ? 'highlight-quote text-[14px]' : 'font-medium')}>{r.title}</span>
              <span className="block truncate text-[11px] text-fg-muted">{r.subtitle}</span>
            </span>
          </button>
        ))}
        {results.length === 0 && <p className="p-6 text-center text-[12px] text-fg-subtle">Nothing found for “{query}”.</p>}
      </div>
    </Modal>
  )
}
