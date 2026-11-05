import { describe, expect, it } from 'vitest'
import { parseNotes } from './notes'

describe('parseNotes', () => {
  it('groups headings, wrapped paragraphs and bullet lists', () => {
    expect(parseNotes('## Core\nline one\nline two\n\n- a\n- b\n### Sub')).toEqual([
      { kind: 'heading', level: 2, text: 'Core' },
      { kind: 'paragraph', text: 'line one line two' },
      { kind: 'list', items: ['a', 'b'] },
      { kind: 'heading', level: 3, text: 'Sub' }
    ])
  })
})
