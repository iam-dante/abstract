import { describe, expect, it } from 'vitest'
import { renderLatexPreview } from './latex'

const preview = (content: string, files: Array<{ path: string; content: string }> = [], known: string[] = []) =>
  renderLatexPreview({ entry: 'main.tex', files: [{ path: 'main.tex', content }, ...files], knownKeys: new Set(known) })

describe('renderLatexPreview', () => {
  it('numbers chapters, sections and equations', () => {
    const { html } = preview('\\chapter{Background}\n\\section{Attention}\n\\begin{equation}x^2\\end{equation}')
    expect(html).toContain('Chapter 1')
    expect(html).toContain('<h3>1.1&ensp;Attention</h3>')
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
})
