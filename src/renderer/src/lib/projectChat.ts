import { CONTEXT_SIZES, type ContextSize } from '@shared/ai'
import type { Paper, PaperId } from '@shared/schema'
import { paperDetails, tidyLines, type PaperText } from './paperChat'

/** One paper in a multi-paper question, numbered so the model can cite it as [S2, p. 4]. */
export type Source = { n: number; paperId: PaperId; label: string; title: string }

export type ProjectPaper = { paper: Paper; text: PaperText | null }

export type ProjectContext = {
  system: string
  sources: Source[]
  /** Papers whose text could be read; the rest are sent as details only. */
  withText: number
  pagesIncluded: number
  pagesTotal: number
  /** True when every page of every paper fits, so nothing was chosen by relevance. */
  whole: boolean
}

/** Papers in a fixed order (when they were added), so source numbers do not move when a paper is opened. */
export function orderPapers<T extends { paper: Pick<Paper, 'addedAt' | 'id'> }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.paper.addedAt - b.paper.addedAt || a.paper.id.localeCompare(b.paper.id))
}

/** A short name for a paper, like "Vaswani 2017", with a letter added when two papers would share one. */
export function sourceLabels(papers: ReadonlyArray<Pick<Paper, 'authors' | 'year' | 'title'>>): string[] {
  const base = papers.map((p) => {
    const author = p.authors[0]?.trim() ?? ''
    const surname = author === '' ? p.title.split(/\s+/).slice(0, 3).join(' ') : (author.includes(',') ? author.split(',')[0] : author.split(/\s+/).at(-1)) ?? author
    return [surname, p.year].filter((v) => v !== null && v !== '').join(' ')
  })
  const counts = new Map<string, number>()
  for (const label of base) counts.set(label, (counts.get(label) ?? 0) + 1)
  const seen = new Map<string, number>()
  return base.map((label) => {
    if ((counts.get(label) ?? 0) < 2) return label
    const i = seen.get(label) ?? 0
    seen.set(label, i + 1)
    return `${label}${String.fromCharCode(97 + (i % 26))}`
  })
}

const STOPWORDS = new Set(
  'the and for are but not you all any can had her was one our out has have this that with from they will what when where which who why how does did about into than then them these those there their its it’s also more most some such only other each paper papers work study show shows use used using between both over under across while would could should been being were your just like make made very much many'.split(' ')
)

/** Lowercase words worth matching on: at least three letters, not a common word. */
export function terms(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu) ?? []).filter((w) => w.length >= 3 && !STOPWORDS.has(w))
}

/** BM25 scores for each document against the query: how well each page matches the question's words. */
export function bm25(documents: readonly string[][], query: readonly string[]): number[] {
  const k1 = 1.2
  const b = 0.75
  const n = documents.length
  const avg = documents.reduce((s, d) => s + d.length, 0) / Math.max(1, n)
  const unique = [...new Set(query)]
  const df = new Map(unique.map((t) => [t, documents.filter((d) => d.includes(t)).length]))
  return documents.map((doc) => {
    if (doc.length === 0) return 0
    const tf = new Map<string, number>()
    for (const w of doc) tf.set(w, (tf.get(w) ?? 0) + 1)
    let score = 0
    for (const t of unique) {
      const f = tf.get(t) ?? 0
      if (f === 0) continue
      const idf = Math.log(1 + (n - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5))
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * doc.length) / Math.max(1, avg))))
    }
    return score
  })
}

const pageBlock = (page: number, text: string): string => `<page number="${page}">\n${text}\n</page>`

/**
 * The instructions and papers sent with a question about a whole project. When every page fits in the
 * context size, all of it goes; otherwise every paper's details and abstract go, plus the pages that best
 * match the question, then early pages of each paper while room is left.
 */
export function buildProjectContext(project: { name: string; description: string }, items: readonly ProjectPaper[], question: string, size: ContextSize): ProjectContext {
  const budget = CONTEXT_SIZES[size]
  const ordered = orderPapers(items)
  const labels = sourceLabels(ordered.map((i) => i.paper))
  const sources: Source[] = ordered.map((item, i) => ({ n: i + 1, paperId: item.paper.id, label: labels[i] ?? `S${i + 1}`, title: item.paper.title }))

  type Page = { source: number; page: number; text: string; block: string }
  const pages: Page[] = ordered.flatMap((item, i) => (item.text?.pages ?? []).flatMap((text, p) => (text === '' ? [] : [{ source: i, page: p + 1, text, block: pageBlock(p + 1, text) }])))
  const pagesTotal = pages.length

  const header = (item: ProjectPaper, i: number, abstractLimit: number): string => {
    const abstract = item.paper.abstract.trim()
    const short = abstract.length > abstractLimit ? `${abstract.slice(0, abstractLimit).trimEnd()}…` : abstract
    return [`<source id="S${i + 1}">`, ...paperDetails({ ...item.paper, abstract: short })].join('\n')
  }
  const fullHeaders = ordered.map((item, i) => header(item, i, Infinity))
  const whole = fullHeaders.reduce((n, h) => n + h.length + 12, 0) + pages.reduce((n, p) => n + p.block.length + 1, 0) <= budget

  let chosen: Page[]
  let headers: string[]
  if (whole) {
    chosen = pages
    headers = fullHeaders
  } else {
    // Every paper is always named; abstracts shrink when there are many papers and little room.
    const abstractLimit = Math.max(200, Math.min(1500, Math.floor((budget * 0.35) / Math.max(1, ordered.length))))
    headers = ordered.map((item, i) => header(item, i, abstractLimit))
    let room = budget - headers.reduce((n, h) => n + h.length + 12, 0)
    const scores = bm25(
      pages.map((p) => terms(p.text)),
      terms(question)
    )
    const byScore = pages.map((p, i) => ({ p, score: scores[i] ?? 0 })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.p.source - b.p.source || a.p.page - b.p.page)
    // Then early pages of every paper in turn, so an open question ("compare them") still sees each one.
    const byPosition = [...pages].sort((a, b) => a.page - b.page || a.source - b.source)
    const picked = new Set<Page>()
    for (const p of [...byScore.map((x) => x.p), ...byPosition]) {
      if (picked.has(p) || p.block.length + 1 > room) continue
      picked.add(p)
      room -= p.block.length + 1
    }
    chosen = pages.filter((p) => picked.has(p))
  }

  const body = ordered.map((_, i) =>
    [
      headers[i] ?? '',
      ...chosen.filter((p) => p.source === i).map((p) => p.block),
      '</source>'
    ].join('\n')
  )
  const withText = ordered.filter((i) => (i.text?.pages.some((p) => p !== '') ?? false)).length
  const system = tidyLines([
    `You are a research assistant inside Abstract, a PDF reader. The user is working on the project "${project.name}" and asks questions across its papers. Each paper below is a source with an id like S1.`,
    '',
    'How to answer:',
    '- Answer from the papers first. After each claim, cite the source and page in square brackets, like [S2, p. 4], or [S2] when no page applies. Cite several like [S1, p. 3; S4, p. 7]. Never cite as [1] or [p. 4] alone.',
    '- When the question allows, connect the papers: where they agree, disagree, or build on each other.',
    '- If the papers do not cover something, say so plainly, then answer from general knowledge and say that part is not from the papers.',
    '- Lead with the answer. Keep it short: a few sentences or a tight list. Use Markdown for lists, tables and **bold**, and $...$ or $$...$$ for math.',
    whole ? '' : '- Only the pages that best match the question are included, plus every paper’s abstract. If a paper may cover more than what is shown, say so.',
    withText < ordered.length ? '- Some papers have no readable text, so only their details are included.' : '',
    '',
    `<project name="${project.name.replace(/"/g, "'")}">`,
    project.description.trim(),
    '',
    ...body,
    '</project>'
  ])
  return { system, sources, withText, pagesIncluded: chosen.length, pagesTotal, whole }
}
