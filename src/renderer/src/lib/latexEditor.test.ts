import { describe, expect, it } from 'vitest'
import { EditorState } from '@codemirror/state'
import { closeEnvironmentSpec, findProblems } from './latexEditor'

const ctx = { knownKeys: new Set(['vaswani2017attention']), labels: new Set(['fig:a']), assets: ['figures/plot.png'] }

describe('findProblems', () => {
  it('finds unbalanced braces and mismatched environments', () => {
    const messages = findProblems('\\textbf{open\n\\begin{itemize}\n\\item x\n\\end{enumerate}\n}}', ctx).map((p) => p.message)
    expect(messages).toContain('\\begin{itemize} is closed by \\end{enumerate}. They must match.')
    expect(messages).toContain('This } has no matching {.')
  })
  it('flags unknown cite keys, refs and images but accepts known ones', () => {
    const problems = findProblems('\\cite{vaswani2017attention, nobody} \\ref{fig:a} \\ref{fig:b} \\includegraphics{figures/plot} \\includegraphics{figures/gone}', ctx)
    expect(problems.map((p) => p.message)).toEqual([
      '“nobody” is not in your library. Type @ to pick a paper.',
      'No \\label{fig:b} exists yet.',
      'Image “figures/gone” is not in this draft. Add it from the Images panel.'
    ])
    const text = '\\cite{vaswani2017attention, nobody}'
    const cite = problems[0]
    expect(text.slice(cite?.from, cite?.to)).toBe('nobody')
  })
  it('ignores braces in comments and escaped braces', () => {
    expect(findProblems('% { not code\n\\{ literal', ctx)).toEqual([])
  })
  it('reports positions in the original text even after comments', () => {
    const text = '% a long comment line\n% another one\nok }'
    const [problem] = findProblems(text, ctx)
    expect(text.slice(problem?.from, problem?.to)).toBe('}')
    expect(text.slice(0, problem?.from).split('\n').length).toBe(3)
  })

  it('ignores braces inside verbatim and understands natbib and bibitem keys', () => {
    expect(findProblems('\\begin{verbatim}\nif (x) { y\n\\end{verbatim}', ctx)).toEqual([])
    expect(findProblems('\\citep[see][p. 2]{vaswani2017attention} \\citet{mine}\n\\bibitem{mine} Me.', ctx)).toEqual([])
  })
})

describe('closeEnvironment', () => {
  const run = (doc: string, pos: number): string | null => {
    const state = EditorState.create({ doc, selection: { anchor: pos } })
    const spec = closeEnvironmentSpec(state)
    return spec === null ? null : state.update(spec).state.doc.toString()
  }
  it('adds the matching \\end and an \\item for lists', () => {
    expect(run('\\begin{itemize}', 15)).toBe('\\begin{itemize}\n  \\item \n\\end{itemize}')
    expect(run('  \\begin{proof}', 15)).toBe('  \\begin{proof}\n    \n  \\end{proof}')
  })
  it('works with an auto-closed brace after the cursor', () => {
    expect(run('\\begin{quote}', 12)).toBe('\\begin{quote}\n  \n\\end{quote}')
  })
  it('does nothing when the environment is already closed', () => {
    expect(run('\\begin{quote}\nx\n\\end{quote}', 13)).toBeNull()
  })
})
