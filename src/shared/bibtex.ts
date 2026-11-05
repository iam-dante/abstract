import type { Paper } from './schema'

const escape = (value: string): string => value.replace(/([{}%&#_$])/g, '\\$1')

export function bibtexEntry(paper: Paper): string {
  const fields: Array<[string, string]> = [
    ['title', `{${escape(paper.title)}}`],
    ['author', `{${paper.authors.map(escape).join(' and ') || 'Unknown'}}`]
  ]
  if (paper.year !== null) fields.push(['year', `{${paper.year}}`])
  if (paper.venue !== '') fields.push([/arxiv/i.test(paper.venue) ? 'journal' : 'booktitle', `{${escape(paper.venue)}}`])
  const kind = /arxiv/i.test(paper.venue) || paper.venue === '' ? 'article' : 'inproceedings'
  return `@${kind}{${paper.citeKey},\n${fields.map(([k, v]) => `  ${k} = ${v}`).join(',\n')}\n}`
}

export function citedKeys(sources: readonly string[]): string[] {
  const keys = new Set<string>()
  for (const source of sources) {
    for (const match of source.matchAll(/\\cite[pt]?\*?(?:\[[^\]]*\])?\{([^}]*)\}/g)) {
      for (const key of (match[1] ?? '').split(',')) {
        const trimmed = key.trim()
        if (trimmed !== '') keys.add(trimmed)
      }
    }
  }
  return [...keys]
}

export function bibtexFor(papers: readonly Paper[], sources: readonly string[]): string {
  const wanted = new Set(citedKeys(sources))
  return papers
    .filter((p) => wanted.has(p.citeKey))
    .map(bibtexEntry)
    .join('\n\n')
}
