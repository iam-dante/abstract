import { describe, expect, it } from 'vitest'
import { hitTest, mergeLines, normalizeRects } from './rects'

describe('normalizeRects', () => {
  const page = { left: 100, top: 50, width: 600, height: 800 }
  it('converts client rects to page fractions and drops ones outside the page', () => {
    const rects = normalizeRects(
      [
        { left: 160, top: 130, width: 300, height: 16 },
        { left: 900, top: 130, width: 30, height: 16 },
        { left: 160, top: 130, width: 0.5, height: 16 }
      ],
      page
    )
    expect(rects).toEqual([{ x: 0.1, y: 0.1, w: 0.5, h: 0.02 }])
  })
})

describe('mergeLines', () => {
  it('joins adjacent spans on one line but keeps separate lines apart', () => {
    const merged = mergeLines([
      { x: 0.1, y: 0.1, w: 0.2, h: 0.02 },
      { x: 0.305, y: 0.101, w: 0.2, h: 0.02 },
      { x: 0.1, y: 0.13, w: 0.4, h: 0.02 }
    ])
    expect(merged).toHaveLength(2)
    expect(merged[0]?.w).toBeCloseTo(0.405)
  })
})

describe('hitTest', () => {
  it('finds a point inside any rect', () => {
    expect(hitTest([{ x: 0.1, y: 0.1, w: 0.2, h: 0.1 }], 0.15, 0.15)).toBe(true)
    expect(hitTest([{ x: 0.1, y: 0.1, w: 0.2, h: 0.1 }], 0.5, 0.15)).toBe(false)
  })
})
