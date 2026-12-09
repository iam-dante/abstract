import { useEffect, useRef, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { Check, Plus, Tag as TagIcon, X } from 'lucide-react'
import { highlightLabel, labelOptions } from '@shared/library'
import type { Highlight } from '@shared/schema'
import { useLibrary, useStore } from '@/state/store'

/** Shows a highlight's category and lets you pick one, type a new one, or clear it. */
export function LabelPicker({ highlight }: { highlight: Highlight }): ReactNode {
  const library = useLibrary()
  const update = useStore((s) => s.updateHighlight)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const current = highlightLabel(highlight, library.settings.highlightLabels)
  const q = query.trim()
  const options = labelOptions(library).filter((l) => l.toLowerCase().includes(q.toLowerCase()))
  const canCreate = q !== '' && !options.some((l) => l.toLowerCase() === q.toLowerCase())

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (ref.current !== null && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  const choose = (label: string): void => {
    update(highlight.id, { label })
    setQuery('')
    setOpen(false)
  }

  return (
    <div ref={ref} className="relative inline-flex">
      {current === '' ? (
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-fg-subtle hover:bg-hover hover:text-fg" aria-label="Add category">
          <TagIcon size={11} /> Category
        </button>
      ) : (
        <span className="inline-flex h-6 items-center rounded-md bg-muted text-[11px] font-medium text-fg-muted">
          <button type="button" onClick={() => setOpen((o) => !o)} className="h-full pl-1.5 pr-1 hover:text-fg" aria-label={`Category: ${current}`}>
            {current}
          </button>
          <button type="button" aria-label="Remove category" onClick={() => choose('')} className="flex h-full w-5 items-center justify-center opacity-60 hover:opacity-100">
            <X size={10} />
          </button>
        </span>
      )}
      {open && (
        <div className="pop-in absolute top-7 left-0 z-40 w-52 rounded-lg bg-surface p-1 shadow-xl" data-testid="label-picker">
          <input
            autoFocus
            value={query}
            placeholder="Find or create a category…"
            aria-label="Category name"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (canCreate) choose(q)
                else if (options[0] !== undefined) choose(options[0])
              } else if (e.key === 'Escape') {
                e.stopPropagation()
                setOpen(false)
              }
            }}
            className="h-7 w-full rounded bg-muted px-2 text-[12px] outline-none placeholder:text-fg-subtle"
          />
          <div className="mt-1 max-h-48 overflow-y-auto">
            <button type="button" onClick={() => choose('')} className="flex h-7 w-full items-center gap-2 rounded px-2 text-left text-[12px] text-fg-muted hover:bg-hover">
              <span className="w-3">{current === '' && <Check size={12} />}</span>
              None (just a highlight)
            </button>
            {options.map((l) => (
              <button key={l} type="button" onClick={() => choose(l)} className={clsx('flex h-7 w-full items-center gap-2 rounded px-2 text-left text-[12px] hover:bg-hover')}>
                <span className="w-3">{current.toLowerCase() === l.toLowerCase() && <Check size={12} />}</span>
                <span className="truncate">{l}</span>
              </button>
            ))}
            {canCreate && (
              <button type="button" onClick={() => choose(q)} className="flex h-7 w-full items-center gap-2 rounded px-2 text-left text-[12px] hover:bg-hover">
                <Plus size={12} className="text-fg-subtle" />
                <span className="truncate">
                  Create <span className="font-medium">“{q}”</span>
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
