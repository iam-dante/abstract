import { autocompletion, snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { linter, type Diagnostic } from '@codemirror/lint'
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { EditorState, Prec, RangeSetBuilder, StateEffect, StateField, type Extension, type TransactionSpec } from '@codemirror/state'
import type { CompileIssue } from '@shared/compile'
import { CITE_COMMAND } from '@shared/bibtex'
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
  { label: '\\clearpage', template: '\\clearpage', info: 'Place pending figures and tables, then start a new page' },
  { label: '\\pagebreak', template: '\\pagebreak', info: 'Request a page break' },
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
    const inCite = cc.matchBefore(new RegExp(`${CITE_COMMAND}\\{[^}]*`))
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
  const clean = blankComments(text)
    .replace(/\\verb\*?([^a-zA-Z\s])[^\n]*?\1/g, (m) => ' '.repeat(m.length))
    // Braces inside verbatim blocks are literal text, not groups.
    .replace(/(\\begin\{(verbatim|lstlisting|minted|comment)\*?\}(?:\[[^\]]*\])?(?:\{[^}]*\})?)([\s\S]*?)(\\end\{\2\*?\})/g, (_m, open: string, _name: string, body: string, close: string) => open + body.replace(/[^\n]/g, ' ') + close)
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

  const bibitems = new Set([...clean.matchAll(/\\bibitem(?:\[[^\]]*\])?\{([^}]*)\}/g)].map((m) => (m[1] ?? '').trim()))
  for (const m of clean.matchAll(new RegExp(`${CITE_COMMAND}\\{([^}]*)\\}`, 'g'))) {
    let offset = m.index + m[0].lastIndexOf('{') + 1
    for (const raw of (m[1] ?? '').split(',')) {
      const key = raw.trim()
      const start = offset + raw.indexOf(key)
      if (key !== '' && key !== '*' && !ctx.knownKeys.has(key) && !bibitems.has(key)) problems.push({ from: start, to: start + key.length, severity: 'warning', message: `“${key}” is not in your library. Type @ to pick a paper.` })
      offset += raw.length + 1
    }
  }
  for (const m of clean.matchAll(/\\(?:eq|auto|c|C|page|name)?ref\{([^}]*)\}/g)) {
    const key = (m[1] ?? '').trim()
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

// ---------------------------------------------------------------------------
// Page breaks: a divider above the line where each page of the output begins.

export type PageBreak = { line: number; page: number }

export const setPageBreaks = StateEffect.define<readonly PageBreak[]>()

class PageBreakWidget extends WidgetType {
  constructor(readonly page: number) {
    super()
  }
  eq(other: PageBreakWidget): boolean {
    return other.page === this.page
  }
  toDOM(): HTMLElement {
    const el = document.createElement('div')
    el.className = 'cm-page-break'
    el.setAttribute('aria-label', `Page ${this.page} starts here`)
    el.dataset.page = String(this.page)
    const label = document.createElement('span')
    label.textContent = `Page ${this.page}`
    el.appendChild(label)
    return el
  }
  ignoreEvent(): boolean {
    return true
  }
}

function breakDecorations(state: EditorState, breaks: readonly PageBreak[]): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  const seen = new Set<number>()
  for (const b of [...breaks].sort((a, z) => a.line - z.line || a.page - z.page)) {
    if (b.line < 1 || b.line > state.doc.lines || seen.has(b.line)) continue
    seen.add(b.line)
    const from = state.doc.line(b.line).from
    builder.add(from, from, Decoration.widget({ widget: new PageBreakWidget(b.page), block: true, side: -1 }))
  }
  return builder.finish()
}

export const pageBreakField = StateField.define<{ breaks: readonly PageBreak[]; deco: DecorationSet }>({
  create: () => ({ breaks: [], deco: Decoration.none }),
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setPageBreaks)) return { breaks: e.value, deco: breakDecorations(tr.state, e.value) }
    // Keep dividers on their lines while typing until the next layout arrives.
    return tr.docChanged ? { breaks: value.breaks, deco: value.deco.map(tr.changes) } : value
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.deco)
})

// ---------------------------------------------------------------------------
// Pressing Enter after \begin{name} adds the matching \end{name}, as Overleaf does.

const LIST_ENV = /^(itemize|enumerate|description)$/

export function closeEnvironment(view: EditorView): boolean {
  const spec = closeEnvironmentSpec(view.state)
  if (spec === null) return false
  view.dispatch(spec)
  return true
}

export function closeEnvironmentSpec(state: EditorState): TransactionSpec | null {
  const range = state.selection.main
  if (!range.empty || state.selection.ranges.length > 1) return null
  const line = state.doc.lineAt(range.head)
  let before = line.text.slice(0, range.head - line.from)
  const after = line.text.slice(range.head - line.from)
  // With auto-closed braces the cursor sits before the final }: \begin{itemize|}
  const closingBrace = /^\}\s*$/.test(after) && /\\begin\{[^}]*$/.test(before)
  if (closingBrace) before += '}'
  else if (after.trim() !== '') return null
  const m = /\\begin\{([^}]+)\}(?:\[[^\]]*\]|\{[^}]*\})*\s*$/.exec(before)
  if (m === null) return null
  const name = m[1] ?? ''
  const doc = state.doc.toString()
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const opens = doc.match(new RegExp(`\\\\begin\\{${escaped}\\}`, 'g'))?.length ?? 0
  const closes = doc.match(new RegExp(`\\\\end\\{${escaped}\\}`, 'g'))?.length ?? 0
  if (closes >= opens) return null
  const indent = /^\s*/.exec(line.text)?.[0] ?? ''
  const inner = `${indent}  ${LIST_ENV.test(name) ? '\\item ' : ''}`
  const insert = `${closingBrace ? '}' : ''}\n${inner}\n${indent}\\end{${name}}`
  const caret = range.head + (closingBrace ? 1 : 0) + 1 + inner.length
  return { changes: { from: range.head, to: line.to, insert }, selection: { anchor: caret }, scrollIntoView: true, userEvent: 'input' }
}

// ---------------------------------------------------------------------------
// Spell check prose only: commands, keys, paths and math are skipped.

const NO_SPELL = new RegExp(
  [
    String.raw`\\begin\{(equation|align|gather|multline|eqnarray|displaymath|verbatim|lstlisting|minted|tabular)(\*?)\}[\s\S]*?\\end\{\1\2\}`,
    String.raw`\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\$(?:\\.|[^$\\])*\$|\\\([\s\S]*?\\\)`,
    String.raw`\\(?:cite[a-zA-Z]*|autocite|parencite|textcite|nocite|(?:eq|auto|c|C|page|name)?ref|label|includegraphics|input|include|begin|end|usepackage|documentclass|url|href|bibliography|bibliographystyle|addbibresource|graphicspath|newcommand|renewcommand|newenvironment|hypersetup|geometry)\*?(?:\[[^\]\n]*\])*(?:\{[^}\n]*\})?`,
    String.raw`\\[a-zA-Z@]+\*?`,
    String.raw`%.*`
  ].join('|'),
  'g'
)
const noSpell = Decoration.mark({ attributes: { spellcheck: 'false' } })

function spellDecorations(state: EditorState): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  const text = state.doc.toString()
  for (const m of text.matchAll(NO_SPELL)) if (m[0].length > 0) builder.add(m.index, m.index + m[0].length, noSpell)
  return builder.finish()
}

const spellcheckPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = spellDecorations(view.state)
    }
    update(u: ViewUpdate): void {
      if (u.docChanged) this.decorations = spellDecorations(u.state)
    }
  },
  { decorations: (v) => v.decorations }
)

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
    pageBreakField,
    spellcheckPlugin,
    EditorView.contentAttributes.of({ spellcheck: 'true', autocorrect: 'off', autocapitalize: 'off' }),
    // LaTeX quotes are `` and '', so only brackets close themselves.
    EditorState.languageData.of(() => [{ closeBrackets: { brackets: ['(', '[', '{'] }, commentTokens: { line: '%' } }]),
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
        { key: 'Mod-e', run: () => (ctx.onEquation(), true) },
        { key: 'Enter', run: closeEnvironment }
      ])
    )
  ]
}
