import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import { z } from 'zod'
import { Channel } from '@shared/ipc'
import { Draft } from '@shared/schema'
import { createLibraryStore } from './store'
import { createGoogleDrive } from './google'

const here = dirname(fileURLToPath(import.meta.url))
const dataRoot = process.env.PYRA_DATA_DIR ?? join(app.getPath('userData'), 'library')
const store = createLibraryStore(dataRoot)
const drive = createGoogleDrive({ configDir: dataRoot, libraryDir: dataRoot })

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

function registerIpc(): void {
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
    return folder
  })
}

app.whenReady().then(() => {
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
