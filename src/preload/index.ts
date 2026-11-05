import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { Channel, type PyraApi } from '../shared/ipc'

const api: PyraApi = {
  loadLibrary: () => ipcRenderer.invoke(Channel.loadLibrary),
  saveLibrary: (library) => ipcRenderer.invoke(Channel.saveLibrary, library),
  pickPdfs: () => ipcRenderer.invoke(Channel.pickPdfs),
  importPdfs: (paths) => ipcRenderer.invoke(Channel.importPdfs, paths),
  pathForFile: (file) => webUtils.getPathForFile(file),
  readPdf: (pdfFile) => ipcRenderer.invoke(Channel.readPdf, pdfFile),
  exportDraft: (draft, bib) => ipcRenderer.invoke(Channel.exportDraft, { draft, bib }),
  platform: process.platform
}

contextBridge.exposeInMainWorld('pyra', api)
