import { describe, expect, it } from 'vitest'
import { renderLatexPreview } from './latex'

const preview = (content: string, files: Array<{ path: string; content: string }> = [], known: string[] = []) =>
  renderLatexPreview({ entry: 'main.tex', files: [{ path: 'main.tex', content }, ...files], knownKeys: new Set(known), assetUrl: (p) => (p.startsWith('figures/plot') ? `pyra-asset://d1/${p}.png` : null) })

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
    expect(html).toContain('src="pyra-asset://d1/figures/plot.png"')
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
})
