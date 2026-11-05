import { autocompletion, snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { linter, type Diagnostic } from '@codemirror/lint'
import { keymap, type EditorView } from '@codemirror/view'
import { Prec, type Extension } from '@codemirror/state'
import type { CompileIssue } from '@shared/compile'
import { formatAuthors } from '@shared/library'
import type { Paper } from '@shared/schema'
import { rankPapers } from './citeSearch'

export type EditorContext = {
  papers: readonly Paper[]
  labels: () => readonly string[]
  assets: () => readonly string[]
  issues: () => readonly CompileIssue[]
  currentPath: () => string
}

const COMMANDS: Array<{ label: string; template: string; info: string }> = [
  { label: '\\section', template: '\\section{${title}}', info: 'Numbered section' },
  { label: '\\subsection', template: '\\subsection{${title}}', info: 'Numbered subsection' },
  { label: '\\subsubsection', template: '\\subsubsection{${title}}', info: 'Third-level heading' },
  { label: '\\paragraph', template: '\\paragraph{${title}}', info: 'Run-in bold heading' },
  { label: '\\textbf', template: '\\textbf{${text}}', info: 'Bold' },
  { label: '\\emph', template: '\\emph{${text}}', info: 'Emphasis (italic)' },
  { label: '\\textit', template: '\\textit{${text}}', info: 'Italic' },
  { label: '\\texttt', template: '\\texttt{${code}}', info: 'Monospace' },
  { label: '\\underline', template: '\\underline{${text}}', info: 'Underline' },
  { label: '\\cite', template: '\\cite{${key}}', info: 'Cite a paper (or type @)' },
  { label: '\\ref', template: '\\ref{${label}}', info: 'Reference a label' },
  { label: '\\eqref', template: '\\eqref{${label}}', info: 'Reference an equation' },
  { label: '\\label', template: '\\label{${sec:name}}', info: 'Name this item for \\ref' },
  { label: '\\footnote', template: '\\footnote{${text}}', info: 'Footnote' },
  { label: '\\url', template: '\\url{${https://}}', info: 'Link' },
  { label: '\\href', template: '\\href{${https://}}{${text}}', info: 'Link with text' },
  { label: '\\includegraphics', template: '\\includegraphics[width=0.8\\linewidth]{${figures/}}', info: 'Image' },
  { label: '\\frac', template: '\\frac{${a}}{${b}}', info: 'Fraction' },
  { label: '\\sqrt', template: '\\sqrt{${x}}', info: 'Square root' },
  { label: '\\sum', template: '\\sum_{${i=1}}^{${n}}', info: 'Sum' },
  { label: '\\mathbb', template: '\\mathbb{${R}}', info: 'Blackboard bold' },
  { label: '\\mathcal', template: '\\mathcal{${O}}', info: 'Calligraphic' },
  { label: '\\maketitle', template: '\\maketitle', info: 'Print title, author, date' },
  { label: '\\tableofcontents', template: '\\tableofcontents', info: 'Table of contents' },
  { label: '\\newpage', template: '\\newpage', info: 'Page break' },
  { label: '\\usepackage', template: '\\usepackage{${package}}', info: 'Load a package (preamble)' },
  { label: '\\input', template: '\\input{${sections/}}', info: 'Include another file' }
]

const ENVIRONMENTS: Record<string, string> = {
  itemize: '\\begin{itemize}\n  \\item ${first}\n  \\item ${second}\n\\end{itemize}',
  enumerate: '\\begin{enumerate}\n  \\item ${first}\n  \\item ${second}\n\\end{enumerate}',
  equation: '\\begin{equation}\n  ${x}\n  \\label{eq:${name}}\n\\end{equation}',
  'equation*': '\\begin{equation*}\n  ${x}\n\\end{equation*}',
  align: '\\begin{align}\n  ${a} &= ${b} \\\\\\\\\n  ${c} &= ${d}\n\\end{align}',
  figure: '\\begin{figure}[ht]\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{${figures/}}\n  \\caption{${Caption}}\n  \\label{fig:${name}}\n\\end{figure}',
  table: '\\begin{table}[ht]\n  \\centering\n  \\caption{${Caption}}\n  \\label{tab:${name}}\n  \\begin{tabular}{lcc}\n    \\toprule\n    ${A} & B & C \\\\\\\\\n    \\midrule\n    1 & 2 & 3 \\\\\\\\\n    \\bottomrule\n  \\end{tabular}\n\\end{table}',
  tabular: '\\begin{tabular}{${lcc}}\n  ${A} & B & C \\\\\\\\\n\\end{tabular}',
  abstract: '\\begin{abstract}\n  ${Summary}\n\\end{abstract}',
  quote: '\\begin{quote}\n  ${text}\n\\end{quote}',
  center: '\\begin{center}\n  ${text}\n\\end{center}',
  theorem: '\\begin{theorem}\n  ${statement}\n\\end{theorem}',
  proof: '\\begin{proof}\n  ${argument}\n\\end{proof}',
  description: '\\begin{description}\n  \\item[${Term}] ${definition}\n\\end{description}',
  verbatim: '\\begin{verbatim}\n${code}\n\\end{verbatim}'
}

function paperOption(p: Paper, apply: string): Completion {
  return { label: p.citeKey, displayLabel: p.title, detail: `${formatAuthors(p.authors, 1)} ${p.year ?? ''}`, apply, type: 'text' }
}

function completions(ctx: EditorContext) {
  return (cc: CompletionContext): CompletionResult | null => {
    const inCite = cc.matchBefore(/\\cite[pt]?\*?(?:\[[^\]]*\])?\{[^}]*/)
    if (inCite !== null) {
      const inside = inCite.text.slice(inCite.text.indexOf('{') + 1)
      const query = inside.slice(inside.lastIndexOf(',') + 1).trimStart()
      const closing = cc.state.sliceDoc(cc.pos, cc.pos + 1) === '}'
      return { from: inCite.to - query.length, filter: false, options: rankPapers(ctx.papers, query).slice(0, 30).map((p) => paperOption(p, closing ? p.citeKey : `${p.citeKey}}`)) }
    }
    const inRef = cc.matchBefore(/\\(?:eq|auto|c|C|page)?ref\{[^}]*/)
    if (inRef !== null) {
      const query = inRef.text.slice(inRef.text.indexOf('{') + 1)
      const closing = cc.state.sliceDoc(cc.pos, cc.pos + 1) === '}'
      return { from: inRef.to - query.length, options: ctx.labels().map((l) => ({ label: l, apply: closing ? l : `${l}}`, type: 'variable', detail: l.split(':')[0] })) }
    }
    const inGraphic = cc.matchBefore(/\\includegraphics(?:\[[^\]]*\])?\{[^}]*/)
    if (inGraphic !== null) {
      const query = inGraphic.text.slice(inGraphic.text.indexOf('{') + 1)
      const closing = cc.state.sliceDoc(cc.pos, cc.pos + 1) === '}'
      return { from: inGraphic.to - query.length, options: ctx.assets().map((a) => ({ label: a, apply: closing ? a : `${a}}`, type: 'constant' })) }
    }
    const inBegin = cc.matchBefore(/\\begin\{[a-z*]*/)
    if (inBegin !== null) {
      return {
        from: inBegin.from,
        options: Object.entries(ENVIRONMENTS).map(([name, body]) => snippetCompletion(body, { label: `\\begin{${name}}`, type: 'keyword', detail: 'environment' }))
      }
    }
    const at = cc.matchBefore(/(^|[\s(\[{~])@[^\s@]*/)
    if (at !== null) {
      const index = at.text.lastIndexOf('@')
      return { from: at.from + index, filter: false, options: rankPapers(ctx.papers, at.text.slice(index + 1).replace(/[-_]/g, ' ')).slice(0, 30).map((p) => paperOption(p, `\\cite{${p.citeKey}}`)) }
    }
    const command = cc.matchBefore(/\\[a-zA-Z]*/)
    if (command === null || (command.text === '\\' && !cc.explicit && command.from === command.to)) return null
    return {
      from: command.from,
      options: [
        ...COMMANDS.map((c) => snippetCompletion(c.template, { label: c.label, detail: c.info, type: 'function' })),
        ...Object.entries(ENVIRONMENTS).map(([name, body]) => snippetCompletion(body, { label: `\\begin{${name}}`, detail: 'environment', type: 'keyword' }))
      ]
    }
  }
}

export const blankComments = (src: string): string => src.replace(/(^|[^\\])(%.*)$/gm, (_m, before: string, comment: string) => before + ' '.repeat(comment.length))

export type Problem = { from: number; to: number; severity: 'error' | 'warning'; message: string }

export function findProblems(text: string, ctx: { knownKeys: ReadonlySet<string>; labels: ReadonlySet<string>; assets: readonly string[] }): Problem[] {
  const problems: Problem[] = []
  const clean = blankComments(text).replace(/\\verb(.)[\s\S]*?\1/g, (m) => ' '.repeat(m.length))
  const stack: Array<{ pos: number }> = []
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (ch === '\\') {
      i++
      continue
    }
    if (ch === '{') stack.push({ pos: i })
    else if (ch === '}') {
      if (stack.pop() === undefined) problems.push({ from: i, to: i + 1, severity: 'error', message: 'This } has no matching {.' })
    }
  }
  for (const open of stack) problems.push({ from: open.pos, to: open.pos + 1, severity: 'error', message: 'This { is never closed.' })

  const envs: Array<{ name: string; pos: number; len: number }> = []
  for (const m of clean.matchAll(/\\(begin|end)\{([^}]*)\}/g)) {
    const name = m[2] ?? ''
    const pos = m.index
    if (m[1] === 'begin') envs.push({ name, pos, len: m[0].length })
    else {
      const top = envs.pop()
      if (top === undefined) problems.push({ from: pos, to: pos + m[0].length, severity: 'error', message: `\\end{${name}} has no matching \\begin{${name}}.` })
      else if (top.name !== name) problems.push({ from: pos, to: pos + m[0].length, severity: 'error', message: `\\begin{${top.name}} is closed by \\end{${name}}. They must match.` })
    }
  }
  for (const open of envs) problems.push({ from: open.pos, to: open.pos + open.len, severity: 'error', message: `\\begin{${open.name}} is never closed with \\end{${open.name}}.` })

  for (const m of clean.matchAll(/\\cite[pt]?\*?(?:\[[^\]]*\])?\{([^}]*)\}/g)) {
    let offset = m.index + m[0].indexOf('{') + 1
    for (const raw of (m[1] ?? '').split(',')) {
      const key = raw.trim()
      const start = offset + raw.indexOf(key)
      if (key !== '' && !ctx.knownKeys.has(key)) problems.push({ from: start, to: start + key.length, severity: 'warning', message: `“${key}” is not in your library. Type @ to pick a paper.` })
      offset += raw.length + 1
    }
  }
  for (const m of clean.matchAll(/\\(?:eq|auto|c|C|page)?ref\{([^}]*)\}/g)) {
    const key = m[1] ?? ''
    if (!ctx.labels.has(key)) {
      const start = m.index + m[0].indexOf('{') + 1
      problems.push({ from: start, to: start + key.length, severity: 'warning', message: `No \\label{${key}} exists yet.` })
    }
  }
  for (const m of clean.matchAll(/\\includegraphics(?:\[[^\]]*\])?\{([^}]*)\}/g)) {
    const path = (m[1] ?? '').trim()
    if (!ctx.assets.some((a) => a === path || a.replace(/\.[^.]+$/, '') === path)) {
      const start = m.index + m[0].indexOf('{') + 1
      problems.push({ from: start, to: start + path.length, severity: 'warning', message: `Image “${path}” is not in this draft. Add it from the Images panel.` })
    }
  }
  return problems
}

export function latexExtensions(ctx: EditorContext & { knownKeys: () => ReadonlySet<string>; onCompile: () => void; onEquation: () => void }): Extension[] {
  const wrapWith = (before: string, after: string) => (view: EditorView): boolean => {
    const { from, to } = view.state.selection.main
    const text = view.state.sliceDoc(from, to)
    view.dispatch({ changes: { from, to, insert: `${before}${text}${after}` }, selection: text === '' ? { anchor: from + before.length } : { anchor: from + before.length, head: from + before.length + text.length } })
    return true
  }
  const toggleComment = (view: EditorView): boolean => {
    const { state } = view
    const lines = new Set<number>()
    for (const r of state.selection.ranges) for (let l = state.doc.lineAt(r.from).number; l <= state.doc.lineAt(r.to).number; l++) lines.add(l)
    const all = [...lines].map((n) => state.doc.line(n))
    const commented = all.every((l) => /^\s*%/.test(l.text) || l.text.trim() === '')
    view.dispatch({
      changes: all.map((l) => {
        if (commented) {
          const m = /^(\s*)% ?/.exec(l.text)
          return m === null ? { from: l.from, to: l.from } : { from: l.from + (m[1]?.length ?? 0), to: l.from + m[0].length }
        }
        return { from: l.from, insert: '% ' }
      })
    })
    return true
  }
  return [
    autocompletion({ override: [completions(ctx)], icons: false, activateOnTyping: true }),
    linter(
      (view) => {
        const diagnostics: Diagnostic[] = findProblems(view.state.doc.toString(), { knownKeys: ctx.knownKeys(), labels: new Set(ctx.labels()), assets: ctx.assets() })
        const path = ctx.currentPath()
        for (const issue of ctx.issues()) {
          if (issue.file === null || issue.line === null) continue
          if (issue.file !== path && `${issue.file}.tex` !== path && issue.file !== `./${path}`) continue
          if (issue.line < 1 || issue.line > view.state.doc.lines) continue
          const line = view.state.doc.line(issue.line)
          diagnostics.push({ from: line.from, to: Math.max(line.from, line.to), severity: issue.severity, message: issue.hint === null ? issue.message : `${issue.message} — ${issue.hint}`, source: 'compiler' })
        }
        return diagnostics
      },
      { delay: 400 }
    ),
    Prec.high(
      keymap.of([
        { key: 'Mod-b', run: wrapWith('\\textbf{', '}') },
        { key: 'Mod-i', run: wrapWith('\\emph{', '}') },
        { key: 'Mod-/', run: toggleComment },
        { key: 'Mod-s', run: () => (ctx.onCompile(), true) },
        { key: 'Mod-Enter', run: () => (ctx.onCompile(), true) },
        { key: 'Mod-e', run: () => (ctx.onEquation(), true) }
      ])
    )
  ]
}
