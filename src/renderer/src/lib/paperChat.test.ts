import { describe, expect, it } from 'vitest'
import { buildPaperContext, prepareAnswer, questionWithQuote, splitCitations, tidyPageText } from './paperChat'

describe('preparing answers', () => {
  it('turns LaTeX bracket math into dollar math', () => {
    expect(prepareAnswer('So \\(x^2\\) and \\[ \\frac{a}{b} \\]')).toBe('So $x^2$ and \n$$\n\\frac{a}{b}\n$$\n')
  })
  it('keeps money as text but reads real inline math', () => {
    expect(prepareAnswer('It costs $5 and $10 per run.')).toBe('It costs \\$5 and \\$10 per run.')
    expect(prepareAnswer('Price $5. Then $x^2$ here.')).toBe('Price \\$5. Then $x^2$ here.')
    expect(prepareAnswer('Already \\$5 escaped')).toBe('Already \\$5 escaped')
  })
  it('keeps bracket equations inside list items', () => {
    expect(prepareAnswer('1. Step one:\n   \\[ x = 1 \\]\n2. Two')).toBe('1. Step one:\n   \n   $$\n   x = 1\n   $$\n\n2. Two')
  })
  it('holds back an unfinished display equation while streaming', () => {
    expect(prepareAnswer('So:\n\n$$\n\\frac{a}{', true)).toBe('So:\n\n')
    expect(prepareAnswer('So \\[ \\frac{a}{', true)).toBe('So ')
    expect(prepareAnswer('So:\n\n$$\n\\frac{a}{')).toBe('So:\n\n\\$\\$\n\\frac{a}{')
  })
  it('links page citations but leaves code alone', () => {
    expect(prepareAnswer('See [p. 4] and `a[p. 4]`')).toBe('See [p. 4](#page-4) and `a[p. 4]`')
    expect(prepareAnswer('```\n[p. 2]\n```')).toBe('```\n[p. 2]\n```')
  })
})

const paper = { title: 'Attention Is All You Need', authors: ['Vaswani', 'Shazeer'], year: 2017, venue: 'NeurIPS', abstract: 'Transformers.' }

describe('paper context', () => {
  it('marks every page so answers can cite it', () => {
    const ctx = buildPaperContext(paper, { pages: ['Intro text', '', 'Results'] }, 'standard')
    expect(ctx.system).toContain('<page number="1">\nIntro text\n</page>')
    expect(ctx.system).toContain('<page number="3">\nResults\n</page>')
    expect(ctx.system).toContain('Authors: Vaswani, Shazeer')
    expect(ctx).toMatchObject({ pagesIncluded: 3, pagesTotal: 3, truncated: false, empty: false })
  })

  it('stops at the size budget and says which pages are missing', () => {
    const long = 'x'.repeat(20_000)
    const ctx = buildPaperContext(paper, { pages: [long, long, long] }, 'short')
    expect(ctx.truncated).toBe(true)
    expect(ctx.pagesIncluded).toBe(1)
    expect(ctx.system).toContain('Only pages 1 to 1 of 3')
  })

  it('flags a scanned paper with no text', () => {
    expect(buildPaperContext(paper, { pages: ['', ''] }, 'standard').empty).toBe(true)
  })
})

it('joins words hyphenated across lines', () => {
  expect(tidyPageText('atten-\ntion   is  \n\n\n\nall')).toBe('attention is\n\nall')
})

it('quotes the passage above the question', () => {
  expect(questionWithQuote('Why?', { text: 'line one\nline two', page: 3 })).toBe('> line one\n> line two\n(from page 3)\n\nWhy?')
  expect(questionWithQuote('', { text: 'x', page: 1 })).toContain('Explain this passage.')
})

describe('page citations', () => {
  it('finds single pages, ranges and lists', () => {
    expect(splitCitations('See [p. 4] and [pp. 5-6].')).toEqual([
      { kind: 'text', text: 'See ' },
      { kind: 'cite', label: '4', page: 4 },
      { kind: 'text', text: ' and ' },
      { kind: 'cite', label: '5–6', page: 5 },
      { kind: 'text', text: '.' }
    ])
    expect(splitCitations('[p. 3, p. 7]').filter((s) => s.kind === 'cite')).toHaveLength(2)
  })

  it('leaves other brackets alone', () => {
    expect(splitCitations('array[1] and [12]')).toEqual([{ kind: 'text', text: 'array[1] and [12]' }])
  })
})
