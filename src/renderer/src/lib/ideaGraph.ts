import type { Library } from '@shared/schema'
import { findIdeas, latexProse, type Idea, type IdeaMap, type Source } from './ideas'

/** Turns the library into sources for `findIdeas`. `pages` holds the first pages' text of each PDF. */
export function librarySources(library: Library, pages: ReadonlyMap<string, string>): Source[] {
  const tagName = new Map(library.tags.map((t) => [t.id as string, t.name]))
  const papers: Source[] = library.papers
    .filter((p) => p.trashedAt === null)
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
    .filter((d) => d.trashedAt === null)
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

export interface IdeaGraph extends IdeaMap {
  sources: Source[]
  sourceLinks: SourceLink[]
  groups: Map<string, number>
  ideaByKey: Map<string, Idea>
}

export function buildIdeaGraph(library: Library, pages: ReadonlyMap<string, string>): IdeaGraph {
  const sources = librarySources(library, pages)
  const map = findIdeas(sources)
  return { ...map, sources, sourceLinks: sourceLinks(library), groups: ideaGroups(map), ideaByKey: new Map(map.ideas.map((i) => [i.key, i])) }
}
