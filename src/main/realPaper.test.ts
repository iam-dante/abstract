import { describe, expect, it } from 'vitest'
import { findPassages } from './realPaper'
import { renderSamplePdf } from './samplePdf'

const paper = {
  title: 'A Test Paper',
  authors: ['Ada Lovelace'],
  venue: 'Test 2026',
  abstract: 'A short abstract for the passage finder.',
  sections: [
    {
      heading: '1 Method',
      paragraphs: [
        'An attention function takes a query and a set of key and value pairs and returns a weighted sum of the values. The weight on each value comes from a compatibility score between the query and the key.',
        'A second paragraph that the test does not look for.'
      ]
    }
  ]
}

describe('findPassages', () => {
  it('finds a passage across line breaks and returns one rectangle per line, close to where it was drawn', async () => {
    const rendered = await renderSamplePdf(paper)
    const target = rendered.boxes.find((b) => b.text.startsWith('An attention function'))
    if (target === undefined) throw new Error('fixture paragraph missing')
    const { pageCount, found } = await findPassages(rendered.bytes, [target.text, 'This sentence is not in the paper.'])
    expect(pageCount).toBe(rendered.pageCount)
    expect(found[1]).toBeNull()
    const hit = found[0]
    expect(hit?.page).toBe(target.page)
    expect(hit?.rects).toHaveLength(target.rects.length)
    hit?.rects.forEach((r, i) => {
      const want = target.rects[i]
      if (want === undefined) throw new Error('missing expected rect')
      expect(r.x).toBeCloseTo(want.x, 2)
      expect(r.y).toBeCloseTo(want.y, 1)
      expect(r.w).toBeCloseTo(want.w, 1)
    })
  })

  it('ignores whitespace and punctuation differences, and finds a passage that starts mid-line', async () => {
    const rendered = await renderSamplePdf(paper)
    const { found } = await findPassages(rendered.bytes, ['takes a QUERY,   and a set of key'])
    expect(found[0]).not.toBeNull()
    // Starts partway through a line, so the first rectangle does not begin at the margin.
    expect(found[0]?.rects[0]?.x ?? 0).toBeGreaterThan(72 / 612 + 0.05)
  })
})
