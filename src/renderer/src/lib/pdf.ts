import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

const documents = new Map<string, Promise<PDFDocumentProxy>>()
const thumbnails = new Map<string, Promise<string>>()

export function loadPdf(pdfFile: string): Promise<PDFDocumentProxy> {
  let pending = documents.get(pdfFile)
  if (pending === undefined) {
    pending = window.abstractApp.readPdf(pdfFile).then((data) => getDocument({ data }).promise)
    pending.catch(() => documents.delete(pdfFile))
    documents.set(pdfFile, pending)
  }
  return pending
}

export function pdfThumbnail(pdfFile: string, width = 220): Promise<string> {
  let pending = thumbnails.get(pdfFile)
  if (pending === undefined) {
    pending = (async () => {
      const doc = await loadPdf(pdfFile)
      const page = await doc.getPage(1)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: (width * 2) / base.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      await page.render({ canvas, viewport }).promise
      return canvas.toDataURL('image/png')
    })()
    pending.catch(() => thumbnails.delete(pdfFile))
    thumbnails.set(pdfFile, pending)
  }
  return pending
}

/**
 * Runs `fn` on a PDF: the reader's open copy if there is one, otherwise a copy loaded just for this and
 * closed afterwards, so reading many papers in the background does not keep them all in memory.
 */
export async function withPdf<T>(pdfFile: string, fn: (doc: PDFDocumentProxy) => Promise<T>): Promise<T> {
  const open = documents.get(pdfFile)
  if (open !== undefined) return fn(await open)
  const task = getDocument({ data: await window.abstractApp.readPdf(pdfFile) })
  try {
    return await fn(await task.promise)
  } finally {
    void task.destroy()
  }
}
