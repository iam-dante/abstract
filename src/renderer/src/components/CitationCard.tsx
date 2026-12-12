import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, Check, Copy, ExternalLink, Loader2 } from 'lucide-react'
import { clsx } from 'clsx'
import { parseReference } from '@/lib/references'
import { useLibrary, useStore } from '@/state/store'

export type CitationPreview = {
  /** The citation's box on screen, so the card can sit just under (or over) it. */
  anchor: { left: number; top: number; bottom: number }
  /** Numbers shown in the label for "[3, 5]" style citations; empty for author-year links. */
  numbers: number[]
  entries: string[]
}

const WIDTH = 400

const squash = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

const WHERE: Record<string, string> = {
  reference: 'the link in the reference',
  semanticscholar: 'the paper',
  arxiv: 'arXiv',
  openalex: 'the paper',
  crossref: 'the publisher',
  search: 'a Google Scholar search'
}

const action = 'press flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium text-fg-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-60'

/**
 * A floating card with the full reference a citation points to. The pointer can move onto it to
 * select or copy the text, or to open the paper in the browser.
 */
export function CitationCard({ preview, onPointer }: { preview: CitationPreview; onPointer: (inside: boolean) => void }): ReactNode {
  const library = useLibrary()
  const titles = library.papers.filter((p) => p.trashedAt === null).map((p) => squash(p.title))
  const { anchor, numbers, entries } = preview
  const left = Math.max(12, Math.min(window.innerWidth - WIDTH - 12, anchor.left - 24))
  const below = anchor.bottom + 8 + 260 < window.innerHeight
  const position: React.CSSProperties = below ? { left, top: anchor.bottom + 6 } : { left, bottom: window.innerHeight - anchor.top + 6 }
  // The card renders in a portal, but React still bubbles its events to the PDF viewer: stop them here
  // so clicking or selecting in the card does not start a text selection on the page underneath.
  const stop = (e: React.SyntheticEvent): void => e.stopPropagation()

  return createPortal(
    <div
      role="dialog"
      aria-label="Reference"
      data-testid="citation-card"
      style={{ ...position, width: WIDTH }}
      onMouseEnter={() => onPointer(true)}
      onMouseLeave={() => onPointer(false)}
      onMouseDown={stop}
      onMouseUp={stop}
      onMouseMove={stop}
      className="pop-in fixed z-40 rounded-xl bg-surface p-3.5 pb-2.5 shadow-xl"
    >
      <div className="eyebrow mb-2 flex items-center gap-1.5">
        <BookOpen size={12} />
        {numbers.length > 0 ? `Reference ${numbers.map((n) => `[${n}]`).join(' ')}` : 'Reference'}
      </div>
      <div className="flex flex-col gap-3">
        {entries.slice(0, 4).map((entry, i) => (
          <Entry key={i} entry={entry} first={i === 0} inLibrary={(title) => titles.some((t) => t === squash(title) || t.startsWith(squash(title)))} />
        ))}
        {entries.length > 4 && <div className="text-[12px] text-fg-subtle">and {entries.length - 4} more</div>}
      </div>
    </div>,
    document.body
  )
}

function Entry({ entry, first, inLibrary }: { entry: string; first: boolean; inLibrary: (title: string) => boolean }): ReactNode {
  const notify = useStore((s) => s.notify)
  const [copied, setCopied] = useState(false)
  const [opening, setOpening] = useState(false)
  const parsed = parseReference(entry)
  const known = parsed.title !== null && squash(parsed.title).length > 10 && inLibrary(parsed.title)
  const text = entry.replace(/^\s*\[\s*\d+\s*\]\s*/, '')

  const copy = (): void => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    })
  }

  const open = (): void => {
    setOpening(true)
    window.abstractApp
      .openReference({ text, title: parsed.title })
      .then((found) => notify(`Opened ${WHERE[found.via] ?? 'the paper'} in your browser`))
      .catch(() => notify('Could not open the paper'))
      .finally(() => setOpening(false))
  }

  return (
    <div className={clsx(!first && 'border-t border-line pt-3')}>
      <div className="selectable cursor-text">
        {parsed.title !== null ? (
          <>
            <div className="text-[13.5px] leading-[19px] font-medium text-fg">{parsed.title}</div>
            {parsed.authors !== null && <div className="mt-1 line-clamp-2 text-[12.5px] leading-[17px] text-fg-muted">{parsed.authors}</div>}
            {parsed.rest !== null && <div className="mt-1 line-clamp-2 text-[12px] leading-[16px] text-fg-subtle">{parsed.rest}</div>}
          </>
        ) : (
          <div className="line-clamp-6 text-[12.5px] leading-[18px] text-fg-muted">{text}</div>
        )}
      </div>
      <div className="-ml-2 mt-2 flex items-center gap-0.5">
        <button type="button" className={action} onClick={copy}>
          {copied ? <Check size={13} className="text-accent" /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button type="button" className={action} onClick={open} disabled={opening}>
          {opening ? <Loader2 size={13} className="animate-spin" /> : <ExternalLink size={13} />}
          {opening ? 'Finding…' : 'Open paper'}
        </button>
        {known && <span className="ml-auto rounded-sm bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent">In your library</span>}
      </div>
    </div>
  )
}
