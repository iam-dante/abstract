import type { Paper } from '@shared/schema'

const normalize = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')

export function rankPapers(papers: readonly Paper[], query: string): Paper[] {
  const terms = normalize(query).split(/[\s,]+/).filter((t) => t !== '')
  const live = papers.filter((p) => p.trashedAt === null)
  if (terms.length === 0) return [...live].sort((a, b) => (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt))
  const scored = live.flatMap((paper) => {
    const key = normalize(paper.citeKey)
    const title = normalize(paper.title)
    const authors = normalize(paper.authors.join(' '))
    const year = String(paper.year ?? '')
    let score = 0
    for (const term of terms) {
      if (key.startsWith(term)) score += 6
      else if (authors.split(/\s+/).some((w) => w.startsWith(term))) score += 5
      else if (year.startsWith(term)) score += 4
      else if (title.split(/[^a-z0-9]+/).some((w) => w.startsWith(term))) score += 3
      else if (`${key} ${title} ${authors}`.includes(term)) score += 1
      else return []
    }
    return [{ paper, score }]
  })
  return scored.sort((a, b) => b.score - a.score || a.paper.title.localeCompare(b.paper.title)).map((s) => s.paper)
}
