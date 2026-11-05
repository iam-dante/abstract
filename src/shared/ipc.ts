import type { Draft, ImportedPdf, Library } from './schema'

export const Channel = {
  loadLibrary: 'library:load',
  saveLibrary: 'library:save',
  pickPdfs: 'papers:pick',
  importPdfs: 'papers:import',
  readPdf: 'papers:read',
  exportDraft: 'drafts:export'
} as const

export type PyraApi = {
  loadLibrary: () => Promise<Library>
  saveLibrary: (library: Library) => Promise<void>
  pickPdfs: () => Promise<ImportedPdf[]>
  importPdfs: (paths: string[]) => Promise<ImportedPdf[]>
  pathForFile: (file: File) => string
  readPdf: (pdfFile: string) => Promise<Uint8Array>
  exportDraft: (draft: Draft, bib: string) => Promise<string | null>
  platform: 'darwin' | 'win32' | 'linux' | (string & {})
}
