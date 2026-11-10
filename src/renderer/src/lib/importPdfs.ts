import type { ImportedPdf } from '@shared/schema'
import { useStore } from '@/state/store'

function showImported(files: ImportedPdf[]): void {
  if (files.length === 0) return
  const { dialog, openDialog } = useStore.getState()
  const existing = dialog.kind === 'addPapers' ? dialog.files : []
  openDialog({ kind: 'addPapers', files: [...existing, ...files] })
}

export async function pickAndImport(): Promise<void> {
  showImported(await window.abstractApp.pickPdfs())
}

export async function importDroppedFiles(files: File[]): Promise<void> {
  const { notify } = useStore.getState()
  const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
  if (pdfs.length === 0) {
    notify('Only PDF files can be added right now.')
    return
  }
  try {
    showImported(await window.abstractApp.importPdfs(pdfs.map((f) => window.abstractApp.pathForFile(f))))
  } catch (error) {
    notify(`Could not import: ${error instanceof Error ? error.message : String(error)}`)
  }
}
