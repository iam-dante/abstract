import type { Draft, ImportedPdf, Library } from './schema'

export const Channel = {
  loadLibrary: 'library:load',
  saveLibrary: 'library:save',
  pickPdfs: 'papers:pick',
  importPdfs: 'papers:import',
  readPdf: 'papers:read',
  deletePdf: 'papers:delete',
  exportDraft: 'drafts:export',
  driveStatus: 'drive:status',
  driveImportClient: 'drive:importClient',
  driveConnect: 'drive:connect',
  driveSync: 'drive:sync',
  driveDisconnect: 'drive:disconnect'
} as const

export type DriveStatus = { configured: boolean; account: string | null; lastSync: number | null; folder: string }

export type PyraApi = {
  loadLibrary: () => Promise<Library>
  saveLibrary: (library: Library) => Promise<void>
  pickPdfs: () => Promise<ImportedPdf[]>
  importPdfs: (paths: string[]) => Promise<ImportedPdf[]>
  pathForFile: (file: File) => string
  readPdf: (pdfFile: string) => Promise<Uint8Array>
  deletePdf: (pdfFile: string) => Promise<void>
  exportDraft: (draft: Draft, bib: string) => Promise<string | null>
  driveStatus: () => Promise<DriveStatus>
  driveImportClient: () => Promise<DriveStatus | null>
  driveConnect: () => Promise<DriveStatus>
  driveSync: () => Promise<DriveStatus>
  driveDisconnect: () => Promise<DriveStatus>
  platform: 'darwin' | 'win32' | 'linux' | (string & {})
}
