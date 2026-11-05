import { describe, expect, it } from 'vitest'
import { parseCompileOutput } from './compile'

describe('parseCompileOutput', () => {
  it('reads Tectonic errors with file and line, and adds a plain-English hint', () => {
    const issues = parseCompileOutput(['note: Running TeX ...', 'error: sections/background.tex:12: Undefined control sequence', 'error: halted on potentially-recoverable error as specified'].join('\n'))
    expect(issues).toEqual([
      { severity: 'error', file: 'sections/background.tex', line: 12, message: 'Undefined control sequence', hint: expect.stringContaining('does not know this command') }
    ])
  })
  it('reads latexmk file-line-error output and LaTeX warnings', () => {
    const issues = parseCompileOutput(["./main.tex:7: Missing $ inserted.", "LaTeX Warning: Citation `foo2020' on page 1 undefined on input line 9.", 'LaTeX Warning: There were undefined references.'].join('\n'))
    expect(issues.map((i) => [i.severity, i.file, i.line])).toEqual([
      ['error', 'main.tex', 7],
      ['warning', null, 9]
    ])
    expect(issues[1]?.hint).toContain('references.bib')
  })
  it('handles real Tectonic output where files have no extension', () => {
    const output = [
      'note: Running TeX ...',
      'error: sections/a:2: Undefined control sequence',
      'error: something bad happened inside XeTeX; its output follows:',
      '! Undefined control sequence.',
      'error: the XeTeX engine had an unrecoverable error',
      'caused by: halted on potentially-recoverable error as specified'
    ].join('\n')
    expect(parseCompileOutput(output).map((i) => [i.file, i.line, i.message])).toEqual([['sections/a', 2, 'Undefined control sequence']])
  })
  it('drops duplicates', () => {
    expect(parseCompileOutput('error: main.tex:1: Oops\nerror: main.tex:1: Oops')).toHaveLength(1)
  })
  it('reports TeX errors from the full log even when the engine wrote a PDF', () => {
    expect(parseCompileOutput('! Extra }, or forgotten $.\nl.17 A stray }\nOutput written on main.pdf (1 page).')).toEqual([
      { severity: 'error', file: null, line: 17, message: 'Extra }, or forgotten $', hint: expect.any(String) }
    ])
  })
  it('does not repeat file-and-line errors when the same error appears in the TeX log', () => {
    expect(parseCompileOutput('./main.tex:4: Undefined control sequence.\n! Undefined control sequence.\nl.4 \\oops')).toHaveLength(1)
  })
})
