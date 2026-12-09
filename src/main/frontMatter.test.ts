import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import type { Library, Paper } from '@shared/schema'
import { createLibraryStore, repairImportedTitles } from './store'
import { frontMatterFromLines, groupLines, isPlaceholderAuthor, isPlaceholderTitle } from './frontMatter'

/** A text item as pdf.js returns it: `size` points tall at (x, y), `width` wide. */
const item = (str: string, x: number, y: number, size: number, width = str.length * size * 0.5) => ({ str, transform: [size, 0, 0, size, x, y], width })

describe('groupLines', () => {
  it('ends a name at a superscript footnote marker', () => {
    const lines = groupLines([item('Fei Kong', 100, 600, 10, 40), item('1', 141, 604, 7, 3), item('Jinhao Duan', 150, 600, 10, 50), item('2', 201, 604, 7, 3)])
    expect(lines).toHaveLength(1)
    expect(lines[0]?.parts).toEqual(['Fei Kong', 'Jinhao Duan'])
  })

  it('ends a name at a wide gap', () => {
    const lines = groupLines([item('Roy Xie', 100, 700, 12, 40), item('Junlin Wang', 160, 700, 12, 60)])
    expect(lines[0]?.parts).toEqual(['Roy Xie', 'Junlin Wang'])
  })

  it('keeps small capitals in one word', () => {
    const lines = groupLines([item('R', 100, 700, 14, 9), item('E', 109, 700, 10, 7), item('C', 117, 700, 14, 9), item('ALL', 126, 700, 10, 20)])
    expect(lines[0]?.text).toBe('RECALL')
  })

  it('skips the rotated arXiv stamp', () => {
    const stamp = { str: 'arXiv:2305.18355v2 [cs.LG] 12 Oct 2023', transform: [0, 20, -20, 0, 20, 300], width: 20 }
    expect(groupLines([stamp, item('Title', 100, 700, 17)]).map((l) => l.text)).toEqual(['Title'])
  })
})

describe('frontMatterFromLines', () => {
  const line = (text: string, size: number, y: number, parts = [text]) => ({ text, parts, size, y })

  it('reads the title, authors and abstract of a typical preprint', () => {
    const lines = [
      line('Published as a conference paper at ICLR 2025', 10, 757),
      line('An Efficient Membership Inference Attack for the', 17.2, 679),
      line('Diffusion Model by Proximal Initialization', 17.2, 659),
      line('Fei Kong Jinhao Duan', 10, 605, ['Fei Kong', 'Jinhao Duan']),
      line('Xiaoshuang Shi, Kaidi Xu', 10, 589),
      line('1 University of Electronic Science and Technology of China', 10, 579),
      line('kong@outlook.com', 10, 550),
      line('Abstract', 12, 505),
      line('Diffusion models are prone to pri-', 10, 482),
      line('vacy issues. We propose PIA.', 10, 471),
      line('1 Introduction', 12, 300),
      line('Body text.', 10, 280)
    ]
    expect(frontMatterFromLines(lines)).toEqual({
      title: 'An Efficient Membership Inference Attack for the Diffusion Model by Proximal Initialization',
      authors: ['Fei Kong', 'Jinhao Duan', 'Xiaoshuang Shi', 'Kaidi Xu'],
      abstract: 'Diffusion models are prone to privacy issues. We propose PIA.'
    })
  })

  it('reads an IEEE-style abstract that starts on the heading line', () => {
    const lines = [line('A Title', 20, 700), line('Abstract—We study things.', 9, 600), line('I. INTRODUCTION', 10, 500)]
    expect(frontMatterFromLines(lines).abstract).toBe('We study things.')
  })

  it('finds nothing on a page of uniform text', () => {
    const lines = [line('Some text', 10, 700), line('More text', 10, 690)]
    expect(frontMatterFromLines(lines)).toEqual({ title: null, authors: [], abstract: '' })
  })
})

describe('placeholders', () => {
  it('rejects titles that are file names or tool output', () => {
    for (const t of ['2305.18355v2', 'arXiv:1610.05820', 'main.pdf', 'Microsoft Word - draft3.docx', 'untitled', 'paper_v2']) expect(isPlaceholderTitle(t), t).toBe(true)
    expect(isPlaceholderTitle('Attention Is All You Need')).toBe(false)
  })

  it('rejects authors that name a tool', () => {
    expect(isPlaceholderAuthor('LaTeX with hyperref')).toBe(true)
    expect(isPlaceholderAuthor('pdfTeX-1.40.25')).toBe(true)
    expect(isPlaceholderAuthor('Ashish Vaswani')).toBe(false)
    expect(isPlaceholderAuthor('Anna Wordsworth')).toBe(false)
  })
})

/** A one-page paper with no Title or Author metadata, like most arXiv PDFs. */
async function preprint(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const page = doc.addPage([612, 792])
  page.drawText('Proximal Initialization for Membership Inference', { x: 72, y: 700, size: 18, font })
  page.drawText('Fei Kong, Kaidi Xu', { x: 72, y: 670, size: 11, font })
  page.drawText('Drexel University', { x: 72, y: 655, size: 10, font })
  page.drawText('Abstract', { x: 72, y: 620, size: 12, font })
  page.drawText('We propose an efficient attack.', { x: 72, y: 600, size: 10, font })
  page.drawText('1 Introduction', { x: 72, y: 560, size: 12, font })
  page.drawText('Body text follows here.', { x: 72, y: 540, size: 10, font })
  return doc.save()
}

describe('reading a real PDF', () => {
  it('imports a paper with no metadata under its printed title', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'abstract-import-'))
    const source = join(dir, '2305.18355v2.pdf')
    writeFileSync(source, await preprint())
    const imported = await createLibraryStore(join(dir, 'lib')).importPdf(source)
    expect(imported).toMatchObject({
      title: 'Proximal Initialization for Membership Inference',
      authors: ['Fei Kong', 'Kaidi Xu'],
      abstract: 'We propose an efficient attack.'
    })
  })

  it('repairs papers imported under their file name, and leaves the rest alone', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'abstract-repair-'))
    writeFileSync(join(dir, 'a.pdf'), await preprint())
    writeFileSync(join(dir, 'b.pdf'), await preprint())
    const paper = (pdfFile: string, title: string) => ({ pdfFile, title, authors: [], abstract: '', citeKey: 'anon20232305' }) as unknown as Paper
    const library = { papers: [paper('a.pdf', '2305.18355v2'), paper('b.pdf', 'My own title')] } as unknown as Library
    const repaired = await repairImportedTitles(library, dir)
    expect(repaired.papers[0]).toMatchObject({ title: 'Proximal Initialization for Membership Inference', authors: ['Fei Kong', 'Kaidi Xu'], citeKey: 'anon20232305' })
    expect(repaired.papers[1]).toBe(library.papers[1])
    expect(await repairImportedTitles(repaired, dir)).toBe(repaired)
  })
})
