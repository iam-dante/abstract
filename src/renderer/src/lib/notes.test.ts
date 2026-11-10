import { describe, expect, it } from 'vitest'
import { parseNotes, tidyNote } from './notes'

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

describe('tidyNote', () => {
  it('drops trailing spaces and empty lines left after pressing Enter', () => {
    expect(tidyNote('First idea   \n\n\n\nSecond idea\t\n\n\n')).toBe('First idea\n\nSecond idea')
  })

  it('removes empty lines at the start and keeps single line breaks and indentation', () => {
    expect(tidyNote('\n\n## Heading\n- a\n  - nested  \nline')).toBe('## Heading\n- a\n  - nested\nline')
  })

  it('turns a note of only whitespace into an empty note', () => {
    expect(tidyNote('  \n \n\t')).toBe('')
  })

  it('normalizes Windows line endings', () => {
    expect(tidyNote('a\r\n\r\n\r\nb')).toBe('a\n\nb')
  })
})
