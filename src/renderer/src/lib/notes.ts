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
