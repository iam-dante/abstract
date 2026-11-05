import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { Rect } from '@shared/schema'

export type SampleSection = { heading: string; paragraphs: string[] }
export type SamplePaper = { title: string; authors: string[]; venue: string; abstract: string; sections: SampleSection[] }

export type ParagraphBox = { key: string; page: number; rects: Rect[]; text: string }

const PAGE_W = 612
const PAGE_H = 792
const MARGIN = 72
const BODY = 10.5
const LEADING = 14.5

export async function renderSamplePdf(paper: SamplePaper): Promise<{ bytes: Uint8Array; boxes: ParagraphBox[]; pageCount: number }> {
  const doc = await PDFDocument.create()
  doc.setTitle(paper.title)
  doc.setAuthor(paper.authors.join('; '))
  doc.setSubject(paper.venue)
  const serif = await doc.embedFont(StandardFonts.TimesRoman)
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold)
  const italic = await doc.embedFont(StandardFonts.TimesRomanItalic)

  const boxes: ParagraphBox[] = []
  let page: PDFPage = doc.addPage([PAGE_W, PAGE_H])
  let pageNo = 1
  let y = PAGE_H - MARGIN

  const newPage = (): void => {
    page = doc.addPage([PAGE_W, PAGE_H])
    pageNo++
    y = PAGE_H - MARGIN
    page.drawText(paper.title, { x: MARGIN, y: PAGE_H - 40, size: 8, font: italic, color: rgb(0.45, 0.45, 0.45) })
    page.drawText(String(pageNo), { x: PAGE_W - MARGIN, y: PAGE_H - 40, size: 8, font: serif, color: rgb(0.45, 0.45, 0.45) })
  }

  const wrap = (text: string, font: PDFFont, size: number, width: number): string[] => {
    const lines: string[] = []
    let line = ''
    for (const word of text.split(/\s+/)) {
      const next = line === '' ? word : `${line} ${word}`
      if (font.widthOfTextAtSize(next, size) > width && line !== '') {
        lines.push(line)
        line = word
      } else line = next
    }
    if (line !== '') lines.push(line)
    return lines
  }

  const block = (text: string, font: PDFFont, size: number, leading: number, key?: string, center = false): void => {
    const width = PAGE_W - MARGIN * 2
    let rects: Rect[] = []
    for (const line of wrap(text, font, size, width)) {
      if (y - leading < MARGIN) {
        if (key !== undefined && rects.length > 0) boxes.push({ key, page: pageNo, rects, text })
        rects = []
        newPage()
      }
      y -= leading
      const lineW = font.widthOfTextAtSize(line, size)
      const x = center ? (PAGE_W - lineW) / 2 : MARGIN
      page.drawText(line, { x, y, size, font, color: rgb(0.1, 0.1, 0.12) })
      rects.push({ x: x / PAGE_W, y: (PAGE_H - y - size * 0.82) / PAGE_H, w: lineW / PAGE_W, h: (size * 1.12) / PAGE_H })
    }
    if (key !== undefined && rects.length > 0) boxes.push({ key, page: pageNo, rects, text })
  }

  block(paper.title, bold, 18, 24, undefined, true)
  y -= 6
  block(paper.authors.join(', '), serif, 11, 15, undefined, true)
  block(paper.venue, italic, 10, 14, undefined, true)
  y -= 14
  block('Abstract', bold, 11, 16, undefined, true)
  block(paper.abstract, italic, BODY, LEADING, 'abstract')

  paper.sections.forEach((section, s) => {
    y -= 10
    block(section.heading, bold, 12, 18)
    section.paragraphs.forEach((p, i) => {
      block(p, serif, BODY, LEADING, `${s}.${i}`)
      y -= 5
    })
  })

  return { bytes: await doc.save(), boxes, pageCount: doc.getPageCount() }
}
