import { useEffect, useState } from 'react'
import type { Paper, PaperId } from '@shared/schema'
import { withPdf } from './pdf'
import { cachedPaperText, extractPaperText, type PaperText } from './paperChat'

/** A paper's page text, read once per session, without needing the paper open in the reader. */
export function readPaperText(pdfFile: string): Promise<PaperText> {
  return cachedPaperText(pdfFile) ?? withPdf(pdfFile, (doc) => extractPaperText(doc, pdfFile))
}

export type ProjectTexts = {
  /** Each paper's text; null for a paper with no PDF or one that could not be read. */
  texts: ReadonlyMap<PaperId, PaperText | null>
  done: number
  total: number
}

/** Reads the text of several papers one after another in the background, reporting progress. */
export function useProjectTexts(papers: readonly Paper[]): ProjectTexts {
  const key = papers.map((p) => `${p.id}:${p.pdfFile ?? ''}`).join('|')
  const [state, setState] = useState<ProjectTexts>({ texts: new Map(), done: 0, total: papers.length })
  useEffect(() => {
    let alive = true
    const texts = new Map<PaperId, PaperText | null>()
    setState({ texts: new Map(texts), done: 0, total: papers.length })
    void (async () => {
      for (const paper of papers) {
        let text: PaperText | null = null
        if (paper.pdfFile !== null) text = await readPaperText(paper.pdfFile).catch(() => null)
        if (!alive) return
        texts.set(paper.id, text)
        setState({ texts: new Map(texts), done: texts.size, total: papers.length })
      }
    })()
    return () => {
      alive = false
    }
    // The key covers which papers and PDFs; the array itself changes on every library edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state
}
