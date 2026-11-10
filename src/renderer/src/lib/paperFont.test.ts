import { describe, expect, it } from 'vitest'
import { DEFAULT_PAPER_FONT, fontStackFor } from './paperFont'

describe('fontStackFor', () => {
  it('maps common paper fonts to a matching CSS font', () => {
    expect(fontStackFor('ABCDEF+NimbusRomNo9L-Regu')).toBe(DEFAULT_PAPER_FONT)
    expect(fontStackFor('Times-Roman')).toBe(DEFAULT_PAPER_FONT)
    expect(fontStackFor('XYZABC+CMR10')).toMatch(/^KaTeX_Main/)
    expect(fontStackFor('LMRoman10-Regular')).toMatch(/^KaTeX_Main/)
    expect(fontStackFor('QWERTY+Palatino-Roman')).toMatch(/^Palatino/)
    expect(fontStackFor('ArialMT')).toMatch(/^Helvetica/)
  })

  it('falls back to Times for unknown or missing names', () => {
    expect(fontStackFor('F1')).toBe(DEFAULT_PAPER_FONT)
    expect(fontStackFor('')).toBe(DEFAULT_PAPER_FONT)
  })
})
