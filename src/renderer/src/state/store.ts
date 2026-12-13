import { create } from 'zustand'
import { makeCiteKey, moveBefore, newDraftFileId, newDraftId, newHighlightId, newPaperId, newProjectId, newTagId, type PaperQuery } from '@shared/library'
import type {
  Comparison,
  Draft,
  DraftAsset,
  DraftId,
  Highlight,
  HighlightColor,
  HighlightId,
  ImportedPdf,
  Library,
  Paper,
  PaperId,
  Project,
  ProjectId,
  Rect,
  Settings,
  Swatch,
  TagId
} from '@shared/schema'
import type { DriveStatus } from '@shared/ipc'
import { TEMPLATES, type TemplateId } from '@/lib/templates'

export type Route =
  | { kind: 'library'; scope: PaperQuery['scope'] }
  | { kind: 'reader'; paperId: PaperId; focus: HighlightId | null; page?: number }
  | { kind: 'draft'; draftId: DraftId }
  | { kind: 'newDraft' }
  | { kind: 'highlights' }
  /** The idea graph of one project, or of the whole library when projectId is null. `idea` opens with that idea selected. */
  | { kind: 'graph'; projectId?: ProjectId | null; idea?: string }
  | { kind: 'trash' }

export type Dialog =
  | { kind: 'none' }
  | { kind: 'addPapers'; files: ImportedPdf[] }
  | { kind: 'settings'; section: SettingsSection }
  | { kind: 'connectDrive' }
  | { kind: 'linkPaper'; highlightId: HighlightId }
  | { kind: 'search' }
  | { kind: 'guide' }
  | { kind: 'citeInDraft'; text: string; citeKey: string }
  | { kind: 'confirm'; title: string; body: string; confirmLabel: string; onConfirm: () => void }

export type SettingsSection = 'appearance' | 'reading' | 'highlights' | 'ai' | 'storage' | 'shortcuts' | 'import'

type Toast = { id: number; text: string }

export type DriveState = { status: DriveStatus | null; busy: 'idle' | 'connecting' | 'syncing'; error: string | null }

type State = {
  library: Library | null
  loadError: string | null
  route: Route
  history: Route[]
  dialog: Dialog
  toast: Toast | null
  saveState: 'saved' | 'saving' | 'error'
  drive: DriveState
}

type Actions = {
  load: () => Promise<void>
  navigate: (route: Route) => void
  back: () => void
  openDialog: (dialog: Dialog) => void
  closeDialog: () => void
  notify: (text: string) => void
  updatePaper: (id: PaperId, patch: Partial<Omit<Paper, 'id'>>) => void
  /** Opens a paper in the reader, scrolled to a highlight or to a page. */
  openPaper: (id: PaperId, focus?: HighlightId | null, page?: number) => void
  addPapers: (files: ImportedPdf[], projectId: ProjectId | null, tagIds: Paper['tagIds']) => PaperId[]
  trashPaper: (id: PaperId) => void
  restorePaper: (id: PaperId) => void
  deletePaperForever: (id: PaperId) => void
  emptyTrash: () => void
  movePaperToProject: (paperId: PaperId, projectId: ProjectId) => void
  updateProject: (id: ProjectId, patch: Partial<Pick<Project, 'name' | 'description' | 'color' | 'icon' | 'cover'>>) => void
  reorderProject: (movingId: ProjectId, beforeId: ProjectId) => void
  trashProject: (id: ProjectId) => void
  restoreProject: (id: ProjectId) => void
  deleteProjectForever: (id: ProjectId) => void
  refreshDrive: () => Promise<void>
  importDriveClient: () => Promise<void>
  connectDrive: () => Promise<boolean>
  syncDrive: () => Promise<void>
  disconnectDrive: () => Promise<void>
  appendToDraft: (draftId: DraftId, fileId: Draft['files'][number]['id'], text: string) => void
  addHighlight: (input: { paperId: PaperId; page: number; rects: Rect[]; text: string; color: HighlightColor }) => HighlightId
  updateHighlight: (id: HighlightId, patch: Partial<Pick<Highlight, 'color' | 'label' | 'comment' | 'links'>>) => void
  removeHighlight: (id: HighlightId) => void
  addProject: (name: string, color: Swatch) => ProjectId
  /** Changes a project's comparison table, creating an empty one first if it has none. */
  updateComparison: (projectId: ProjectId, fn: (table: Comparison) => Comparison) => void
  /** Returns the existing tag with this name (any case), or creates it. */
  addTag: (name: string, color: Swatch) => TagId
  updateSettings: (patch: Partial<Settings>) => void
  createDraft: (input: { title: string; template: TemplateId; projectId: ProjectId | null }) => DraftId
  updateDraftFile: (draftId: DraftId, fileId: Draft['files'][number]['id'], content: string) => void
  addDraftFile: (draftId: DraftId, path: string, content?: string) => Draft['files'][number]['id']
  renameDraftFile: (draftId: DraftId, fileId: Draft['files'][number]['id'], path: string) => void
  deleteDraftFile: (draftId: DraftId, fileId: Draft['files'][number]['id']) => void
  addDraftAssets: (draftId: DraftId, assets: DraftAsset[]) => void
  removeDraftAsset: (draftId: DraftId, path: string) => void
  renameDraft: (draftId: DraftId, title: string) => void
  /** Moves a draft to the trash. It can be restored from the Trash view. */
  trashDraft: (draftId: DraftId) => void
  restoreDraft: (draftId: DraftId) => void
  /** Removes a draft for good, with its images and compile output. */
  deleteDraftForever: (draftId: DraftId) => void
  /** Writes any pending edit to disk now. */
  flushSave: () => Promise<void>
  /** Stops all saving, for example while a backup replaces the library. */
  suspendSaving: () => void
}

export type Store = State & Actions

let saveTimer: ReturnType<typeof setTimeout> | undefined
let syncTimer: ReturnType<typeof setTimeout> | undefined
const SYNC_DELAY_MS = 15_000
let toastId = 0

export const useStore = create<Store>()((set, get) => {
  let savingSuspended = false

  const saveNow = (): Promise<void> => {
    clearTimeout(saveTimer)
    saveTimer = undefined
    const snapshot = get().library
    if (snapshot === null || savingSuspended) return Promise.resolve()
    return window.abstractApp
      .saveLibrary(snapshot)
      .then(() => {
        if (get().library === snapshot) set({ saveState: 'saved' })
        if (snapshot.settings.storage.kind === 'drive') {
          clearTimeout(syncTimer)
          syncTimer = setTimeout(() => void get().syncDrive(), SYNC_DELAY_MS)
        }
      })
      .catch(() => set({ saveState: 'error' }))
  }

  // Edits are saved a moment after they happen. Closing the window inside that moment used to
  // drop the last edit, so write it out right away when the page goes away.
  window.addEventListener('beforeunload', () => {
    if (saveTimer !== undefined) void saveNow()
  })

  const mutate = (fn: (library: Library) => Library): void => {
    const current = get().library
    if (current === null || savingSuspended) return
    const next = fn(current)
    set({ library: next, saveState: 'saving' })
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void saveNow(), 350)
  }

  return {
    library: null,
    loadError: null,
    route: { kind: 'library', scope: { kind: 'recent' } },
    history: [],
    dialog: { kind: 'none' },
    toast: null,
    saveState: 'saved',
    drive: { status: null, busy: 'idle', error: null },

    async load() {
      try {
        const library = await window.abstractApp.loadLibrary()
        const first = library.projects[0]
        set({
          library,
          route: first === undefined ? { kind: 'library', scope: { kind: 'recent' } } : { kind: 'library', scope: { kind: 'project', projectId: first.id } },
          dialog: library.settings.onboarded ? { kind: 'none' } : { kind: 'guide' }
        })
        const restored = await window.abstractApp.restoredOnStart().catch(() => null)
        if (restored !== null) get().notify(`Welcome back. Restored your library from “${restored.name}”.`)
      } catch (error) {
        set({ loadError: error instanceof Error ? error.message : String(error) })
      }
    },

    flushSave: () => saveNow(),
    suspendSaving() {
      clearTimeout(saveTimer)
      clearTimeout(syncTimer)
      saveTimer = undefined
      savingSuspended = true
    },

    navigate(route) {
      set((s) => ({ route, history: [...s.history.slice(-30), s.route] }))
    },

    back() {
      const { history } = get()
      const previous = history.at(-1)
      if (previous !== undefined) set({ route: previous, history: history.slice(0, -1) })
    },

    openDialog: (dialog) => set({ dialog }),
    closeDialog: () => set({ dialog: { kind: 'none' } }),

    notify(text) {
      const toast = { id: ++toastId, text }
      set({ toast })
      setTimeout(() => {
        if (get().toast?.id === toast.id) set({ toast: null })
      }, 2600)
    },

    updatePaper(id, patch) {
      mutate((lib) => ({ ...lib, papers: lib.papers.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
    },

    openPaper(id, focus = null, page) {
      const paper = get().library?.papers.find((p) => p.id === id)
      if (paper === undefined) return
      get().updatePaper(id, { lastOpenedAt: Date.now(), status: paper.status === 'unread' ? 'reading' : paper.status })
      get().navigate({ kind: 'reader', paperId: id, focus, ...(page === undefined ? {} : { page }) })
    },

    addPapers(files, projectId, tagIds) {
      const ids: PaperId[] = []
      mutate((lib) => {
        const taken = new Set(lib.papers.map((p) => p.citeKey))
        const now = Date.now()
        const added = files.map((file, i): Paper => {
          const citeKey = makeCiteKey(file, taken)
          taken.add(citeKey)
          const id = newPaperId()
          ids.push(id)
          return {
            id,
            title: file.title,
            authors: file.authors,
            venue: '',
            year: file.year,
            citeKey,
            abstract: file.abstract,
            projectIds: projectId === null ? [] : [projectId],
            tagIds,
            status: 'unread',
            progress: 0,
            starred: false,
            pdfFile: file.pdfFile,
            pageCount: file.pageCount,
            notes: '',
            addedAt: now + i,
            lastOpenedAt: null,
            trashedAt: null
          }
        })
        return { ...lib, papers: [...added, ...lib.papers] }
      })
      return ids
    },

    trashPaper(id) {
      mutate((lib) => ({ ...lib, papers: lib.papers.map((p) => (p.id === id ? { ...p, trashedAt: Date.now() } : p)) }))
    },

    restorePaper(id) {
      mutate((lib) => ({ ...lib, papers: lib.papers.map((p) => (p.id === id ? { ...p, trashedAt: null } : p)) }))
    },

    deletePaperForever(id) {
      const paper = get().library?.papers.find((p) => p.id === id)
      if (paper?.pdfFile != null) void window.abstractApp.deletePdf(paper.pdfFile).catch(() => undefined)
      mutate((lib) => ({
        ...lib,
        papers: lib.papers.filter((p) => p.id !== id),
        highlights: lib.highlights.filter((h) => h.paperId !== id).map((h) => ({ ...h, links: h.links.filter((l) => l !== id) }))
      }))
    },

    emptyTrash() {
      const lib = get().library
      if (lib === null) return
      for (const paper of lib.papers.filter((p) => p.trashedAt !== null)) get().deletePaperForever(paper.id)
      for (const project of lib.projects.filter((p) => p.trashedAt !== null)) get().deleteProjectForever(project.id)
      for (const draft of lib.drafts.filter((d) => d.trashedAt !== null)) get().deleteDraftForever(draft.id)
    },

    movePaperToProject(paperId, projectId) {
      mutate((lib) => ({
        ...lib,
        papers: lib.papers.map((p) => (p.id === paperId && !p.projectIds.includes(projectId) ? { ...p, projectIds: [projectId, ...p.projectIds] } : p))
      }))
    },

    updateProject(id, patch) {
      mutate((lib) => ({ ...lib, projects: lib.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
    },

    reorderProject(movingId, beforeId) {
      mutate((lib) => ({ ...lib, projects: moveBefore(lib.projects, movingId, beforeId) }))
    },

    trashProject(id) {
      mutate((lib) => ({ ...lib, projects: lib.projects.map((p) => (p.id === id ? { ...p, trashedAt: Date.now() } : p)) }))
      const { route, navigate } = get()
      if (route.kind === 'library' && route.scope.kind === 'project' && route.scope.projectId === id) navigate({ kind: 'library', scope: { kind: 'recent' } })
    },

    restoreProject(id) {
      mutate((lib) => ({ ...lib, projects: lib.projects.map((p) => (p.id === id ? { ...p, trashedAt: null } : p)) }))
    },

    deleteProjectForever(id) {
      mutate((lib) => ({
        ...lib,
        projects: lib.projects.filter((p) => p.id !== id),
        papers: lib.papers.map((p) => ({ ...p, projectIds: p.projectIds.filter((pid) => pid !== id) })),
        drafts: lib.drafts.map((d) => (d.projectId === id ? { ...d, projectId: null } : d))
      }))
    },

    async refreshDrive() {
      try {
        const status = await window.abstractApp.driveStatus()
        set((s) => ({ drive: { ...s.drive, status } }))
      } catch (error) {
        set((s) => ({ drive: { ...s.drive, error: messageOf(error) } }))
      }
    },

    async importDriveClient() {
      try {
        const status = await window.abstractApp.driveImportClient()
        if (status !== null) set((s) => ({ drive: { ...s.drive, status, error: null } }))
      } catch (error) {
        set((s) => ({ drive: { ...s.drive, error: `That file is not a Google OAuth client: ${messageOf(error)}` } }))
      }
    },

    async connectDrive() {
      set((s) => ({ drive: { ...s.drive, busy: 'connecting', error: null } }))
      try {
        const status = await window.abstractApp.driveConnect()
        set((s) => ({ drive: { ...s.drive, status, busy: 'idle' } }))
        if (status.account !== null) get().updateSettings({ storage: { kind: 'drive', account: status.account, folder: status.folder } })
        await get().syncDrive()
        return true
      } catch (error) {
        set((s) => ({ drive: { ...s.drive, busy: 'idle', error: messageOf(error) } }))
        return false
      }
    },

    async syncDrive() {
      if (get().drive.busy !== 'idle') return
      set((s) => ({ drive: { ...s.drive, busy: 'syncing', error: null } }))
      try {
        const status = await window.abstractApp.driveSync()
        set((s) => ({ drive: { ...s.drive, status, busy: 'idle' } }))
      } catch (error) {
        set((s) => ({ drive: { ...s.drive, busy: 'idle', error: messageOf(error) } }))
      }
    },

    async disconnectDrive() {
      clearTimeout(syncTimer)
      try {
        const status = await window.abstractApp.driveDisconnect()
        set((s) => ({ drive: { ...s.drive, status, error: null } }))
      } finally {
        get().updateSettings({ storage: { kind: 'local' } })
      }
    },

    appendToDraft(draftId, fileId, text) {
      mutate((lib) => ({
        ...lib,
        drafts: lib.drafts.map((d) =>
          d.id === draftId ? { ...d, updatedAt: Date.now(), files: d.files.map((f) => (f.id === fileId ? { ...f, content: `${f.content.replace(/\s*$/, '')}\n\n${text}\n` } : f)) } : d
        )
      }))
    },

    addHighlight(input) {
      const id = newHighlightId()
      mutate((lib) => ({ ...lib, highlights: [...lib.highlights, { ...input, id, label: '', comment: '', links: [], createdAt: Date.now() }] }))
      return id
    },

    updateHighlight(id, patch) {
      mutate((lib) => ({ ...lib, highlights: lib.highlights.map((h) => (h.id === id ? { ...h, ...patch } : h)) }))
    },

    removeHighlight(id) {
      mutate((lib) => ({ ...lib, highlights: lib.highlights.filter((h) => h.id !== id) }))
    },

    addTag(name, color) {
      const trimmed = name.trim()
      const existing = get().library?.tags.find((t) => t.name.toLowerCase() === trimmed.toLowerCase())
      if (existing !== undefined) return existing.id
      const id = newTagId()
      mutate((lib) => ({ ...lib, tags: [...lib.tags, { id, name: trimmed, color }] }))
      return id
    },

    addProject(name, color) {
      const id = newProjectId()
      mutate((lib) => ({ ...lib, projects: [...lib.projects, { id, name, color, description: '', icon: 'folder', cover: null, trashedAt: null }] }))
      return id
    },

    updateComparison(projectId, fn) {
      mutate((lib) => {
        const current = lib.comparisons.find((c) => c.projectId === projectId) ?? { projectId, columns: [], cells: {} }
        const next = fn(current)
        return { ...lib, comparisons: [...lib.comparisons.filter((c) => c.projectId !== projectId), next] }
      })
    },

    updateSettings(patch) {
      mutate((lib) => ({ ...lib, settings: { ...lib.settings, ...patch } }))
    },

    createDraft({ title, template, projectId }) {
      const id = newDraftId()
      const files = TEMPLATES[template].files(title).map((f) => ({ ...f, id: newDraftFileId() }))
      const [first, ...rest] = files
      if (first === undefined) throw new Error(`template "${template}" has no files`)
      mutate((lib) => ({ ...lib, drafts: [{ id, title, template, projectId, files: [first, ...rest], assets: [], updatedAt: Date.now(), trashedAt: null }, ...lib.drafts] }))
      return id
    },

    updateDraftFile(draftId, fileId, content) {
      mutate((lib) => ({
        ...lib,
        drafts: lib.drafts.map((d) =>
          d.id === draftId ? { ...d, updatedAt: Date.now(), files: d.files.map((f) => (f.id === fileId ? { ...f, content } : f)) } : d
        )
      }))
    },

    addDraftFile(draftId, path, content = '') {
      const id = newDraftFileId()
      mutate((lib) => ({
        ...lib,
        drafts: lib.drafts.map((d) => (d.id === draftId ? { ...d, updatedAt: Date.now(), files: [...d.files, { id, path, content }] } : d))
      }))
      return id
    },

    renameDraftFile(draftId, fileId, path) {
      mutate((lib) => ({
        ...lib,
        drafts: lib.drafts.map((d) => (d.id === draftId ? { ...d, updatedAt: Date.now(), files: d.files.map((f) => (f.id === fileId ? { ...f, path } : f)) } : d))
      }))
    },

    deleteDraftFile(draftId, fileId) {
      mutate((lib) => ({
        ...lib,
        drafts: lib.drafts.map((d) => (d.id === draftId && d.files.length > 1 ? { ...d, updatedAt: Date.now(), files: d.files.filter((f) => f.id !== fileId) } : d))
      }))
    },

    addDraftAssets(draftId, assets) {
      mutate((lib) => ({
        ...lib,
        drafts: lib.drafts.map((d) => (d.id === draftId ? { ...d, assets: [...d.assets.filter((a) => !assets.some((n) => n.path === a.path)), ...assets] } : d))
      }))
    },

    removeDraftAsset(draftId, path) {
      void window.abstractApp.draftDeleteAsset(draftId, path).catch(() => undefined)
      mutate((lib) => ({ ...lib, drafts: lib.drafts.map((d) => (d.id === draftId ? { ...d, assets: d.assets.filter((a) => a.path !== path) } : d)) }))
    },

    renameDraft(draftId, title) {
      mutate((lib) => ({ ...lib, drafts: lib.drafts.map((d) => (d.id === draftId ? { ...d, title, updatedAt: Date.now() } : d)) }))
    },

    trashDraft(draftId) {
      mutate((lib) => ({ ...lib, drafts: lib.drafts.map((d) => (d.id === draftId ? { ...d, trashedAt: Date.now() } : d)) }))
      const route = get().route
      if (route.kind === 'draft' && route.draftId === draftId) get().navigate({ kind: 'newDraft' })
    },

    restoreDraft(draftId) {
      mutate((lib) => ({ ...lib, drafts: lib.drafts.map((d) => (d.id === draftId ? { ...d, trashedAt: null } : d)) }))
    },

    deleteDraftForever(draftId) {
      void window.abstractApp.draftDeleteFiles(draftId).catch(() => undefined)
      mutate((lib) => ({ ...lib, drafts: lib.drafts.filter((d) => d.id !== draftId) }))
      const route = get().route
      if (route.kind === 'draft' && route.draftId === draftId) get().navigate({ kind: 'newDraft' })
    }
  }
})

export const useLibrary = (): Library => {
  const library = useStore((s) => s.library)
  if (library === null) throw new Error('useLibrary called before the library loaded')
  return library
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(error))
