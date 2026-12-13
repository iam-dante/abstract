import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { Channel, type AbstractApi } from '../shared/ipc'
import type { ChatDelta } from '../shared/ai'

const api: AbstractApi = {
  loadLibrary: () => ipcRenderer.invoke(Channel.loadLibrary),
  saveLibrary: (library) => ipcRenderer.invoke(Channel.saveLibrary, library),
  pickPdfs: () => ipcRenderer.invoke(Channel.pickPdfs),
  importPdfs: (paths) => ipcRenderer.invoke(Channel.importPdfs, paths),
  pathForFile: (file) => webUtils.getPathForFile(file),
  readPdf: (pdfFile) => ipcRenderer.invoke(Channel.readPdf, pdfFile),
  deletePdf: (pdfFile) => ipcRenderer.invoke(Channel.deletePdf, pdfFile),
  exportDraft: (draft, bib) => ipcRenderer.invoke(Channel.exportDraft, { draft, bib }),
  latexEngine: (redetect) => ipcRenderer.invoke(Channel.latexEngine, redetect === true),
  latexCompile: (draft, bib) => ipcRenderer.invoke(Channel.latexCompile, { draft, bib }),
  draftImportImages: (draftId, paths) => ipcRenderer.invoke(Channel.draftImportImages, { draftId, paths }),
  draftSaveImage: (draftId, bytes, ext, name) => ipcRenderer.invoke(Channel.draftSaveImage, { draftId, bytes, ext, name }),
  draftDeleteAsset: (draftId, path) => ipcRenderer.invoke(Channel.draftDeleteAsset, { draftId, path }),
  draftDeleteFiles: (draftId) => ipcRenderer.invoke(Channel.draftDeleteFiles, { draftId }),
  savePdf: (bytes, suggestedName) => ipcRenderer.invoke(Channel.savePdf, { bytes, suggestedName }),
  printPreview: (suggestedName) => ipcRenderer.invoke(Channel.printPreview, suggestedName),
  driveStatus: () => ipcRenderer.invoke(Channel.driveStatus),
  driveImportClient: () => ipcRenderer.invoke(Channel.driveImportClient),
  driveConnect: () => ipcRenderer.invoke(Channel.driveConnect),
  driveSync: () => ipcRenderer.invoke(Channel.driveSync),
  driveDisconnect: () => ipcRenderer.invoke(Channel.driveDisconnect),
  dataDir: () => ipcRenderer.invoke(Channel.dataDir),
  revealDataDir: () => ipcRenderer.invoke(Channel.revealDataDir),
  backupExport: () => ipcRenderer.invoke(Channel.backupExport),
  backupPick: () => ipcRenderer.invoke(Channel.backupPick),
  backupRestore: (path) => ipcRenderer.invoke(Channel.backupRestore, path),
  restoredOnStart: () => ipcRenderer.invoke(Channel.restoredOnStart),
  openReference: (reference) => ipcRenderer.invoke(Channel.openReference, reference),
  aiKeys: () => ipcRenderer.invoke(Channel.aiKeys),
  aiSetKey: (provider, key, baseUrl) => ipcRenderer.invoke(Channel.aiSetKey, { provider, key, baseUrl }),
  aiModels: (request) => ipcRenderer.invoke(Channel.aiModels, request),
  aiChat: (request) => ipcRenderer.invoke(Channel.aiChat, request),
  aiCancel: (id) => ipcRenderer.invoke(Channel.aiCancel, id),
  onAiDelta: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, delta: ChatDelta): void => listener(delta)
    ipcRenderer.on(Channel.aiDelta, handler)
    return () => ipcRenderer.removeListener(Channel.aiDelta, handler)
  },
  platform: process.platform
}

contextBridge.exposeInMainWorld('abstractApp', api)
