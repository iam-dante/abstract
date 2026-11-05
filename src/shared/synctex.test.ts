import { describe, expect, it } from 'vitest'
import { pageStarts, parseSynctex, pdfSpotFor, sourceAt } from './synctex'

// Trimmed from a real Tectonic run: main.tex inputs sections/a.tex and has a \newpage.
const SAMPLE = `SyncTeX Version:1
Input:1:/build/src/main.tex
Input:2:/usr/share/texmf/article.cls
Input:12:/build/src/sections/a.tex
Output:pdf
Magnification:1000
Unit:1
X Offset:0
Y Offset:0
Content:
!459
{1
[1,7:4736287,45984661:27131904,41248374,0
(1,4:8275231,9258271:23592960,647391,5661
g1,4:8275231,9258271
k1,4:31868191,9258271:19783171
)
(1,5:8275231,10860938:23592960,505921,138499
x1,5:8275231,10860938
g1,5:12000000,10860938
)
(12,1:8275231,12500000:23592960,505921,138499
g12,1:8275231,12500000
)
(2,99:8275231,40000000:0,0,0
)
]
}1
{2
[1,8:4736287,45984661:27131904,41248374,0
(1,8:8275231,6898975:23592960,505921,138499
g1,8:8275231,6898975
)
]
}2
Postamble:
`

const toRelative = (path: string): string | null => (path.startsWith('/build/src/') ? path.slice('/build/src/'.length) : null)

describe('synctex', () => {
  const data = parseSynctex(SAMPLE, toRelative)

  it('keeps only draft files and converts positions to PDF points', () => {
    expect(data.files).toEqual(['main.tex', 'sections/a.tex'])
    expect(data.pages).toBe(2)
    const first = data.records.find((r) => r.line === 4)
    expect(first?.x).toBeCloseTo(125.8, 0)
    expect(first?.y).toBeCloseTo(140.7, 0)
    expect(data.records.some((r) => r.line === 99)).toBe(false)
  })

  it('maps a click on the PDF back to the nearest source line', () => {
    expect(sourceAt(data, { page: 1, x: 140, y: 162 })).toEqual({ file: 'main.tex', line: 5 })
    expect(sourceAt(data, { page: 1, x: 130, y: 187 })).toEqual({ file: 'sections/a.tex', line: 1 })
    expect(sourceAt(data, { page: 2, x: 130, y: 100 })).toEqual({ file: 'main.tex', line: 8 })
  })

  it('maps a source line to its place in the PDF, falling back to the line above', () => {
    expect(pdfSpotFor(data, { file: 'main.tex', line: 8 })?.page).toBe(2)
    expect(pdfSpotFor(data, { file: 'sections/a', line: 1 })?.page).toBe(1)
    expect(pdfSpotFor(data, { file: 'main.tex', line: 6 })?.page).toBe(2)
    expect(pdfSpotFor(data, { file: 'main.tex', line: 30 })?.page).toBe(2)
  })

  it('finds the line where each page begins', () => {
    expect(pageStarts(data, 'main.tex')).toEqual([{ page: 1, line: 4 }, { page: 2, line: 8 }])
    expect(pageStarts(data, 'sections/a.tex')).toEqual([{ page: 1, line: 1 }])
  })
})
