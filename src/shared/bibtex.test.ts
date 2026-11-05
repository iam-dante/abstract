import { describe, expect, it } from 'vitest'
import { bibtexEntry, bibtexFor, citedKeys } from './bibtex'
import { newPaperId } from './library'
import type { Paper } from './schema'

const longformer: Paper = {
  id: newPaperId(),
  title: 'Longformer: The Long-Document Transformer',
  authors: ['Iz Beltagy', 'Matthew E. Peters'],
  venue: 'arXiv 2020',
  year: 2020,
  citeKey: 'beltagy2020longformer',
  abstract: '',
  projectIds: [],
  tagIds: [],
  status: 'unread',
  progress: 0,
  starred: false,
  pdfFile: null,
  pageCount: 0,
  notes: '',
  addedAt: 0,
  lastOpenedAt: null,
  trashedAt: null
}

describe('citedKeys', () => {
  it('collects keys from every \\cite variant once', () => {
    expect(citedKeys(['see \\cite{a, b} and \\citep[p.~3]{c}', '\\citet{a}'])).toEqual(['a', 'b', 'c'])
  })
})

describe('bibtexFor', () => {
  it('emits only cited papers', () => {
    expect(bibtexFor([longformer], ['nothing cited'])).toBe('')
    const bib = bibtexFor([longformer], ['\\cite{beltagy2020longformer}'])
    expect(bib).toContain('@article{beltagy2020longformer,')
    expect(bib).toContain('author = {Iz Beltagy and Matthew E. Peters}')
  })
  it('escapes LaTeX specials in titles', () => {
    expect(bibtexEntry({ ...longformer, title: 'R&D at 100%' })).toContain('title = {R\\&D at 100\\%}')
  })
})
