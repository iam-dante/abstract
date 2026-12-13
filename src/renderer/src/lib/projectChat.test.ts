import { describe, expect, it } from 'vitest'
import type { Paper, PaperId } from '@shared/schema'
import { bm25, buildProjectContext, orderPapers, sourceLabels, terms } from './projectChat'
import { prepareAnswer, splitCitations } from './paperChat'

const paper = (id: string, over: Partial<Paper> = {}): Paper =>
  ({
    id: id as PaperId,
    title: `Paper ${id}`,
    authors: ['Ada Lovelace'],
    venue: '',
    year: 2020,
    citeKey: id,
    abstract: `Abstract of ${id}.`,
    projectIds: [],
    tagIds: [],
    status: 'unread',
    progress: 0,
    starred: false,
    pdfFile: `${id}.pdf`,
    pageCount: 2,
    notes: '',
    addedAt: 1,
    lastOpenedAt: null,
    trashedAt: null,
    ...over
  }) as Paper

const project = { name: 'Thesis', description: 'Long context models.' }

describe('source labels', () => {
  it('uses the first author surname and year, with letters for clashes', () => {
    expect(sourceLabels([paper('a', { authors: ['Ashish Vaswani'], year: 2017 }), paper('b', { authors: ['Beltagy, Iz'], year: 2020 }), paper('c', { authors: [], year: null, title: 'Flash attention is fast' })])).toEqual([
      'Vaswani 2017',
      'Beltagy 2020',
      'Flash attention is'
    ])
    expect(sourceLabels([paper('a'), paper('b')])).toEqual(['Lovelace 2020a', 'Lovelace 2020b'])
  })

  it('keeps a stable order by date added, not last opened', () => {
    const items = [{ paper: paper('b', { addedAt: 5, lastOpenedAt: 99 }) }, { paper: paper('a', { addedAt: 2 }) }]
    expect(orderPapers(items).map((i) => i.paper.id)).toEqual(['a', 'b'])
  })
})

describe('matching pages to a question', () => {
  it('drops short and common words', () => {
    expect(terms('What is the sparse attention in Longformer?')).toEqual(['sparse', 'attention', 'longformer'])
  })

  it('ranks the page that mentions the question words first', () => {
    const scores = bm25([terms('recurrent networks and gating'), terms('sparse attention window sparse'), terms('')], terms('sparse attention'))
    expect(scores[1]).toBeGreaterThan(scores[0] ?? 0)
    expect(scores[2]).toBe(0)
  })
})

describe('project context', () => {
  const items = [
    { paper: paper('a', { title: 'Attention', addedAt: 1 }), text: { pages: ['Self-attention replaces recurrence.', 'Results on translation.'] } },
    { paper: paper('b', { title: 'Longformer', addedAt: 2, authors: ['Iz Beltagy'] }), text: { pages: ['Sliding window attention for long documents.', 'Global tokens.'] } },
    { paper: paper('c', { title: 'Scanned', addedAt: 3, pdfFile: null }), text: null }
  ]

  it('sends every page when the project fits, tagged by source', () => {
    const context = buildProjectContext(project, items, 'anything', 'standard')
    expect(context.whole).toBe(true)
    expect(context.sources.map((s) => s.label)).toEqual(['Lovelace 2020a', 'Beltagy 2020', 'Lovelace 2020b'])
    expect(context.system).toContain('<source id="S2">')
    expect(context.system).toContain('Sliding window attention')
    expect(context.system).toContain('[S2, p. 4]')
    expect(context.withText).toBe(2)
    expect(context.system).toContain('only their details are included')
    expect(context.pagesIncluded).toBe(4)
  })

  it('picks the pages that match the question when the project does not fit', () => {
    const long = (word: string): string => `${word} `.repeat(4000)
    const big = [
      { paper: paper('a', { addedAt: 1 }), text: { pages: [long('recurrence'), long('translation')] } },
      { paper: paper('b', { addedAt: 2 }), text: { pages: [long('window'), long('sparse')] } }
    ]
    const context = buildProjectContext(project, big, 'How does the sparse pattern work?', 'short')
    expect(context.whole).toBe(false)
    expect(context.system.length).toBeLessThanOrEqual(34_000)
    expect(context.system).toContain('sparse sparse')
    expect(context.system).not.toContain('translation translation')
    // Every paper is still named, even when none of its pages fit.
    expect(context.system).toContain('<source id="S1">')
    expect(context.system).toContain('Only the pages that best match')
  })
})

describe('source citations', () => {
  it('reads one or several sources, with or without pages', () => {
    expect(splitCitations('See [S2, p. 4] and [S1; S3, pp. 2-3].')).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'source', source: 2, label: '4', page: 4 },
      { kind: 'text', text: ' and ' },
      { kind: 'source', source: 1, label: '', page: null },
      { kind: 'source', source: 3, label: '2–3', page: 2 },
      { kind: 'text', text: '.' }
    ])
  })

  it('turns them into links the chat shows as chips', () => {
    expect(prepareAnswer('Yes [S2, p. 4].')).toBe('Yes [S2 p. 4](#src-2-4).')
    expect(prepareAnswer('Yes [S3].')).toBe('Yes [S3](#src-3).')
    expect(prepareAnswer('A reference [12] stays.')).toBe('A reference [12] stays.')
  })
})
