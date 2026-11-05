import { describe, expect, it } from 'vitest'
import { formatAuthors, makeCiteKey, newPaperId, newProjectId, queryPapers, statusCounts } from './library'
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
