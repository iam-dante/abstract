import { describe, expect, it } from 'vitest'
import { packageInsertion } from './latexPackages'

const source = String.raw`\documentclass{article}
\begin{document}
Text.
\end{document}`

describe('packages for inserted LaTeX', () => {
  it('adds the packages required by tables, links, images, and equations before the document', () => {
    const edit = packageInsertion(source, String.raw`\toprule \href{url}{text} \includegraphics{plot} \dfrac{x}{y} \mathbb{R}`)
    expect(edit?.insert).toBe('\\usepackage{booktabs, hyperref, graphicx, amsmath, amssymb}\n')
    expect(source.slice(edit?.from)).toMatch(/^\\begin\{document\}/)
  })

  it('preserves options and never loads an existing package twice', () => {
    const doc = source.replace('\\begin{document}', '\\usepackage[colorlinks]{hyperref}\n\\usepackage{graphicx, booktabs}\n\\begin{document}')
    expect(packageInsertion(doc, String.raw`\toprule \href{url}{text} \includegraphics{plot}`)).toBeNull()
  })

  it('ignores package declarations and document starts inside comments', () => {
    const doc = '% \\begin{document}\n% \\usepackage{booktabs}\n' + source
    const edit = packageInsertion(doc, '\\toprule')
    expect(edit?.insert).toBe('\\usepackage{booktabs}\n')
    expect(doc.slice(edit?.from)).toMatch(/^\\begin\{document\}/)
  })

  it('leaves plain text and partial files alone', () => {
    expect(packageInsertion(source, '\\section{Title}')).toBeNull()
    expect(packageInsertion('An included section.', '\\toprule')).toBeNull()
  })
})
