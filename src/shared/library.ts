import { nanoid } from 'nanoid'
import {
  DraftFileId,
  DraftId,
  HighlightId,
  PaperId,
  ProjectId,
  TagId,
  type Highlight,
  type Library,
  type Paper,
  type ReadingStatus
} from './schema'

export const newPaperId = (): PaperId => PaperId.parse(`p_${nanoid(10)}`)
export const newProjectId = (): ProjectId => ProjectId.parse(`pr_${nanoid(10)}`)
export const newTagId = (): TagId => TagId.parse(`t_${nanoid(10)}`)
export const newHighlightId = (): HighlightId => HighlightId.parse(`h_${nanoid(10)}`)
export const newDraftId = (): DraftId => DraftId.parse(`d_${nanoid(10)}`)
export const newDraftFileId = (): DraftFileId => DraftFileId.parse(`f_${nanoid(10)}`)

const STOPWORDS = new Set(['a', 'an', 'the', 'on', 'of', 'for', 'is', 'and', 'to', 'in', 'with'])

export function makeCiteKey({ authors, year, title }: Pick<Paper, 'authors' | 'year' | 'title'>, taken: ReadonlySet<string>): string {
  const surname = (authors[0] ?? 'anon').trim().split(/\s+/).at(-1) ?? 'anon'
  const word = title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .find((w) => w.length > 0 && !STOPWORDS.has(w)) ?? 'paper'
  const base = `${surname.toLowerCase().replace(/[^a-z]/g, '') || 'anon'}${year ?? ''}${word}`
  if (!taken.has(base)) return base
  for (let suffix = 2; ; suffix++) {
    const candidate = `${base}${suffix}`
    if (!taken.has(candidate)) return candidate
  }
}

export function formatAuthors(authors: readonly string[], max = 3): string {
  if (authors.length === 0) return 'Unknown authors'
  const surnames = authors.map((a) => a.trim().split(/\s+/).at(-1) ?? a)
  return surnames.length > max ? `${surnames.slice(0, max).join(', ')} et al.` : surnames.join(', ')
}

export type PaperFilter = { kind: 'all' } | { kind: 'status'; status: ReadingStatus }

export type PaperQuery = {
  scope:
    | { kind: 'project'; projectId: ProjectId }
    | { kind: 'tag'; tagId: TagId }
    | { kind: 'starred' }
    | { kind: 'recent' }
    | { kind: 'inbox' }
  filter: PaperFilter
  search: string
  sort: 'lastOpened' | 'added' | 'title' | 'year'
}

function inScope(paper: Paper, scope: PaperQuery['scope'], liveProjects: ReadonlySet<ProjectId> | undefined): boolean {
  switch (scope.kind) {
    case 'project':
      return paper.projectIds.includes(scope.projectId)
    case 'tag':
      return paper.tagIds.includes(scope.tagId)
    case 'starred':
      return paper.starred
    case 'recent':
      return paper.lastOpenedAt !== null
    case 'inbox':
      return liveProjects === undefined ? paper.projectIds.length === 0 : !paper.projectIds.some((id) => liveProjects.has(id))
    default: {
      const exhaustive: never = scope
      return exhaustive
    }
  }
}

function matchesSearch(paper: Paper, search: string): boolean {
  const needle = search.trim().toLowerCase()
  if (needle === '') return true
  const haystack = [paper.title, paper.venue, paper.citeKey, ...paper.authors].join(' ').toLowerCase()
  return needle.split(/\s+/).every((term) => haystack.includes(term))
}

const SORTERS: Record<PaperQuery['sort'], (a: Paper, b: Paper) => number> = {
  lastOpened: (a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0) || b.addedAt - a.addedAt,
  added: (a, b) => b.addedAt - a.addedAt,
  title: (a, b) => a.title.localeCompare(b.title),
  year: (a, b) => (b.year ?? 0) - (a.year ?? 0)
}

export function queryPapers(papers: readonly Paper[], query: PaperQuery, liveProjects?: ReadonlySet<ProjectId>): Paper[] {
  return papers
    .filter((p) => p.trashedAt === null)
    .filter((p) => inScope(p, query.scope, liveProjects))
    .filter((p) => query.filter.kind === 'all' || p.status === query.filter.status)
    .filter((p) => matchesSearch(p, query.search))
    .sort(SORTERS[query.sort])
}

export function statusCounts(papers: readonly Paper[]): Record<ReadingStatus | 'all', number> {
  const counts = { all: papers.length, unread: 0, reading: 0, finished: 0 }
  for (const p of papers) counts[p.status]++
  return counts
}

export function highlightsFor(library: Library, paperId: PaperId): Highlight[] {
  return library.highlights.filter((h) => h.paperId === paperId).sort((a, b) => a.page - b.page || (a.rects[0]?.y ?? 0) - (b.rects[0]?.y ?? 0))
}

/** A highlight's category: its own label, or for older highlights the label of its color. '' means none. */
export function highlightLabel(h: Highlight, colorLabels: Library['settings']['highlightLabels']): string {
  return (h.label ?? colorLabels[h.color] ?? '').trim()
}

/** Categories to offer when labelling a highlight: the color labels from settings, then any used in the library. */
export function labelOptions(library: Library): string[] {
  const seen = new Map<string, string>()
  const add = (l: string | undefined): void => {
    const t = (l ?? '').trim()
    if (t !== '' && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t)
  }
  Object.values(library.settings.highlightLabels).forEach(add)
  library.highlights.forEach((h) => add(h.label))
  return [...seen.values()]
}

export function backlinksTo(library: Library, paperId: PaperId): Highlight[] {
  return library.highlights.filter((h) => h.links.includes(paperId))
}

export const livePapers = (library: Library): Paper[] => library.papers.filter((p) => p.trashedAt === null)
export const liveProjects = (library: Library): Library['projects'] => library.projects.filter((p) => p.trashedAt === null)
export const liveDrafts = (library: Library): Library['drafts'] => library.drafts.filter((d) => d.trashedAt === null)
export const liveProjectIds = (library: Library): Set<ProjectId> => new Set(liveProjects(library).map((p) => p.id))

export function moveBefore<T extends { id: string }>(items: readonly T[], movingId: string, targetId: string): T[] {
  if (movingId === targetId) return [...items]
  const moving = items.find((i) => i.id === movingId)
  if (moving === undefined) return [...items]
  const rest = items.filter((i) => i.id !== movingId)
  const at = rest.findIndex((i) => i.id === targetId)
  if (at === -1) return [...rest, moving]
  return [...rest.slice(0, at), moving, ...rest.slice(at)]
}

export function cleanQuote(text: string): string {
  return text
    .replace(/\u00ad/g, '')
    .replace(/(\p{L})-\s+(\p{Ll})/gu, '$1$2')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?)\]])/g, '$1')
    .replace(/([(\[])\s+/g, '$1')
    .trim()
}
