export type NoteBlock =
  | { kind: 'heading'; level: 2 | 3; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] }

export function parseNotes(source: string): NoteBlock[] {
  const blocks: NoteBlock[] = []
  for (const raw of source.split('\n')) {
    const line = raw.trimEnd()
    const last = blocks.at(-1)
    const heading = /^(#{2,3})\s+(.*)$/.exec(line)
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line)
    if (heading !== null) blocks.push({ kind: 'heading', level: heading[1] === '##' ? 2 : 3, text: heading[2] ?? '' })
    else if (bullet !== null) {
      if (last?.kind === 'list') last.items.push(bullet[1] ?? '')
      else blocks.push({ kind: 'list', items: [bullet[1] ?? ''] })
    } else if (line.trim() === '') continue
    else if (last?.kind === 'paragraph') last.text = `${last.text} ${line.trim()}`
    else blocks.push({ kind: 'paragraph', text: line.trim() })
  }
  return blocks
}

/**
 * Cleans a note when the user leaves the field: removes spaces at the ends of lines, keeps at
 * most one empty line between paragraphs, and drops empty lines at the start and end. Line
 * breaks the user typed on purpose inside a paragraph stay.
 */
export function tidyNote(source: string): string {
  return source
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t ]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '')
}
