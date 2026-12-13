import type { Library, ProjectId } from '@shared/schema'
import { findIdeas, latexProse, type Idea, type IdeaMap, type Source } from './ideas'

/** Turns the library into sources for `findIdeas`. `pages` holds the first pages' text of each PDF. */
export function librarySources(library: Library, pages: ReadonlyMap<string, string>, project: ProjectId | null = null): Source[] {
  const tagName = new Map(library.tags.map((t) => [t.id as string, t.name]))
  const papers: Source[] = library.papers
    .filter((p) => p.trashedAt === null && (project === null || p.projectIds.includes(project)))
    .map((p) => {
      const highlights = library.highlights.filter((h) => h.paperId === p.id)
      return {
        id: p.id,
        kind: 'paper',
        title: p.title,
        tags: p.tagIds.flatMap((id) => tagName.get(id) ?? []),
        texts: [
          { text: p.title, place: { kind: 'title' } },
          { text: p.abstract, place: { kind: 'abstract' } },
          // The first pages stand in for a missing abstract; when there is one, it says it better.
          { text: p.pdfFile === null || p.abstract.trim() !== '' ? '' : (pages.get(p.pdfFile) ?? ''), place: { kind: 'pages' } },
          { text: p.notes, place: { kind: 'note' } },
          ...highlights.map((h) => ({ text: h.text, place: { kind: 'highlight' as const, highlightId: h.id } })),
          ...highlights.filter((h) => h.comment.trim() !== '').map((h) => ({ text: h.comment, place: { kind: 'comment' as const, highlightId: h.id } }))
        ]
      }
    })
  const drafts: Source[] = library.drafts
    .filter((d) => d.trashedAt === null && (project === null || d.projectId === project))
    .map((d) => ({
      id: d.id,
      kind: 'draft',
      title: d.title,
      texts: d.files.filter((f) => /\.(tex|md|txt|bib)$/i.test(f.path) && !/\.bib$/i.test(f.path)).map((f) => ({ text: latexProse(f.content), place: { kind: 'draft' as const, fileId: f.id } }))
    }))
  return [...papers, ...drafts]
}

/** Links that the user made themselves: a draft citing a paper, or a highlight linked to another paper. */
export interface SourceLink {
  a: string
  b: string
  kind: 'cites' | 'linked'
}

export function sourceLinks(library: Library): SourceLink[] {
  const live = new Set(library.papers.filter((p) => p.trashedAt === null).map((p) => p.id as string))
  const byKey = new Map(library.papers.filter((p) => live.has(p.id)).map((p) => [p.citeKey, p.id as string]))
  const out = new Map<string, SourceLink>()
  for (const d of library.drafts.filter((x) => x.trashedAt === null)) {
    for (const f of d.files) {
      for (const m of f.content.matchAll(/\\[a-zA-Z]*cite[a-zA-Z]*\*?(?:\[[^\]]*\]){0,2}\{([^}]*)\}/g)) {
        for (const key of (m[1] ?? '').split(',')) {
          const paper = byKey.get(key.trim())
          if (paper !== undefined) out.set(`${d.id}>${paper}`, { a: d.id, b: paper, kind: 'cites' })
        }
      }
    }
  }
  for (const h of library.highlights) {
    for (const to of h.links) {
      if (!live.has(h.paperId) || !live.has(to) || h.paperId === to) continue
      const [a, b] = [h.paperId as string, to as string].sort()
      out.set(`${a}~${b}`, { a: a!, b: b!, kind: 'linked' })
    }
  }
  return [...out.values()]
}

/**
 * Groups ideas that travel together, by label propagation over the idea links. Returns the
 * group number of each idea, largest group first.
 */
export function ideaGroups(map: IdeaMap): Map<string, number> {
  const label = new Map(map.ideas.map((i, n) => [i.key, n]))
  const neighbours = new Map<string, Array<{ key: string; w: number }>>()
  for (const l of map.links) {
    neighbours.set(l.a, [...(neighbours.get(l.a) ?? []), { key: l.b, w: l.strength }])
    neighbours.set(l.b, [...(neighbours.get(l.b) ?? []), { key: l.a, w: l.strength }])
  }
  // Only the two strongest ties vote, or a well-connected library melts into one group.
  for (const [key, list] of neighbours) neighbours.set(key, [...list].sort((a, b) => b.w - a.w).slice(0, 2))
  for (let round = 0; round < 12; round++) {
    let changed = false
    for (const idea of map.ideas) {
      const votes = new Map<number, number>()
      for (const n of neighbours.get(idea.key) ?? []) {
        const l = label.get(n.key)!
        votes.set(l, (votes.get(l) ?? 0) + n.w)
      }
      if (votes.size === 0) continue
      const best = [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0]
      if (best !== label.get(idea.key)) {
        label.set(idea.key, best)
        changed = true
      }
    }
    if (!changed) break
  }
  const sizes = new Map<number, number>()
  for (const l of label.values()) sizes.set(l, (sizes.get(l) ?? 0) + 1)
  const order = [...sizes.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([l]) => l)
  return new Map([...label.entries()].map(([key, l]) => [key, order.indexOf(l)]))
}

/** A source with no project counts under this key. */
export const UNFILED = ''

export interface ProjectShare {
  projectId: string
  /** Sources in that project where the idea appears. */
  count: number
}

/** Two projects and the ideas they have in common, most shared first. */
export interface ProjectMeeting {
  a: string
  b: string
  ideas: string[]
}

export interface IdeaGraph extends IdeaMap {
  /** The project this graph covers, or null for the whole library. */
  project: ProjectId | null
  sources: Source[]
  sourceLinks: SourceLink[]
  groups: Map<string, number>
  ideaByKey: Map<string, Idea>
  /** The projects of each source; drafts have at most one. */
  projectsOf: Map<string, string[]>
  /** Which projects each idea turns up in, largest share first. */
  shares: Map<string, ProjectShare[]>
  meetings: ProjectMeeting[]
}

/** Where the projects of a library meet: pairs of projects and the ideas found in both. */
export function projectMeetings(ideas: Idea[], shares: Map<string, ProjectShare[]>): ProjectMeeting[] {
  const pairs = new Map<string, { a: string; b: string; ideas: Array<{ key: string; weight: number }> }>()
  for (const idea of ideas) {
    const here = (shares.get(idea.key) ?? []).filter((s) => s.projectId !== UNFILED)
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const [a, b] = [here[i]!, here[j]!].sort((x, y) => x.projectId.localeCompare(y.projectId))
        const id = `${a!.projectId}|${b!.projectId}`
        const pair = pairs.get(id) ?? { a: a!.projectId, b: b!.projectId, ideas: [] }
        pair.ideas.push({ key: idea.key, weight: Math.min(a!.count, b!.count) })
        pairs.set(id, pair)
      }
    }
  }
  return [...pairs.values()]
    .map((p) => ({ a: p.a, b: p.b, ideas: p.ideas.sort((x, y) => y.weight - x.weight).map((x) => x.key) }))
    .sort((x, y) => y.ideas.length - x.ideas.length || x.a.localeCompare(y.a))
}

export function buildIdeaGraph(library: Library, pages: ReadonlyMap<string, string>, project: ProjectId | null = null): IdeaGraph {
  const sources = librarySources(library, pages, project)
  const map = findIdeas(sources)
  const ids = new Set(sources.map((s) => s.id))
  const liveProjects = new Set(library.projects.filter((p) => p.trashedAt === null).map((p) => p.id as string))
  const projectsOf = new Map<string, string[]>()
  for (const p of library.papers) if (ids.has(p.id)) projectsOf.set(p.id, p.projectIds.filter((id) => liveProjects.has(id)))
  for (const d of library.drafts) if (ids.has(d.id)) projectsOf.set(d.id, d.projectId !== null && liveProjects.has(d.projectId) ? [d.projectId] : [])
  const shares = new Map<string, ProjectShare[]>()
  for (const idea of map.ideas) {
    const count = new Map<string, number>()
    for (const s of idea.sources) {
      const list = projectsOf.get(s.sourceId) ?? []
      for (const id of list.length === 0 ? [UNFILED] : list) count.set(id, (count.get(id) ?? 0) + 1)
    }
    shares.set(idea.key, [...count.entries()].map(([projectId, n]) => ({ projectId, count: n })).sort((a, b) => b.count - a.count || a.projectId.localeCompare(b.projectId)))
  }
  return {
    ...map,
    project,
    sources,
    sourceLinks: sourceLinks(library).filter((l) => ids.has(l.a) && ids.has(l.b)),
    groups: ideaGroups(map),
    ideaByKey: new Map(map.ideas.map((i) => [i.key, i])),
    projectsOf,
    shares,
    meetings: project === null ? projectMeetings(map.ideas, shares) : []
  }
}
