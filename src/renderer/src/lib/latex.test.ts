import { describe, expect, it } from 'vitest'
import { markLines, pageSetup, renderLatexPreview } from './latex'

const preview = (content: string, files: Array<{ path: string; content: string }> = [], known: string[] = []) =>
  renderLatexPreview({ entry: 'main.tex', files: [{ path: 'main.tex', content }, ...files], knownKeys: new Set(known), assetUrl: (p) => (p.startsWith('figures/plot') ? `abstract-asset://d1/${p}.png` : null) })

describe('renderLatexPreview', () => {
  it('numbers chapters, sections and equations', () => {
    const { html } = preview('\\chapter{Background}\n\\section{Attention}\n\\begin{equation}x^2\\end{equation}')
    expect(html).toContain('Chapter 1')
    expect(html).toContain('1.1&ensp;Attention</h3>')
    expect(html).toContain('(1.1)')
    expect(html).toContain('class="katex')
  })
  it('resolves \\input files and numbers citations in order', () => {
    const { html, citations, missing } = preview('\\input{sections/a}', [{ path: 'sections/a.tex', content: 'See \\cite{b} and \\cite{a,b}.' }], ['a'])
    expect(citations).toEqual(['b', 'a'])
    expect(missing).toEqual(['b'])
    expect(html).toContain('[1]')
    expect(html).toContain('[2, 1]')
  })
  it('escapes raw HTML in prose', () => {
    expect(preview('<script>alert(1)</script>').html).not.toContain('<script>')
  })
  it('ignores comments', () => {
    expect(preview('visible % hidden').html).not.toContain('hidden')
  })

  it('numbers figures and resolves references written before the label', () => {
    const { html, labels, missingImages } = preview(
      'See Figure~\\ref{fig:plot} and \\ref{fig:none}.\n\n\\begin{figure}[h]\n\\centering\n\\includegraphics[width=0.5\\linewidth]{figures/plot}\n\\caption{Loss \\emph{curve}}\n\\label{fig:plot}\n\\end{figure}\n\n\\includegraphics{figures/gone.png}'
    )
    expect(labels).toEqual({ 'fig:plot': '1' })
    expect(html).toContain('See Figure\u00a0<a class="tex-ref">1</a>')
    expect(html).toContain('<a class="tex-ref">??</a>')
    expect(html).toContain('src="abstract-asset://d1/figures/plot.png"')
    expect(html).toContain('width:50%')
    expect(html).toContain('Figure 1:</span> Loss <em>curve</em>')
    expect(missingImages).toEqual(['figures/gone.png'])
  })
  it('renders tables with rules and multicolumn cells', () => {
    const { html } = preview('\\begin{tabular}{lcr}\n\\toprule\n\\multicolumn{2}{c}{Model} & Score \\\\\n\\midrule\nA & B & 1\\% \\\\\n\\bottomrule\n\\end{tabular}')
    expect(html).toContain('<td colspan="2" style="text-align:center">Model</td>')
    expect(html).toContain('<td style="text-align:right">1%</td>')
    expect(html).toContain('class="tex-rule"')
  })
  it('handles nested lists, nested formatting, footnotes and a table of contents', () => {
    const { html, outline } = preview('\\tableofcontents\n\\section{One}\n\\begin{itemize}\n\\item a\n\\begin{enumerate}\\item b\\end{enumerate}\n\\end{itemize}\n\\textbf{bold \\emph{both}}\\footnote{A note.}')
    expect(html).toContain('<ul><li>a\n<ol><li>b</li></ol></li></ul>')
    expect(html).toContain('<strong>bold <em>both</em></strong>')
    expect(html).toContain('<sup class="tex-fn">1</sup>')
    expect(html).toContain('<ol class="tex-footnotes"><li>A note.</li></ol>')
    expect(html).toContain('<nav class="tex-toc">')
    expect(outline.map((o) => o.title)).toEqual(['One'])
  })

  it('lets \label after a heading name that section, as LaTeX does', () => {
    const { html, labels } = preview('\\section{Intro}\\label{sec:intro}\nSee Section~\\ref{sec:intro}.\n\\subsection{More}\n\\label{sec:more}\n\\ref{sec:more}')
    expect(labels).toEqual({ 'sec:intro': '1', 'sec:more': '1.1' })
    expect(html).toContain('<a class="tex-ref">1</a>')
    expect(html).toContain('<a class="tex-ref">1.1</a>')
  })
  it('numbers each row of align, skipping \nonumber, and honours \tag', () => {
    const { html, labels } = preview('\\begin{align}\na &= b \\label{eq:a} \\\\\nc &= d \\nonumber \\\\\ne &= f \\label{eq:e}\n\\end{align}\n\\begin{equation}x \\tag{$\\star$}\\label{eq:star}\\end{equation}')
    expect(labels).toEqual({ 'eq:a': '1', 'eq:e': '2', 'eq:star': '$\\star$' })
    expect(html).toContain('tex-eq-rows')
  })
  it('letters sections after \appendix', () => {
    const { outline } = preview('\\section{Main}\n\\appendix\n\\section{Proofs}\n\\subsection{Lemma}')
    expect(outline.map((o) => o.number)).toEqual(['1', 'A', 'A.1'])
  })
  it('renders natbib citations with notes and author names', () => {
    const { html } = renderLatexPreview({
      entry: 'main.tex',
      files: [{ path: 'main.tex', content: 'A \\citep[see][p.~3]{vaswani} and \\citet{vaswani} and \\citeauthor{vaswani}.' }],
      knownKeys: new Set(['vaswani']),
      citeInfo: () => ({ author: 'Vaswani et al.', year: '2017' })
    })
    expect(html).toContain('[see 1, p.\u00a03]')
    expect(html).toContain('Vaswani et al. [1]')
  })
  it('resolves ./ paths and starts \include files on a new page', () => {
    const { html } = preview('\\input{./sections/a}\n\\include{sections/a}', [{ path: 'sections/a.tex', content: 'Included.' }])
    expect(html.match(/Included\./g)).toHaveLength(2)
    expect(html.match(/tex-pagebreak/g)).toHaveLength(2)
    expect(html).not.toContain('Missing file')
  })
  it('places the bibliography where \bibliography is written', () => {
    const { html, bibliography } = preview('Text.\n\\bibliography{references}\n\\appendix\n\\section{After}')
    expect(bibliography).toBe(true)
    expect(html.indexOf('<!--abstract-bibliography-->')).toBeLessThan(html.indexOf('After'))
  })
  it('numbers citations by a hand-written thebibliography', () => {
    const { html, missing } = preview('\\cite{b}\n\\begin{thebibliography}{9}\n\\bibitem{a} First.\n\\bibitem{b} Second.\n\\end{thebibliography}')
    expect(html).toContain('[2]')
    expect(html).toContain('tex-bib')
    expect(missing).toEqual([])
  })
})

describe('source marks', () => {
  it('marks top-level lines but not lines inside math, braces or tables', () => {
    const marks: Array<{ file: string; line: number }> = []
    const out = markLines('Text\n$a\n+b$\n\\textbf{x\ny}\n\\begin{tabular}{l}\nA \\\\\n\\end{tabular}\nEnd', 'main.tex', marks)
    expect(marks.map((m) => m.line)).toEqual([1, 2, 4, 6, 9])
    expect(out.split('\n')[2]).toBe('+b$')
  })
  it('maps preview output back to file and line', () => {
    const { html, marks } = renderLatexPreview({
      entry: 'main.tex',
      files: [
        { path: 'main.tex', content: '\\begin{document}\n\\section{One}\nFirst line\nsecond line.\n\n\\input{b}\n\\end{document}' },
        { path: 'b.tex', content: 'From b.' }
      ],
      knownKeys: new Set(),
      sourceMap: true
    })
    const ids = [...html.matchAll(/data-src="(\d+)"/g)].map((m) => marks[Number(m[1])])
    expect(ids).toContainEqual({ file: 'main.tex', line: 2 })
    expect(ids).toContainEqual({ file: 'main.tex', line: 4 })
    expect(ids).toContainEqual({ file: 'b.tex', line: 1 })
    expect(ids).not.toContainEqual({ file: 'main.tex', line: 7 })
    expect(html).toMatch(/<h3[^>]*><span class="src-mark" data-src="\d+"><\/span>1&ensp;One<\/h3>/)
    expect(html).not.toContain('\u0002')
  })
})

describe('pageSetup', () => {
  it('uses LaTeX defaults for letter paper', () => {
    const page = pageSetup('\\documentclass[11pt]{article}')
    expect(page.paper).toBe('letter')
    expect(page.width).toBeCloseTo(816, 0)
    expect(page.height).toBeCloseTo(1056, 0)
    expect(page.textWidth).toBeCloseTo(360 * (96 / 72.27), 0)
    expect(page.columns).toBe(1)
  })
  it('reads the geometry package and two-column layouts', () => {
    const page = pageSetup('\\documentclass[a4paper,twocolumn]{article}\n\\usepackage[margin=2cm]{geometry}')
    expect(page.paper).toBe('a4')
    expect(page.left).toBeCloseTo(75.6, 0)
    expect(page.textWidth).toBeCloseTo(793.7 - 2 * 75.6, 0)
    expect(page.columns).toBe(2)
  })
})
