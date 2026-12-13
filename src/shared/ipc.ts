import type { AiKeys, AiProvider, ChatDelta, ChatRequest, ChatResult, ModelsRequest } from './ai'
import type { CompileResult, EngineInfo } from './compile'
import type { Draft, DraftAsset, ImportedPdf, Library } from './schema'

export const Channel = {
  loadLibrary: 'library:load',
  saveLibrary: 'library:save',
  pickPdfs: 'papers:pick',
  importPdfs: 'papers:import',
  readPdf: 'papers:read',
  deletePdf: 'papers:delete',
  exportDraft: 'drafts:export',
  latexEngine: 'latex:engine',
  latexCompile: 'latex:compile',
  draftImportImages: 'drafts:importImages',
  draftSaveImage: 'drafts:saveImage',
  draftDeleteAsset: 'drafts:deleteAsset',
  draftDeleteFiles: 'drafts:deleteFiles',
  savePdf: 'drafts:savePdf',
  printPreview: 'drafts:printPreview',
  driveStatus: 'drive:status',
  driveImportClient: 'drive:importClient',
  driveConnect: 'drive:connect',
  driveSync: 'drive:sync',
  driveDisconnect: 'drive:disconnect',
  dataDir: 'library:dataDir',
  revealDataDir: 'library:reveal',
  backupExport: 'backup:export',
  backupPick: 'backup:pick',
  backupRestore: 'backup:restore',
  restoredOnStart: 'backup:restoredOnStart',
  openReference: 'references:open',
  aiKeys: 'ai:keys',
  aiSetKey: 'ai:setKey',
  aiModels: 'ai:models',
  aiChat: 'ai:chat',
  aiCancel: 'ai:cancel',
  aiDelta: 'ai:delta'
} as const

export type BackupCounts = { papers: number; highlights: number; drafts: number; projects: number }
/** What a backup file holds, read from its manifest. */
export type BackupInfo = { path: string; name: string; bytes: number; createdAt: number; appVersion: string; counts: BackupCounts }
export type BackupResult = { path: string; bytes: number; counts: BackupCounts }

export type DriveStatus = { configured: boolean; account: string | null; lastSync: number | null; folder: string }

export type AbstractApi = {
  loadLibrary: () => Promise<Library>
  saveLibrary: (library: Library) => Promise<void>
  pickPdfs: () => Promise<ImportedPdf[]>
  importPdfs: (paths: string[]) => Promise<ImportedPdf[]>
  pathForFile: (file: File) => string
  readPdf: (pdfFile: string) => Promise<Uint8Array>
  deletePdf: (pdfFile: string) => Promise<void>
  exportDraft: (draft: Draft, bib: string) => Promise<string | null>
  latexEngine: (redetect?: boolean) => Promise<EngineInfo>
  latexCompile: (draft: Draft, bib: string) => Promise<CompileResult>
  draftImportImages: (draftId: string, paths?: string[]) => Promise<DraftAsset[]>
  draftSaveImage: (draftId: string, bytes: Uint8Array, ext: string, name?: string) => Promise<DraftAsset>
  draftDeleteAsset: (draftId: string, path: string) => Promise<void>
  /** Removes a draft's folder (images) and its compile cache. */
  draftDeleteFiles: (draftId: string) => Promise<void>
  savePdf: (bytes: Uint8Array, suggestedName: string) => Promise<string | null>
  printPreview: (suggestedName: string) => Promise<string | null>
  driveStatus: () => Promise<DriveStatus>
  driveImportClient: () => Promise<DriveStatus | null>
  driveConnect: () => Promise<DriveStatus>
  driveSync: () => Promise<DriveStatus>
  driveDisconnect: () => Promise<DriveStatus>
  dataDir: () => Promise<string>
  revealDataDir: () => Promise<void>
  /** Saves the whole library as one zip file. Resolves to null if the user cancels. */
  backupExport: () => Promise<BackupResult | null>
  /** Lets the user choose a backup and reads what it holds. Null if cancelled. */
  backupPick: () => Promise<BackupInfo | null>
  /** Replaces the library with the backup. The old library is moved aside, not deleted. */
  backupRestore: (path: string) => Promise<{ previous: string | null }>
  /** The backup that was restored automatically when the app started, if any. */
  restoredOnStart: () => Promise<BackupInfo | null>
  /** Finds a cited paper on the web and opens it in the browser. Resolves to where it went. */
  openReference: (reference: { text: string; title: string | null }) => Promise<{ url: string; via: string }>
  /** Which providers have a saved API key. Never the key itself. */
  aiKeys: () => Promise<AiKeys>
  /** Saves (or with null, forgets) the API key for one provider. */
  aiSetKey: (provider: AiProvider, key: string | null, baseUrl?: string) => Promise<AiKeys>
  aiModels: (request: ModelsRequest) => Promise<string[]>
  /** Asks the model. Pieces of the answer arrive through onAiDelta while this is pending. */
  aiChat: (request: ChatRequest) => Promise<ChatResult>
  aiCancel: (id: string) => Promise<void>
  onAiDelta: (listener: (delta: ChatDelta) => void) => () => void
  platform: 'darwin' | 'win32' | 'linux' | (string & {})
}
