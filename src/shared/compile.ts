import type { SyncData } from './synctex'

export type CompileIssue = {
  severity: 'error' | 'warning'
  file: string | null
  line: number | null
  message: string
  hint: string | null
}

export type CompileResult =
  | { kind: 'ok'; pdf: Uint8Array; issues: CompileIssue[]; log: string; durationMs: number; engine: string; synctex: SyncData | null }
  | { kind: 'failed'; issues: CompileIssue[]; log: string; durationMs: number; engine: string }
  | { kind: 'no-engine' }

export type EngineInfo = { name: 'tectonic' | 'latexmk'; path: string; version: string } | null

const HINTS: Array<[RegExp, string]> = [
  [/Undefined control sequence/i, 'Abstract does not know this command. Check the spelling, or add the \\usepackage line that defines it.'],
  [/Missing \$ inserted/i, 'A math symbol such as _ or ^ is outside math mode. Wrap the formula in $ … $.'],
  [/File `?([^'`]+)'? not found/i, 'A file is missing. Check the name in \\input, \\includegraphics or \\usepackage.'],
  [/Missing \} inserted|Extra \}|Missing \{ inserted/i, 'The braces { } do not match. Look for one that was opened and never closed.'],
  [/\\begin\{([^}]*)\} .*ended by \\end\{([^}]*)\}/i, 'An environment was closed with the wrong \\end. Each \\begin{x} needs a matching \\end{x}.'],
  [/Environment (\S+) undefined/i, 'This environment does not exist. Check the spelling, or load the package that defines it.'],
  [/Misplaced alignment tab character &/i, 'An & appears outside a table or align block. Write \\& for a literal ampersand.'],
  [/Citation .* undefined/i, 'This cite key is not in references.bib. Pick a paper with @ in the editor to cite it.'],
  [/Reference .* undefined/i, 'This \\ref points to a \\label that does not exist yet.'],
  [/Overfull \\hbox/i, 'A line is too wide for the page. Usually harmless; long URLs and wide tables cause it.'],
  [/Paragraph ended before/i, 'A command argument runs into a blank line. A closing brace is probably missing.'],
  [/Too many \}'s/i, 'There is an extra closing brace }.'],
  [/Emergency stop/i, 'TeX stopped early because of the error above.']
]

export function hintFor(message: string): string | null {
  return HINTS.find(([pattern]) => pattern.test(message))?.[1] ?? null
}

const FILE_LINE = /^(?:(error|warning):\s+)(?:\.\/)?([^\s:][^:]*):(\d+):\s*(.+)$|^(?:\.\/)?([^\s:][^:]*\.(?:tex|bib|sty|cls)):(\d+):\s*(.+)$/
const BARE = /^(error|warning):\s+(.+)$/
const LATEX_WARNING = /^(?:LaTeX|Package \w+) Warning: (.+?)(?: on input line (\d+))?\.?$/

export function parseCompileOutput(output: string): CompileIssue[] {
  const issues: CompileIssue[] = []
  const texErrors: Array<{ message: string; line: number | null }> = []
  const seen = new Set<string>()
  const push = (issue: Omit<CompileIssue, 'hint'>): void => {
    const key = `${issue.severity}|${issue.file}|${issue.line}|${issue.message}`
    if (seen.has(key)) return
    seen.add(key)
    issues.push({ ...issue, hint: hintFor(issue.message) })
  }
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '') continue
    if (line.startsWith('! ')) {
      texErrors.push({ message: line.slice(2).replace(/\.$/, ''), line: null })
      continue
    }
    const location = /^l\.(\d+)\s/.exec(line)
    const lastError = texErrors.at(-1)
    if (location !== null && lastError !== undefined && lastError.line === null) lastError.line = Number(location[1])
    const fl = FILE_LINE.exec(line)
    if (fl !== null) {
      const file = fl[2] ?? fl[5] ?? null
      push({ severity: fl[1] === 'warning' ? 'warning' : 'error', file, line: Number(fl[3] ?? fl[6]), message: (fl[4] ?? fl[7] ?? '').replace(/\.$/, '') })
      continue
    }
    const lw = LATEX_WARNING.exec(line)
    if (lw !== null) {
      if (/Label\(s\) may have changed|There were undefined references|Rerun to get|Empty `thebibliography'/i.test(lw[1] ?? '')) continue
      push({ severity: 'warning', file: null, line: lw[2] === undefined ? null : Number(lw[2]), message: lw[1] ?? '' })
      continue
    }
    const bare = BARE.exec(line)
    if (bare !== null) {
      const message = bare[2] ?? ''
      if (/Empty `thebibliography'|halted on potentially-recoverable error|engine had an (unrecoverable )?error|something bad happened inside|warnings were issued by the|accessing absolute path|use --print and\/or --keep-logs/i.test(message)) continue
      push({ severity: bare[1] === 'warning' ? 'warning' : 'error', file: null, line: null, message })
    }
  }
  for (const error of texErrors) {
    if (!issues.some((i) => i.severity === 'error' && i.message === error.message && (error.line === null || i.line === error.line))) {
      push({ severity: 'error', file: null, line: error.line, message: error.message })
    }
  }
  return issues
}
