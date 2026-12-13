import { describe, expect, it } from 'vitest'
import { cleanQuote, formatAuthors, makeCiteKey, moveBefore, newPaperId, newProjectId, queryPapers, statusCounts } from './library'
import type { Paper } from './schema'

const project = newProjectId()
const paper = (over: Partial<Paper>): Paper => ({
  id: newPaperId(),
  title: 'Untitled',
  authors: [],
  venue: '',
  year: null,
  citeKey: 'k',
  abstract: '',
  projectIds: [project],
  tagIds: [],
  status: 'unread',
  progress: 0,
  starred: false,
  pdfFile: null,
  pageCount: 0,
  notes: '',
  addedAt: 0,
  lastOpenedAt: null,
  trashedAt: null,
  ...over
})

describe('makeCiteKey', () => {
  it('builds surname + year + first meaningful title word', () => {
    expect(makeCiteKey({ authors: ['Ashish Vaswani'], year: 2017, title: 'Attention Is All You Need' }, new Set())).toBe('vaswani2017attention')
  })
  it('skips stopwords and disambiguates collisions', () => {
    const taken = new Set(['dao2022flashattention'])
    expect(makeCiteKey({ authors: ['Tri Dao'], year: 2022, title: 'FlashAttention: Fast' }, taken)).toBe('dao2022flashattention2')
    expect(makeCiteKey({ authors: [], year: null, title: 'The Big Bird' }, new Set())).toBe('anonbig')
  })
})

describe('queryPapers', () => {
  const papers = [
    paper({ title: 'Longformer', authors: ['Iz Beltagy'], status: 'finished', addedAt: 1 }),
    paper({ title: 'Big Bird', authors: ['Manzil Zaheer'], status: 'reading', addedAt: 2 }),
    paper({ title: 'Mamba', authors: ['Albert Gu'], projectIds: [], addedAt: 3 })
  ]

  it('scopes to a project and filters by status', () => {
    const result = queryPapers(papers, { scope: { kind: 'project', projectId: project }, filter: { kind: 'status', status: 'reading' }, search: '', sort: 'added' })
    expect(result.map((p) => p.title)).toEqual(['Big Bird'])
  })
  it('matches every search term across title and authors', () => {
    const result = queryPapers(papers, { scope: { kind: 'project', projectId: project }, filter: { kind: 'all' }, search: 'beltagy long', sort: 'title' })
    expect(result.map((p) => p.title)).toEqual(['Longformer'])
  })
  it('treats papers without a project as the inbox', () => {
    const result = queryPapers(papers, { scope: { kind: 'inbox' }, filter: { kind: 'all' }, search: '', sort: 'added' })
    expect(result.map((p) => p.title)).toEqual(['Mamba'])
  })
  it('counts statuses', () => {
    expect(statusCounts(papers)).toEqual({ all: 3, unread: 1, reading: 1, finished: 1 })
  })
})

describe('formatAuthors', () => {
  it('abbreviates long author lists', () => {
    expect(formatAuthors(['A One', 'B Two', 'C Three', 'D Four'])).toBe('One, Two, Three et al.')
  })
})

describe('trash', () => {
  it('hides trashed papers from every scope', () => {
    const papers = [paper({ title: 'Kept' }), paper({ title: 'Gone', trashedAt: 5 })]
    expect(queryPapers(papers, { scope: { kind: 'project', projectId: project }, filter: { kind: 'all' }, search: '', sort: 'title' }).map((p) => p.title)).toEqual(['Kept'])
  })
  it('treats papers whose projects are all trashed as inbox', () => {
    const papers = [paper({ title: 'Orphan' })]
    expect(queryPapers(papers, { scope: { kind: 'inbox' }, filter: { kind: 'all' }, search: '', sort: 'title' }, new Set()).map((p) => p.title)).toEqual(['Orphan'])
  })
})

describe('moveBefore', () => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  it('moves an item in front of the drop target', () => {
    expect(moveBefore(items, 'c', 'a').map((i) => i.id)).toEqual(['c', 'a', 'b'])
    expect(moveBefore(items, 'a', 'c').map((i) => i.id)).toEqual(['b', 'a', 'c'])
  })
})

describe('cleanQuote', () => {
  it('joins hyphenated line breaks and collapses whitespace from PDF text', () => {
    expect(cleanQuote('  dot-product atten-\n tion is much   faster ,\n and more  memory-efficient . ')).toBe('dot-product attention is much faster, and more memory-efficient.')
  })
})

describe('drafts in the trash', () => {
  it('older libraries without trashedAt on drafts still load, and liveDrafts skips trashed ones', async () => {
    const { Library } = await import('./schema')
    const { liveDrafts } = await import('./library')
    const draft = { id: 'd1', title: 'Old', template: 'blank', projectId: null, files: [{ id: 'f1', path: 'main.tex', content: '' }], updatedAt: 1 }
    const settings = { theme: 'light', accent: 'blue', readingFont: 'serif', pageTint: 'white', highlightLabels: { yellow: '', green: '', blue: '', pink: '', purple: '' }, storage: { kind: 'local' } }
    const lib = Library.parse({ version: 1, projects: [], tags: [], papers: [], highlights: [], drafts: [draft, { ...draft, id: 'd2', trashedAt: 5 }], settings })
    expect(lib.drafts[0]?.trashedAt).toBeNull()
    expect(liveDrafts(lib).map((d) => d.id)).toEqual(['d1'])
  })
})

describe('comparison tables', () => {
  it('libraries saved before comparison tables still load, with none', async () => {
    const { Library } = await import('./schema')
    const settings = { theme: 'light', accent: 'blue', readingFont: 'serif', pageTint: 'white', highlightLabels: { yellow: '', green: '', blue: '', pink: '', purple: '' }, storage: { kind: 'local' } }
    const lib = Library.parse({ version: 1, projects: [], tags: [], papers: [], highlights: [], drafts: [], settings })
    expect(lib.comparisons).toEqual([])
    const table = { projectId: 'p1', columns: [{ id: 'c', name: 'Method', prompt: '' }], cells: { a: { c: { text: 'Attention', at: 1 } } } }
    const withTable = Library.parse({ ...lib, comparisons: [table] })
    expect(withTable.comparisons[0]?.cells.a?.c).toEqual({ text: 'Attention', pages: [], edited: false, model: '', at: 1 })
  })
})

describe('highlight categories', () => {
  it("uses the highlight's own label, falls back to its color's label only when it has none", async () => {
    const { highlightLabel } = await import('./library')
    const colors = { yellow: 'Key claim', green: '', blue: '', pink: '', purple: '' }
    const h = { color: 'yellow' } as Parameters<typeof highlightLabel>[0]
    expect(highlightLabel(h, colors)).toBe('Key claim')
    expect(highlightLabel({ ...h, label: '' }, colors)).toBe('')
    expect(highlightLabel({ ...h, label: ' Surprising ' }, colors)).toBe('Surprising')
  })

  it('offers color labels then labels in use, once each whatever the case', async () => {
    const { labelOptions } = await import('./library')
    const library = {
      settings: { highlightLabels: { yellow: 'Key claim', green: 'Evidence', blue: '', pink: '', purple: '' } },
      highlights: [{ label: 'evidence' }, { label: 'Surprising' }, {}, { label: '  ' }]
    } as unknown as Parameters<typeof labelOptions>[0]
    expect(labelOptions(library)).toEqual(['Key claim', 'Evidence', 'Surprising'])
  })
})
