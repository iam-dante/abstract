import { useMemo, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, FileText, PenLine, Search, X } from 'lucide-react'
import { clsx } from 'clsx'
import type { HighlightId, Library, PaperId, DraftId, Project } from '@shared/schema'
import { UNFILED, type IdeaGraph } from '@/lib/ideaGraph'
import { ProjectGlyph } from '@/lib/projectIcons'
import type { Idea, Mention, Source, TextPlace } from '@/lib/ideas'
import { useStore } from '@/state/store'

export type Selection = { kind: 'idea'; key: string } | { kind: 'source'; id: string } | null

interface Props {
  graph: IdeaGraph
  library: Library
  selection: Selection
  trail: string[]
  sourceById: Map<string, Source>
  colorFor: (key: string) => string
  onSelect: (next: Selection, hop?: boolean) => void
  onBridge: (bridge: { ideas: string[]; sources: string[] } | null) => void
  onHoverSource: (id: string | null) => void
  projects: Project[]
  projectColor: Map<string, string>
  /** Opens a project's graph, or the whole library's when null, optionally on one idea. */
  onOpenProject: (projectId: string | null, idea?: string) => void
}

export function IdeaPanel(props: Props): ReactNode {
  const { selection, graph } = props
  const idea = selection?.kind === 'idea' ? graph.ideaByKey.get(selection.key) : undefined
  const source = selection?.kind === 'source' ? props.sourceById.get(selection.id) : undefined
  return (
    <aside className="flex w-[360px] shrink-0 flex-col border-l border-line bg-app" aria-label="Idea details">
      {idea !== undefined ? <IdeaDetail {...props} idea={idea} /> : source !== undefined ? <SourceDetail {...props} source={source} /> : <Overview {...props} />}
    </aside>
  )
}

function Overview({ graph, colorFor, onSelect, sourceById, projects, onBridge, onOpenProject }: Props): ReactNode {
  const project = graph.project === null ? undefined : projects.find((p) => p.id === graph.project)
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const ideas = graph.ideas.filter((i) => q === '' || i.label.toLowerCase().includes(q))
  const sources = q === '' ? [] : graph.sources.filter((s) => s.title.toLowerCase().includes(q)).slice(0, 6)
  const max = Math.max(1, ...graph.ideas.map((i) => i.sources.length))
  return (
    <>
      <div className="border-b border-line p-3">
        <label className="flex items-center gap-2 rounded-md bg-muted px-2.5 py-1.5 text-[13px] focus-within:ring-2 focus-within:ring-accent/30">
          <Search size={14} className="text-fg-subtle" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && ideas[0] !== undefined) onSelect({ kind: 'idea', key: ideas[0].key })
            }}
            placeholder="Find an idea or paper"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-subtle"
            aria-label="Find an idea or paper"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-3">
        {project !== undefined ? (
          <div className="mx-1 mb-4 rounded-lg p-3 hairline">
            <div className="flex items-center gap-2">
              <ProjectGlyph icon={project.icon} color={project.color} size={18} />
              <p className="min-w-0 flex-1 truncate text-[14px] font-semibold">{project.name}</p>
            </div>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-fg-muted">
              The ideas inside this project only: phrases that come up in two or more of its papers and drafts.
            </p>
            <button type="button" onClick={() => onOpenProject(null)} className="mt-2 flex items-center gap-1 text-[12.5px] font-medium text-fg-muted hover:text-fg">
              How it meets your other projects <ArrowRight size={12} />
            </button>
          </div>
        ) : (
          <p className="px-2 pb-3 text-[12.5px] leading-relaxed text-fg-muted">Ideas are phrases that come up in more than one paper or draft. Your highlights, notes and writing count most. Select one to follow it.</p>
        )}
        {q === '' && graph.project === null && graph.meetings.length > 0 && (
          <section className="pb-4">
            <p className="eyebrow px-2 pb-1.5">Where projects meet</p>
            <ul className="flex flex-col gap-1 px-1">
              {graph.meetings.slice(0, 6).map((m) => {
                const a = projects.find((p) => p.id === m.a)
                const b = projects.find((p) => p.id === m.b)
                if (a === undefined || b === undefined) return null
                return (
                  <li key={`${m.a}|${m.b}`}>
                    <button
                      type="button"
                      onClick={() => onSelect({ kind: 'idea', key: m.ideas[0]! })}
                      onPointerEnter={() => onBridge({ ideas: m.ideas, sources: [] })}
                      onPointerLeave={() => onBridge(null)}
                      onFocus={() => onBridge({ ideas: m.ideas, sources: [] })}
                      onBlur={() => onBridge(null)}
                      className="w-full rounded-lg px-2.5 py-2 text-left hairline transition-colors hover:bg-hover"
                    >
                      <span className="flex items-center gap-1.5 text-[13px] font-medium">
                        <ProjectGlyph icon={a.icon} color={a.color} size={14} />
                        <span className="truncate">{a.name}</span>
                        <span className="text-fg-subtle" aria-hidden>
                          ×
                        </span>
                        <ProjectGlyph icon={b.icon} color={b.color} size={14} />
                        <span className="truncate">{b.name}</span>
                        <span className="ml-auto shrink-0 text-[11.5px] font-normal text-fg-subtle tabular-nums">
                          {m.ideas.length} {m.ideas.length === 1 ? 'idea' : 'ideas'}
                        </span>
                      </span>
                      <span className="mt-1 block truncate text-[12px] text-fg-muted">{m.ideas.slice(0, 4).map((k) => graph.ideaByKey.get(k)?.label ?? k).join(' · ')}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
        <p className="eyebrow px-2 pb-1.5">Ideas</p>
        <ul>
          {ideas.map((i) => (
            <li key={i.key}>
              <button type="button" onClick={() => onSelect({ kind: 'idea', key: i.key })} className="group flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-hover">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: colorFor(i.key) }} />
                <span className="min-w-0 flex-1 truncate text-[13px]">{i.label}</span>
                <span className="h-1 w-12 shrink-0 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full" style={{ width: `${(i.sources.length / max) * 100}%`, backgroundColor: colorFor(i.key), opacity: 0.6 }} />
                </span>
                <span className="w-5 shrink-0 text-right text-[11.5px] tabular-nums text-fg-subtle">{i.sources.length}</span>
              </button>
            </li>
          ))}
        </ul>
        {sources.length > 0 && (
          <>
            <p className="eyebrow px-2 pt-3 pb-1.5">Papers and drafts</p>
            {sources.map((s) => (
              <button key={s.id} type="button" onClick={() => onSelect({ kind: 'source', id: s.id })} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-hover">
                <SourceIcon source={sourceById.get(s.id) ?? s} />
                <span className="min-w-0 flex-1 truncate">{s.title}</span>
              </button>
            ))}
          </>
        )}
        {ideas.length === 0 && sources.length === 0 && <p className="px-2 py-4 text-[13px] text-fg-subtle">Nothing matches “{query}”.</p>}
      </div>
    </>
  )
}

function SourceIcon({ source }: { source: Source }): ReactNode {
  return source.kind === 'draft' ? <PenLine size={13} className="shrink-0 text-fg-subtle" /> : <FileText size={13} className="shrink-0 text-fg-subtle" />
}

function Header({ onBack, backLabel, onClose, children }: { onBack: (() => void) | null; backLabel: string; onClose: () => void; children?: ReactNode }): ReactNode {
  return (
    <div className="flex items-center gap-1 border-b border-line px-2 py-2">
      {onBack !== null ? (
        <button type="button" onClick={onBack} className="flex items-center gap-1 rounded-md px-1.5 py-1 text-[12.5px] text-fg-muted hover:bg-hover hover:text-fg">
          <ArrowLeft size={13} /> {backLabel}
        </button>
      ) : (
        <span className="px-1.5 text-[12.5px] text-fg-subtle">{backLabel}</span>
      )}
      <div className="min-w-0 flex-1">{children}</div>
      <button type="button" aria-label="Close" onClick={onClose} className="flex h-7 w-7 items-center justify-center rounded-md text-fg-subtle hover:bg-hover hover:text-fg">
        <X size={14} />
      </button>
    </div>
  )
}

function IdeaDetail({ idea, graph, library, trail, sourceById, colorFor, onSelect, onBridge, onHoverSource, projects, projectColor, onOpenProject }: Props & { idea: Idea }): ReactNode {
  const shares = graph.shares.get(idea.key) ?? []
  const color = colorFor(idea.key)
  const openPaper = useStore((s) => s.openPaper)
  const navigate = useStore((s) => s.navigate)
  const related = useMemo(
    () =>
      graph.links
        .filter((l) => l.a === idea.key || l.b === idea.key)
        .map((l) => ({ key: l.a === idea.key ? l.b : l.a, shared: l.shared, strength: l.strength }))
        .sort((a, b) => b.strength - a.strength),
    [graph.links, idea.key]
  )
  const papers = idea.sources.filter((s) => sourceById.get(s.sourceId)?.kind === 'paper').length
  const drafts = idea.sources.length - papers
  const own = idea.sources.reduce((n, s) => n + s.own, 0)
  const path = trail.slice(-4)

  const open = (sourceId: string, place?: TextPlace): void => {
    const source = sourceById.get(sourceId)
    if (source === undefined) return
    if (source.kind === 'draft') navigate({ kind: 'draft', draftId: sourceId as DraftId })
    else openPaper(sourceId as PaperId, place !== undefined && (place.kind === 'highlight' || place.kind === 'comment') ? (place.highlightId as HighlightId) : null)
  }

  return (
    <>
      <Header onBack={() => onSelect(trail.length > 1 ? { kind: 'idea', key: trail[trail.length - 2]! } : null, false)} backLabel={trail.length > 1 ? 'Back' : 'All ideas'} onClose={() => onSelect(null)} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-4 pt-4 pb-3">
          {path.length > 1 && (
            <nav aria-label="Ideas you followed" className="mb-2 flex flex-wrap items-center gap-1 text-[11.5px] text-fg-subtle">
              {path.map((k, n) => (
                <span key={k} className="flex items-center gap-1">
                  {n > 0 && <span aria-hidden>→</span>}
                  <button type="button" disabled={k === idea.key} onClick={() => onSelect({ kind: 'idea', key: k }, true)} className={clsx('max-w-[120px] truncate', k === idea.key ? 'text-fg-muted' : 'hover:text-fg hover:underline')}>
                    {graph.ideaByKey.get(k)?.label ?? k}
                  </button>
                </span>
              ))}
            </nav>
          )}
          <p className="flex items-center gap-1.5 text-[11.5px] font-medium tracking-[0.04em] uppercase" style={{ color }}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} /> {idea.named ? 'Your tag' : 'Idea'}
          </p>
          <h2 className="mt-1.5 text-[21px] leading-tight font-semibold tracking-[-0.015em]">{idea.label}</h2>
          <p className="mt-1.5 text-[12.5px] text-fg-muted">
            In {papers} {papers === 1 ? 'paper' : 'papers'}
            {drafts > 0 ? ` and ${drafts} ${drafts === 1 ? 'draft' : 'drafts'}` : ''}
            {own > 0 ? ` · ${own} ${own === 1 ? 'mention' : 'mentions'} in your highlights and notes` : ''}
          </p>
        </div>

        {graph.project === null && shares.length > 0 && (
          <section className="px-4 pb-4">
            <h3 className="eyebrow pb-2">{shares.filter((x) => x.projectId !== UNFILED).length > 1 ? 'Crosses these projects' : 'In project'}</h3>
            <div className="flex flex-wrap gap-1.5">
              {shares.map((share) => {
                const p = projects.find((x) => x.id === share.projectId)
                const c = projectColor.get(share.projectId) ?? 'var(--fg-subtle)'
                return p === undefined ? (
                  <span key={share.projectId} className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] text-fg-muted hairline">
                    No project <span className="text-[11px] tabular-nums text-fg-subtle">{share.count}</span>
                  </span>
                ) : (
                  <button
                    key={share.projectId}
                    type="button"
                    onClick={() => onOpenProject(p.id, idea.key)}
                    title={`See ${idea.label} inside ${p.name}`}
                    className="flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1.5 text-[12.5px] transition-[filter] hover:brightness-95"
                    style={{ backgroundColor: `color-mix(in srgb, ${c} 13%, transparent)` }}
                  >
                    <ProjectGlyph icon={p.icon} color={p.color} size={14} />
                    {p.name}
                    <span className="text-[11px] tabular-nums text-fg-subtle">{share.count}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )}
        {graph.project !== null && (
          <div className="px-4 pb-4">
            <button type="button" onClick={() => onOpenProject(null, idea.key)} className="flex items-center gap-1 text-[12.5px] text-fg-muted hover:text-fg">
              See it across all projects <ArrowRight size={12} />
            </button>
          </div>
        )}

        {related.length > 0 && (
          <section className="px-4 pb-4">
            <h3 className="eyebrow pb-2">Meets these ideas</h3>
            <ul className="flex flex-col gap-1">
              {related.map((r) => {
                const other = graph.ideaByKey.get(r.key)
                if (other === undefined) return null
                const c = colorFor(r.key)
                return (
                  <li key={r.key}>
                    <button
                      type="button"
                      onClick={() => onSelect({ kind: 'idea', key: r.key }, true)}
                      onPointerEnter={() => onBridge({ ideas: [r.key], sources: r.shared })}
                      onPointerLeave={() => onBridge(null)}
                      onFocus={() => onBridge({ ideas: [r.key], sources: r.shared })}
                      onBlur={() => onBridge(null)}
                      className="group flex w-full items-center gap-2.5 rounded-md border border-line px-2.5 py-2 text-left transition-colors hover:border-transparent hover:bg-hover"
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium">{other.label}</span>
                        <span className="block truncate text-[11.5px] text-fg-subtle">
                          through {r.shared.length === 1 ? (sourceById.get(r.shared[0]!)?.title ?? '1 source') : `${r.shared.length} shared sources`}
                        </span>
                      </span>
                      <Strength value={r.strength} color={c} />
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <section className="px-4 pb-6">
          <h3 className="eyebrow pb-2">Where it appears</h3>
          <ol className="flex flex-col gap-3">
            {idea.sources.map((s) => {
              const source = sourceById.get(s.sourceId)
              if (source === undefined) return null
              return (
                <li key={s.sourceId} className="rounded-lg bg-surface p-3 shadow-xs" onPointerEnter={() => onHoverSource(s.sourceId)} onPointerLeave={() => onHoverSource(null)}>
                  <button type="button" onClick={() => open(s.sourceId)} className="group flex w-full items-start gap-2 text-left">
                    <span className="mt-0.5">
                      <SourceIcon source={source} />
                    </span>
                    <span className="min-w-0 flex-1 text-[13px] leading-snug font-medium group-hover:underline">{source.title}</span>
                    <ArrowUpRight size={13} className="mt-0.5 shrink-0 text-fg-subtle opacity-0 group-hover:opacity-100" />
                  </button>
                  {s.tagged && <p className="mt-1.5 pl-5 text-[11.5px] text-fg-subtle">Tagged {idea.label}</p>}
                  {s.mentions.slice(0, 3).map((m, n) => (
                    <button key={n} type="button" onClick={() => open(s.sourceId, m.place)} className="mt-2 block w-full rounded-md py-1 pr-1 pl-5 text-left hover:bg-hover">
                      <span className="block text-[10.5px] font-medium tracking-[0.03em] text-fg-subtle uppercase">{placeLabel(m, library)}</span>
                      <span className={clsx('mt-0.5 block text-[12.5px] leading-relaxed', m.place.kind === 'highlight' || m.place.kind === 'comment' || m.place.kind === 'note' || m.place.kind === 'draft' ? 'text-fg' : 'text-fg-muted')}>
                        {m.snippet.before}
                        <mark className="rounded-[2px] px-0.5 text-fg" style={{ backgroundColor: `color-mix(in srgb, ${color} 22%, transparent)` }}>
                          {m.snippet.match}
                        </mark>
                        {m.snippet.after}
                      </span>
                    </button>
                  ))}
                  {s.count > 3 && <p className="mt-1.5 pl-5 text-[11.5px] text-fg-subtle">{s.count} mentions in all</p>}
                </li>
              )
            })}
          </ol>
        </section>
      </div>
    </>
  )
}

function Strength({ value, color }: { value: number; color: string }): ReactNode {
  return (
    <span className="flex shrink-0 items-end gap-[2px]" aria-label={`${Math.round(value * 100)}% overlap`} title="How much of their sources they share">
      {[0.25, 0.5, 0.75].map((t, n) => (
        <span key={t} className="w-[3px] rounded-[1px]" style={{ height: 5 + n * 3, backgroundColor: value >= t - 0.12 ? color : 'var(--line)' }} />
      ))}
    </span>
  )
}

function placeLabel(m: Mention, library: Library): string {
  switch (m.place.kind) {
    case 'highlight': {
      const id = m.place.highlightId
      const page = library.highlights.find((h) => h.id === id)?.page
      return page === undefined ? 'Your highlight' : `Your highlight · page ${page}`
    }
    case 'comment':
      return 'Your comment'
    case 'note':
      return 'Your notes'
    case 'draft':
      return 'Your writing'
    case 'abstract':
      return 'Abstract'
    case 'title':
      return 'Title'
    case 'pages':
      return 'First pages'
  }
}

function SourceDetail({ source, graph, library, sourceById, colorFor, onSelect }: Props & { source: Source }): ReactNode {
  const openPaper = useStore((s) => s.openPaper)
  const navigate = useStore((s) => s.navigate)
  const paper = source.kind === 'paper' ? library.papers.find((p) => p.id === source.id) : undefined
  const ideas = graph.ideas
    .flatMap((i) => {
      const here = i.sources.find((s) => s.sourceId === source.id)
      return here === undefined ? [] : [{ idea: i, count: here.count }]
    })
    .sort((a, b) => b.count - a.count)
  const linked = graph.sourceLinks.filter((l) => l.a === source.id || l.b === source.id).map((l) => (l.a === source.id ? l.b : l.a))
  const meta = paper === undefined ? 'Your writing' : [paper.authors.slice(0, 3).join(', ') + (paper.authors.length > 3 ? ' et al.' : ''), paper.year].filter((x) => x !== '' && x !== null).join(' · ')
  return (
    <>
      <Header onBack={() => onSelect(null)} backLabel="All ideas" onClose={() => onSelect(null)} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <p className="eyebrow flex items-center gap-1.5">
          <SourceIcon source={source} /> {source.kind === 'draft' ? 'Draft' : 'Paper'}
        </p>
        <h2 className="mt-1.5 text-[18px] leading-snug font-semibold tracking-[-0.01em]">{source.title}</h2>
        {meta !== '' && <p className="mt-1 text-[12.5px] text-fg-muted">{meta}</p>}
        <button
          type="button"
          onClick={() => (source.kind === 'draft' ? navigate({ kind: 'draft', draftId: source.id as DraftId }) : openPaper(source.id as PaperId))}
          className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-fg px-3 py-1.5 text-[12.5px] font-medium text-app hover:opacity-90"
        >
          {source.kind === 'draft' ? 'Open draft' : 'Open paper'} <ArrowUpRight size={13} />
        </button>
        <h3 className="eyebrow pt-5 pb-2">Ideas here</h3>
        {ideas.length === 0 ? (
          <p className="text-[12.5px] text-fg-muted">None of the shared ideas appear here yet.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {ideas.map(({ idea, count }) => (
              <button
                key={idea.key}
                type="button"
                onClick={() => onSelect({ kind: 'idea', key: idea.key }, true)}
                className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] transition-colors hover:brightness-95"
                style={{ backgroundColor: `color-mix(in srgb, ${colorFor(idea.key)} 13%, transparent)` }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: colorFor(idea.key) }} />
                {idea.label}
                <span className="text-[11px] text-fg-subtle tabular-nums">{count}</span>
              </button>
            ))}
          </div>
        )}
        {linked.length > 0 && (
          <>
            <h3 className="eyebrow pt-5 pb-2">{source.kind === 'draft' ? 'Cites' : 'Linked or cited'}</h3>
            {linked.map((id) => {
              const s = sourceById.get(id)
              return s === undefined ? null : (
                <button key={id} type="button" onClick={() => onSelect({ kind: 'source', id })} className="flex w-full items-center gap-2 rounded-md px-1 py-1.5 text-left text-[13px] hover:bg-hover">
                  <SourceIcon source={s} />
                  <span className="min-w-0 flex-1 truncate">{s.title}</span>
                </button>
              )
            })}
          </>
        )}
      </div>
    </>
  )
}
