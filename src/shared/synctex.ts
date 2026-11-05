/**
 * SyncTeX maps places in the compiled PDF to lines in the .tex sources, the same
 * data Overleaf uses for "Go to code location" and "Go to PDF location".
 *
 * Coordinates are in PDF points (bp), measured from the top-left corner of the page.
 */
export type SyncRecord = { page: number; file: number; line: number; x: number; y: number }
export type SyncData = { files: string[]; records: SyncRecord[]; pages: number }
export type SyncTarget = { file: string; line: number }
export type PdfSpot = { page: number; x: number; y: number }

/** TeX scaled points to PDF big points. 65536 sp = 1 pt, 72.27 pt = 72 bp. */
const SP_PER_BP = 65781.76

/**
 * Parses an uncompressed .synctex file.
 * `toRelative` turns the absolute input paths SyncTeX writes into draft paths,
 * and returns null for files outside the draft (class and package files).
 */
export function parseSynctex(text: string, toRelative: (path: string) => string | null): SyncData {
  const inputs = new Map<number, number>()
  const files: string[] = []
  let unit = 1
  let magnification = 1000
  let xOffset = 0
  let yOffset = 0
  const records: SyncRecord[] = []
  let page = 0
  let pages = 0
  let inContent = false

  const addInput = (line: string): void => {
    const m = /^Input:(\d+):(.*)$/.exec(line)
    const path = m?.[2] === undefined || m[2] === '' ? null : toRelative(m[2])
    if (m === null || path === null) return
    let index = files.indexOf(path)
    if (index === -1) index = files.push(path) - 1
    inputs.set(Number(m[1]), index)
  }

  for (const line of text.split('\n')) {
    if (line.startsWith('Input:')) {
      addInput(line)
      continue
    }
    if (!inContent) {
      if (line.startsWith('Unit:')) unit = Number(line.slice(5)) || 1
      else if (line.startsWith('Magnification:')) magnification = Number(line.slice(14)) || 1000
      else if (line.startsWith('X Offset:')) xOffset = Number(line.slice(9)) || 0
      else if (line.startsWith('Y Offset:')) yOffset = Number(line.slice(9)) || 0
      else if (line.startsWith('Content:')) inContent = true
      continue
    }
    const kind = line[0]
    if (kind === '{') {
      page = Number(line.slice(1))
      pages = Math.max(pages, page)
      continue
    }
    // Vertical boxes ([) carry the line where TeX shipped out the page, not where their text was written.
    if (page === 0 || (kind !== '(' && kind !== 'h' && kind !== 'v' && kind !== 'x' && kind !== 'k' && kind !== 'g' && kind !== '$')) continue
    const m = /^.(\d+),(\d+):(-?\d+),(-?\d+)/.exec(line)
    if (m === null) continue
    const file = inputs.get(Number(m[1]))
    const lineNo = Number(m[2])
    if (file === undefined || lineNo <= 0) continue
    const scale = (unit * magnification) / 1000 / SP_PER_BP
    records.push({ page, file, line: lineNo, x: Number(m[3]) * scale + xOffset, y: Number(m[4]) * scale + yOffset })
  }
  return { files, records, pages }
}

const samePath = (a: string, b: string): boolean => a === b || a === `${b}.tex` || `${a}.tex` === b || a.replace(/^\.\//, '') === b.replace(/^\.\//, '')

/** Inverse search: a click on a PDF page to the closest source line. */
export function sourceAt(data: SyncData, spot: PdfSpot): SyncTarget | null {
  let best: SyncRecord | null = null
  let bestScore = Infinity
  // A click lands on a glyph; its baseline sits a few points below the pointer.
  const baseline = spot.y + 3
  for (const r of data.records) {
    if (r.page !== spot.page) continue
    const dy = Math.abs(r.y - baseline)
    const dx = r.x <= spot.x ? (spot.x - r.x) * 0.05 : (r.x - spot.x) * 0.2
    const score = dy * 4 + dx
    if (score < bestScore) {
      bestScore = score
      best = r
    }
  }
  const file = best === null ? undefined : data.files[best.file]
  return best === null || file === undefined ? null : { file, line: best.line }
}

/** Forward search: a source line to the first place it appears in the PDF. */
export function pdfSpotFor(data: SyncData, target: SyncTarget): PdfSpot | null {
  const file = data.files.findIndex((f) => samePath(f, target.file))
  if (file === -1) return null
  let best: SyncRecord | null = null
  for (const r of data.records) {
    if (r.file !== file || r.line < target.line) continue
    if (best === null || r.line < best.line || (r.line === best.line && (r.page < best.page || (r.page === best.page && r.y < best.y)))) best = r
  }
  if (best === null) {
    // The line produces no output (a blank line or a comment). Use the nearest line above it.
    for (const r of data.records) {
      if (r.file !== file || r.line > target.line) continue
      if (best === null || r.line > best.line || (r.line === best.line && (r.page > best.page || (r.page === best.page && r.y > best.y)))) best = r
    }
  }
  return best === null ? null : { page: best.page, x: best.x, y: best.y }
}

/**
 * For each page, the source line where that page begins in one file.
 * Starts only move forward, so text that floats back (a header, a figure written
 * earlier) cannot pull a page start above the previous one.
 */
export function pageStarts(data: SyncData, path: string): Array<{ page: number; line: number }> {
  const file = data.files.findIndex((f) => samePath(f, path))
  if (file === -1) return []
  const byPage = new Map<number, number[]>()
  for (const r of data.records) {
    if (r.file !== file) continue
    const list = byPage.get(r.page) ?? []
    list.push(r.line)
    byPage.set(r.page, list)
  }
  const starts: Array<{ page: number; line: number }> = []
  let floor = 0
  for (let page = 1; page <= data.pages; page++) {
    const start = (byPage.get(page) ?? []).reduce((min, line) => line > floor ? Math.min(min, line) : min, Infinity)
    if (!Number.isFinite(start)) continue
    starts.push({ page, line: start })
    floor = start
  }
  return starts
}
