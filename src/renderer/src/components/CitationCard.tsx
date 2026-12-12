import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen } from 'lucide-react'
import { parseReference } from '@/lib/references'
import { useLibrary } from '@/state/store'

export type CitationPreview = {
  /** The citation's box on screen, so the card can sit just under (or over) it. */
  anchor: { left: number; top: number; bottom: number }
  /** Numbers shown in the label for "[3, 5]" style citations; empty for author-year links. */
  numbers: number[]
  entries: string[]
}

const WIDTH = 400

const squash = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** A floating card with the full reference a citation points to. It never takes the mouse, so reading and selecting carry on underneath. */
export function CitationCard({ preview }: { preview: CitationPreview }): ReactNode {
  const library = useLibrary()
  const titles = library.papers.filter((p) => p.trashedAt === null).map((p) => squash(p.title))
  const { anchor, numbers, entries } = preview
  const left = Math.max(12, Math.min(window.innerWidth - WIDTH - 12, anchor.left - 24))
  const below = anchor.bottom + 8 + 220 < window.innerHeight
  const position: React.CSSProperties = below ? { left, top: anchor.bottom + 8 } : { left, bottom: window.innerHeight - anchor.top + 8 }

  return createPortal(
    <div role="tooltip" data-testid="citation-card" style={{ ...position, width: WIDTH }} className="pop-in pointer-events-none fixed z-40 rounded-xl bg-surface p-3.5 shadow-xl">
      <div className="eyebrow mb-2 flex items-center gap-1.5">
        <BookOpen size={12} />
        {numbers.length > 0 ? `Reference ${numbers.map((n) => `[${n}]`).join(' ')}` : 'Reference'}
      </div>
      <div className="flex flex-col gap-3">
        {entries.slice(0, 4).map((entry, i) => {
          const parsed = parseReference(entry)
          const known = parsed.title !== null && squash(parsed.title).length > 10 && titles.some((t) => t === squash(parsed.title ?? '') || t.startsWith(squash(parsed.title ?? '')))
          return (
            <div key={i} className={i > 0 ? 'border-t border-line pt-3' : undefined}>
              {parsed.title !== null ? (
                <>
                  <div className="text-[13.5px] leading-[19px] font-medium text-fg">{parsed.title}</div>
                  {parsed.authors !== null && <div className="mt-1 line-clamp-2 text-[12.5px] leading-[17px] text-fg-muted">{parsed.authors}</div>}
                  {parsed.rest !== null && <div className="mt-1 line-clamp-2 text-[12px] leading-[16px] text-fg-subtle">{parsed.rest}</div>}
                </>
              ) : (
                <div className="line-clamp-6 text-[12.5px] leading-[18px] text-fg-muted">{entry}</div>
              )}
              {known && <div className="mt-2 inline-flex rounded-sm bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent">In your library</div>}
            </div>
          )
        })}
        {entries.length > 4 && <div className="text-[12px] text-fg-subtle">and {entries.length - 4} more</div>}
      </div>
    </div>,
    document.body
  )
}
