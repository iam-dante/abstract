import { useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { Highlighter, Link2 } from 'lucide-react'
import { HIGHLIGHT_COLORS, type HighlightColor } from '@shared/schema'
import { highlightLabel } from '@shared/library'
import { HIGHLIGHT_HEX } from '@/lib/colors'
import { TopBar } from '@/components/TopBar'
import { useLibrary, useStore } from '@/state/store'

export function HighlightsView(): ReactNode {
  const library = useLibrary()
  const openPaper = useStore((s) => s.openPaper)
  const [color, setColor] = useState<HighlightColor | null>(null)
  const highlights = library.highlights.filter((h) => color === null || h.color === color).sort((a, b) => b.createdAt - a.createdAt)
  const byPaper = library.papers.map((p) => ({ paper: p, items: highlights.filter((h) => h.paperId === p.id) })).filter((g) => g.items.length > 0)

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <TopBar />
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[820px] px-12 pt-6 pb-16">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Highlighter size={22} />
          </div>
          <h1 className="page-title">All highlights</h1>
          <p className="mt-2 text-[14px] text-fg-muted">Every passage you marked, grouped by paper.</p>
          <div className="mt-5 flex items-center gap-1.5 border-b border-line pb-3">
            <button type="button" onClick={() => setColor(null)} className={clsx('h-7 rounded-md px-2.5 text-[12px]', color === null ? 'bg-muted font-medium' : 'text-fg-muted')}>
              All <span className="text-fg-subtle">{library.highlights.length}</span>
            </button>
            {HIGHLIGHT_COLORS.map((c) => (
              <button key={c} type="button" onClick={() => setColor(c)} className={clsx('flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12px]', color === c ? 'bg-muted font-medium' : 'text-fg-muted')}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: HIGHLIGHT_HEX[c] }} />
                {library.settings.highlightLabels[c]}
              </button>
            ))}
          </div>
          {byPaper.length === 0 && <p className="mt-8 text-center text-[13px] text-fg-subtle">No highlights yet. Open a paper and select some text.</p>}
          {byPaper.map(({ paper, items }) => (
            <section key={paper.id} className="mt-7">
              <button type="button" onClick={() => openPaper(paper.id)} className="text-[14px] font-semibold hover:text-accent">
                {paper.title}
              </button>
              <div className="mt-2 space-y-3">
                {items.map((h) => (
                  <button key={h.id} type="button" onClick={() => openPaper(paper.id, h.id)} className="block w-full border-l-[3px] pl-3 text-left" style={{ borderColor: HIGHLIGHT_HEX[h.color] }}>
                    <p className="highlight-quote text-[15px] leading-[1.5]">“{h.text}”</p>
                    {h.comment !== '' && <p className="mt-1 text-[13px] text-fg-muted">{h.comment}</p>}
                    <span className="mt-1 flex items-center gap-2 text-[11px] text-fg-subtle">
                      p. {h.page}
                      {((label) => label !== '' && <span>· {label}</span>)(highlightLabel(h, library.settings.highlightLabels))}
                      {h.links.length > 0 && (
                        <span className="flex items-center gap-1">
                          <Link2 size={11} /> {h.links.length} linked
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
