import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { Channel, type PyraApi } from '../shared/ipc'

const api: PyraApi = {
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
  savePdf: (bytes, suggestedName) => ipcRenderer.invoke(Channel.savePdf, { bytes, suggestedName }),
  printPreview: (suggestedName) => ipcRenderer.invoke(Channel.printPreview, suggestedName),
  driveStatus: () => ipcRenderer.invoke(Channel.driveStatus),
  driveImportClient: () => ipcRenderer.invoke(Channel.driveImportClient),
  driveConnect: () => ipcRenderer.invoke(Channel.driveConnect),
  driveSync: () => ipcRenderer.invoke(Channel.driveSync),
  driveDisconnect: () => ipcRenderer.invoke(Channel.driveDisconnect),
  platform: process.platform
}

contextBridge.exposeInMainWorld('pyra', api)
