import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, protocol, safeStorage, shell, type MenuItemConstructorOptions } from 'electron'
import { z } from 'zod'
import { Channel } from '@shared/ipc'
import { Draft } from '@shared/schema'
import { createLibraryStore } from './store'
import { legacyFolders, libraryFolder, resolveDataRoot } from './dataDir'
import { createGoogleDrive } from './google'
import { createLatexService, IMAGE_EXTENSIONS } from './latex'
import { BackupError, backupFileName, exportBackup, inspectBackup, restoreBackup, restoreDroppedBackup } from './backup'
import type { BackupInfo } from '@shared/ipc'
import { findPaper } from './findPaper'
import { createAiService, createKeyStore } from './ai'
import { AiProvider, ChatRequest, ModelsRequest } from '@shared/ai'

const here = dirname(fileURLToPath(import.meta.url))
const dataRoot = process.env.ABSTRACT_DATA_DIR ?? resolveDataRoot(libraryFolder(app.getPath('documents')), legacyFolders(app.getPath('userData'), app.getPath('appData')))
const store = createLibraryStore(dataRoot, process.env.ABSTRACT_SEED === 'demo' ? 'demo' : 'starter')
const drive = createGoogleDrive({ configDir: dataRoot, libraryDir: dataRoot })
const latex = createLatexService(dataRoot)
// API keys stay out of the library folder, so backups and Drive never carry them. Test runs
// (which set their own data folder) keep theirs inside it, away from any real key.
const aiKeysFile = process.env.ABSTRACT_AI_KEYS_FILE ?? (process.env.ABSTRACT_DATA_DIR !== undefined ? join(dataRoot, '.ai-keys.json') : join(app.getPath('userData'), 'ai-keys.json'))
const aiKeys = createKeyStore(aiKeysFile, {
  // On Linux without a keyring, Electron falls back to a fixed password ("basic_text"): that is not real encryption.
  available: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || !['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend())),
  encrypt: (plain) => safeStorage.encryptString(plain).toString('base64'),
  decrypt: (stored) => safeStorage.decryptString(Buffer.from(stored, 'base64'))
})
const ai = createAiService({ keys: aiKeys, fetch: (input, init) => net.fetch(input instanceof URL ? input.toString() : input, init) })

protocol.registerSchemesAsPrivileged([{ scheme: 'abstract-asset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])

let restoredOnStart: BackupInfo | null = null
/** Errors meant for the user keep their message; anything else gets a generic one in the log. */
const userFacing = (error: unknown): Error => (error instanceof BackupError ? new Error(error.message) : (error as Error))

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
    title: 'Abstract',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#131315' : '#fdfdfc',
    webPreferences: {
      preload: join(here, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  win.once('ready-to-show', () => win.show())
  // Spelling suggestions for the LaTeX editor and other text fields.
  win.webContents.on('context-menu', (_event, params) => {
    if (!params.isEditable) return
    const items: MenuItemConstructorOptions[] = params.dictionarySuggestions.slice(0, 6).map((word) => ({ label: word, click: () => win.webContents.replaceMisspelling(word) }))
    if (params.misspelledWord !== '') {
      if (items.length === 0) items.push({ label: 'No suggestions', enabled: false })
      items.push({ label: `Add “${params.misspelledWord}” to dictionary`, click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) }, { type: 'separator' })
    }
    items.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' })
    Menu.buildFromTemplate(items).popup({ window: win })
  })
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
  protocol.handle('abstract-asset', (request) => {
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
  ipcMain.handle(Channel.draftDeleteFiles, (_event, raw: unknown) => latex.deleteDraftFiles(DraftRef.parse(raw).draftId))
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
    // The preview sets its own @page size and margins to match the paper size in the document.
    const pdf = await event.sender.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } })
    await writeFile(target, pdf)
    return target
  })

  ipcMain.handle(Channel.dataDir, () => dataRoot)
  ipcMain.handle(Channel.revealDataDir, async () => {
    await mkdir(dataRoot, { recursive: true })
    await shell.openPath(dataRoot)
  })
  ipcMain.handle(Channel.backupExport, async (event) => {
    await store.flush()
    const target = await saveDialog(event, { title: 'Save library backup', defaultPath: join(app.getPath('documents'), backupFileName()), buttonLabel: 'Save backup', filters: [{ name: 'Zip archive', extensions: ['zip'] }] })
    if (target === null) return null
    return exportBackup(dataRoot, target, app.getVersion()).catch((error: unknown) => Promise.reject(userFacing(error)))
  })
  ipcMain.handle(Channel.backupPick, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    const options: Electron.OpenDialogOptions = { title: 'Choose a library backup', buttonLabel: 'Choose', properties: ['openFile'], filters: [{ name: 'Abstract backup', extensions: ['zip'] }] }
    const result = win === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(win, options)
    const path = result.filePaths[0]
    if (result.canceled || path === undefined) return null
    return inspectBackup(path).catch((error: unknown) => Promise.reject(userFacing(error)))
  })
  ipcMain.handle(Channel.backupRestore, async (_event, raw: unknown) => {
    const path = z.string().min(1).parse(raw)
    await store.flush()
    const { previous } = await restoreBackup(path, dataRoot).catch((error: unknown) => Promise.reject(userFacing(error)))
    return { previous }
  })
  ipcMain.handle(Channel.restoredOnStart, () => {
    const info = restoredOnStart
    restoredOnStart = null
    return info
  })
  ipcMain.handle(Channel.openReference, async (_event, raw: unknown) => {
    const reference = z.object({ text: z.string().max(4000), title: z.string().max(1000).nullable() }).parse(raw)
    const found = await findPaper(reference, (url, init) => net.fetch(url, init))
    if (found.url.startsWith('https://')) await shell.openExternal(found.url)
    return found
  })
  // Keys and paid requests answer only the app's own page, never another frame.
  const fromApp = (event: Electron.IpcMainInvokeEvent): void => {
    const url = event.senderFrame?.url ?? ''
    const devUrl = process.env.ELECTRON_RENDERER_URL
    if (event.senderFrame?.parent !== null || !(url.startsWith('file://') || (devUrl !== undefined && url.startsWith(devUrl)))) throw new Error('Refused: not the Abstract window.')
  }
  ipcMain.handle(Channel.aiKeys, (event) => {
    fromApp(event)
    return aiKeys.status()
  })
  ipcMain.handle(Channel.aiSetKey, async (event, raw: unknown) => {
    fromApp(event)
    const { provider, key, baseUrl } = z.object({ provider: AiProvider, key: z.string().max(1000).nullable(), baseUrl: z.string().max(500).optional() }).parse(raw)
    await aiKeys.set(provider, key, baseUrl)
    return aiKeys.status()
  })
  ipcMain.handle(Channel.aiModels, (event, raw: unknown) => {
    fromApp(event)
    return ai.listModels(ModelsRequest.parse(raw))
  })
  ipcMain.handle(Channel.aiChat, (event, raw: unknown) => {
    fromApp(event)
    const request = ChatRequest.parse(raw)
    return ai.chat(request, (text) => {
      if (!event.sender.isDestroyed()) event.sender.send(Channel.aiDelta, { id: request.id, text })
    })
  })
  ipcMain.handle(Channel.aiCancel, (event, raw: unknown) => {
    fromApp(event)
    ai.cancel(z.string().parse(raw))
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

app.whenReady().then(async () => {
  // A backup zip dropped into an empty library folder (for example on a new computer) is
  // unpacked before the library loads, so the app opens where the user left off.
  restoredOnStart = await restoreDroppedBackup(dataRoot).catch((error: unknown) => {
    console.error('could not restore the backup found in the library folder', error)
    return null
  })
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
