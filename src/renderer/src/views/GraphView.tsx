import { useMemo, useState, type ReactNode } from 'react'
import { Network } from 'lucide-react'
import { SWATCH_HEX } from '@/lib/colors'
import { TopBar } from '@/components/TopBar'
import { useLibrary, useStore } from '@/state/store'

export function GraphView(): ReactNode {
  const library = useLibrary()
  const openPaper = useStore((s) => s.openPaper)
  const [hover, setHover] = useState<string | null>(null)

  const { nodes, edges } = useMemo(() => {
    const ordered = [...library.papers].sort((a, b) => (a.projectIds[0] ?? '').localeCompare(b.projectIds[0] ?? ''))
    const cx = 400
    const cy = 300
    const radius = 230
    const nodes = ordered.map((paper, i) => {
      const angle = (i / Math.max(1, ordered.length)) * Math.PI * 2 - Math.PI / 2
      const project = library.projects.find((p) => paper.projectIds.includes(p.id))
      const degree = library.highlights.filter((h) => h.paperId === paper.id || h.links.includes(paper.id)).length
      return { paper, x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle), r: 6 + Math.min(10, degree * 2), color: SWATCH_HEX[project?.color ?? 'gray'] }
    })
    const byId = new Map(nodes.map((n) => [n.paper.id, n]))
    const edges = library.highlights.flatMap((h) =>
      h.links.flatMap((to) => {
        const a = byId.get(h.paperId)
        const b = byId.get(to)
        return a !== undefined && b !== undefined ? [{ key: `${h.id}-${to}`, a, b }] : []
      })
    )
    return { nodes, edges }
  }, [library])

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <TopBar />
      <div className="px-12 pt-6">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Network size={22} />
        </div>
        <h1 className="text-[30px] font-bold tracking-[-0.01em]">Knowledge graph</h1>
        <p className="mt-2 text-[14px] text-fg-muted">Papers connected by the highlights you linked. Larger dots have more highlights and links. Click a paper to open it.</p>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <svg viewBox="0 0 800 600" className="h-full max-h-[620px] w-full">
          {edges.map((e) => (
            <path key={e.key} d={`M${e.a.x},${e.a.y} Q400,300 ${e.b.x},${e.b.y}`} fill="none" stroke="var(--accent)" strokeOpacity={hover === null || hover === e.a.paper.id || hover === e.b.paper.id ? 0.55 : 0.12} strokeWidth={1.5} />
          ))}
          {nodes.map((n) => {
            const anchor = n.x < 380 ? 'end' : n.x > 420 ? 'start' : 'middle'
            const dx = anchor === 'end' ? -n.r - 6 : anchor === 'start' ? n.r + 6 : 0
            return (
              <g key={n.paper.id} onMouseEnter={() => setHover(n.paper.id)} onMouseLeave={() => setHover(null)} onClick={() => openPaper(n.paper.id)} className="cursor-pointer">
                <circle cx={n.x} cy={n.y} r={n.r} fill={n.color} fillOpacity={0.85} stroke="var(--surface)" strokeWidth={2} />
                <text x={n.x + dx} y={n.y + 4} textAnchor={anchor} fontSize={11} fill={hover === n.paper.id ? 'var(--fg)' : 'var(--fg-muted)'}>
                  {n.paper.title.length > 34 ? `${n.paper.title.slice(0, 32)}…` : n.paper.title}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
