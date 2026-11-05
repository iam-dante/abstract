import { describe, expect, it } from 'vitest'
import { newPaperId } from '@shared/library'
import type { Paper } from '@shared/schema'
import { rankPapers } from './citeSearch'

const paper = (title: string, authors: string[], year: number, citeKey: string, over: Partial<Paper> = {}): Paper => ({
  id: newPaperId(), title, authors, venue: '', year, citeKey, abstract: '', projectIds: [], tagIds: [], status: 'unread', progress: 0,
  starred: false, pdfFile: null, pageCount: 0, notes: '', addedAt: 0, lastOpenedAt: null, trashedAt: null, ...over
})

const library = [
  paper('Attention Is All You Need', ['Ashish Vaswani'], 2017, 'vaswani2017attention'),
  paper('Longformer: The Long-Document Transformer', ['Iz Beltagy'], 2020, 'beltagy2020longformer'),
  paper('FlashAttention', ['Tri Dao'], 2022, 'dao2022flashattention'),
  paper('Deleted', ['Someone'], 2020, 'gone2020', { trashedAt: 1 })
]

describe('rankPapers', () => {
  it('matches by author surname, title word or year', () => {
    expect(rankPapers(library, 'beltagy')[0]?.citeKey).toBe('beltagy2020longformer')
    expect(rankPapers(library, 'flash')[0]?.citeKey).toBe('dao2022flashattention')
    expect(rankPapers(library, 'long 2020').map((p) => p.citeKey)).toEqual(['beltagy2020longformer'])
  })
  it('requires every term and skips trashed papers', () => {
    expect(rankPapers(library, 'vaswani 2020')).toEqual([])
    expect(rankPapers(library, 'gone')).toEqual([])
  })
})
