import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, net, protocol, shell } from 'electron'
import { z } from 'zod'
import { Channel } from '@shared/ipc'
import { Draft } from '@shared/schema'
import { createLibraryStore } from './store'
import { createGoogleDrive } from './google'
import { createLatexService, IMAGE_EXTENSIONS } from './latex'

const here = dirname(fileURLToPath(import.meta.url))
const dataRoot = process.env.PYRA_DATA_DIR ?? join(app.getPath('userData'), 'library')
const store = createLibraryStore(dataRoot)
const drive = createGoogleDrive({ configDir: dataRoot, libraryDir: dataRoot })
const latex = createLatexService(dataRoot)

protocol.registerSchemesAsPrivileged([{ scheme: 'pyra-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

const DraftRef = z.object({ draftId: z.string().regex(/^[\w-]+$/) })

const PdfPaths = z.array(z.string().min(1))
const PdfFileName = z.string().min(1)

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    title: 'Pyra',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1b1d' : '#ffffff',
    webPreferences: {
      preload: join(here, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl !== undefined) void win.loadURL(devUrl)
  else void win.loadFile(join(here, '../renderer/index.html'))
  return win
}

function registerAssetProtocol(): void {
  protocol.handle('pyra-asset', (request) => {
    try {
      const url = new URL(request.url)
      const draftId = url.hostname
      const path = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      return net.fetch(pathToFileURL(latex.assetFile(draftId, path)).toString())
    } catch {
      return new Response('not found', { status: 404 })
    }
  })
}

async function saveDialog(event: Electron.IpcMainInvokeEvent, options: Electron.SaveDialogOptions): Promise<string | null> {
  const win = BrowserWindow.fromWebContents(event.sender)
  const result = win === null ? await dialog.showSaveDialog(options) : await dialog.showSaveDialog(win, options)
  return result.canceled || result.filePath === undefined ? null : result.filePath
}

function registerIpc(): void {
  ipcMain.handle(Channel.latexEngine, (_event, redetect: unknown) => (redetect === true ? latex.redetect() : latex.engine()))
  ipcMain.handle(Channel.latexCompile, (_event, raw: unknown) => {
    const { draft, bib } = z.object({ draft: Draft, bib: z.string() }).parse(raw)
    return latex.compile(draft, bib)
  })
  ipcMain.handle(Channel.draftImportImages, async (event, raw: unknown) => {
    const { draftId, paths } = DraftRef.extend({ paths: z.array(z.string()).optional() }).parse(raw)
    let chosen = paths
    if (chosen === undefined) {
      const win = BrowserWindow.fromWebContents(event.sender)
      const options: Electron.OpenDialogOptions = { title: 'Add images', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images', extensions: IMAGE_EXTENSIONS }] }
      const result = win === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(win, options)
      if (result.canceled) return []
      chosen = result.filePaths
    }
    return latex.importAssets(draftId, chosen)
  })
  ipcMain.handle(Channel.draftSaveImage, (_event, raw: unknown) => {
    const { draftId, bytes, ext, name } = DraftRef.extend({ bytes: z.instanceof(Uint8Array), ext: z.string(), name: z.string().optional() }).parse(raw)
    return latex.saveAssetBytes(draftId, bytes, ext, name)
  })
  ipcMain.handle(Channel.draftDeleteAsset, (_event, raw: unknown) => {
    const { draftId, path } = DraftRef.extend({ path: z.string() }).parse(raw)
    return latex.deleteAsset(draftId, path)
  })
  ipcMain.handle(Channel.savePdf, async (event, raw: unknown) => {
    const { bytes, suggestedName } = z.object({ bytes: z.instanceof(Uint8Array), suggestedName: z.string() }).parse(raw)
    const target = await saveDialog(event, { title: 'Save PDF', defaultPath: suggestedName, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (target === null) return null
    await writeFile(target, bytes)
    return target
  })
  ipcMain.handle(Channel.printPreview, async (event, raw: unknown) => {
    const suggestedName = z.string().parse(raw)
    const target = await saveDialog(event, { title: 'Save preview as PDF', defaultPath: suggestedName, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (target === null) return null
    const pdf = await event.sender.printToPDF({ printBackground: true, pageSize: 'A4', margins: { top: 0.8, bottom: 0.8, left: 0.9, right: 0.9 } })
    await writeFile(target, pdf)
    return target
  })

  ipcMain.handle(Channel.loadLibrary, () => store.load())
  ipcMain.handle(Channel.saveLibrary, (_event, raw: unknown) => store.save(raw))
  ipcMain.handle(Channel.importPdfs, (_event, raw: unknown) => Promise.all(PdfPaths.parse(raw).map((p) => store.importPdf(p))))
  ipcMain.handle(Channel.readPdf, (_event, raw: unknown) => store.readPdf(PdfFileName.parse(raw)))
  ipcMain.handle(Channel.deletePdf, (_event, raw: unknown) => store.deletePdf(PdfFileName.parse(raw)))

  ipcMain.handle(Channel.driveStatus, () => drive.status())
  ipcMain.handle(Channel.driveConnect, () => drive.connect())
  ipcMain.handle(Channel.driveSync, () => drive.sync())
  ipcMain.handle(Channel.driveDisconnect, () => drive.disconnect())
  ipcMain.handle(Channel.driveImportClient, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options = { title: 'Choose the OAuth client file from Google Cloud', filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'] as Array<'openFile'> }
    const result = win === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(win, options)
    const path = result.filePaths[0]
    return result.canceled || path === undefined ? null : drive.importClient(path)
  })

  ipcMain.handle(Channel.pickPdfs, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options = { title: 'Add papers', properties: ['openFile', 'multiSelections'] as const, filters: [{ name: 'PDF', extensions: ['pdf'] }] }
    const result = win === null ? await dialog.showOpenDialog({ ...options, properties: [...options.properties] }) : await dialog.showOpenDialog(win, { ...options, properties: [...options.properties] })
    if (result.canceled) return []
    return Promise.all(result.filePaths.map((p) => store.importPdf(p)))
  })

  ipcMain.handle(Channel.exportDraft, async (event, raw: unknown) => {
    const { draft, bib } = z.object({ draft: Draft, bib: z.string() }).parse(raw)
    const win = BrowserWindow.fromWebContents(event.sender)
    const options = { title: 'Export LaTeX project', buttonLabel: 'Export here', properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'> }
    const result = win === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(win, options)
    const target = result.filePaths[0]
    if (result.canceled || target === undefined) return null
    const folder = join(target, draft.title.replace(/[^\w\- ]+/g, '').trim() || 'draft')
    for (const file of draft.files) {
      const dest = join(folder, file.path)
      if (!dest.startsWith(folder)) throw new Error(`refusing to write outside the export folder: ${file.path}`)
      await mkdir(dirname(dest), { recursive: true })
      await writeFile(dest, file.content)
    }
    await writeFile(join(folder, 'references.bib'), bib)
    await latex.exportAssets(draft.id, draft.assets, folder)
    return folder
  })
}

app.whenReady().then(() => {
  registerAssetProtocol()
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
