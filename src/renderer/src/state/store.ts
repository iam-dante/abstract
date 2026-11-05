import { create } from 'zustand'
import { makeCiteKey, newDraftFileId, newDraftId, newHighlightId, newPaperId, newProjectId, type PaperQuery } from '@shared/library'
import type {
  Draft,
  DraftId,
  Highlight,
  HighlightColor,
  HighlightId,
  ImportedPdf,
  Library,
  Paper,
  PaperId,
  ProjectId,
  Rect,
  Settings,
  Swatch
} from '@shared/schema'
import { TEMPLATES, type TemplateId } from '@/lib/templates'

export type Route =
  | { kind: 'library'; scope: PaperQuery['scope'] }
  | { kind: 'reader'; paperId: PaperId; focus: HighlightId | null }
  | { kind: 'draft'; draftId: DraftId }
  | { kind: 'newDraft' }
  | { kind: 'highlights' }
  | { kind: 'graph' }

export type Dialog =
  | { kind: 'none' }
  | { kind: 'addPapers'; files: ImportedPdf[] }
  | { kind: 'settings'; section: SettingsSection }
  | { kind: 'connectDrive' }
  | { kind: 'linkPaper'; highlightId: HighlightId }
  | { kind: 'search' }

export type SettingsSection = 'appearance' | 'reading' | 'highlights' | 'storage' | 'shortcuts' | 'import'

type Toast = { id: number; text: string }

type State = {
  library: Library | null
  loadError: string | null
  route: Route
  history: Route[]
  dialog: Dialog
  toast: Toast | null
  saveState: 'saved' | 'saving' | 'error'
}

type Actions = {
  load: () => Promise<void>
  navigate: (route: Route) => void
  back: () => void
  openDialog: (dialog: Dialog) => void
  closeDialog: () => void
  notify: (text: string) => void
  updatePaper: (id: PaperId, patch: Partial<Omit<Paper, 'id'>>) => void
  openPaper: (id: PaperId, focus?: HighlightId | null) => void
  addPapers: (files: ImportedPdf[], projectId: ProjectId | null, tagIds: Paper['tagIds']) => PaperId[]
  removePaper: (id: PaperId) => void
  addHighlight: (input: { paperId: PaperId; page: number; rects: Rect[]; text: string; color: HighlightColor }) => HighlightId
  updateHighlight: (id: HighlightId, patch: Partial<Pick<Highlight, 'color' | 'comment' | 'links'>>) => void
  removeHighlight: (id: HighlightId) => void
  addProject: (name: string, color: Swatch) => ProjectId
  updateSettings: (patch: Partial<Settings>) => void
  createDraft: (input: { title: string; template: TemplateId; projectId: ProjectId | null }) => DraftId
  updateDraftFile: (draftId: DraftId, fileId: Draft['files'][number]['id'], content: string) => void
  addDraftFile: (draftId: DraftId, path: string) => void
}

export type Store = State & Actions

let saveTimer: ReturnType<typeof setTimeout> | undefined
let toastId = 0

export const useStore = create<Store>()((set, get) => {
  const mutate = (fn: (library: Library) => Library): void => {
    const current = get().library
    if (current === null) return
    const next = fn(current)
    set({ library: next, saveState: 'saving' })
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      const snapshot = get().library
      if (snapshot === null) return
      window.pyra
        .saveLibrary(snapshot)
        .then(() => {
          if (get().library === snapshot) set({ saveState: 'saved' })
        })
        .catch(() => set({ saveState: 'error' }))
    }, 350)
  }

  return {
    library: null,
    loadError: null,
    route: { kind: 'library', scope: { kind: 'recent' } },
    history: [],
    dialog: { kind: 'none' },
    toast: null,
    saveState: 'saved',

    async load() {
      try {
        const library = await window.pyra.loadLibrary()
        const first = library.projects[0]
        set({ library, route: first === undefined ? { kind: 'library', scope: { kind: 'recent' } } : { kind: 'library', scope: { kind: 'project', projectId: first.id } } })
      } catch (error) {
        set({ loadError: error instanceof Error ? error.message : String(error) })
      }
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

    openPaper(id, focus = null) {
      const paper = get().library?.papers.find((p) => p.id === id)
      if (paper === undefined) return
      get().updatePaper(id, { lastOpenedAt: Date.now(), status: paper.status === 'unread' ? 'reading' : paper.status })
      get().navigate({ kind: 'reader', paperId: id, focus })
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
            abstract: '',
            projectIds: projectId === null ? [] : [projectId],
            tagIds,
            status: 'unread',
            progress: 0,
            starred: false,
            pdfFile: file.pdfFile,
            pageCount: file.pageCount,
            notes: '',
            addedAt: now + i,
            lastOpenedAt: null
          }
        })
        return { ...lib, papers: [...added, ...lib.papers] }
      })
      return ids
    },

    removePaper(id) {
      mutate((lib) => ({
        ...lib,
        papers: lib.papers.filter((p) => p.id !== id),
        highlights: lib.highlights.filter((h) => h.paperId !== id).map((h) => ({ ...h, links: h.links.filter((l) => l !== id) }))
      }))
    },

    addHighlight(input) {
      const id = newHighlightId()
      mutate((lib) => ({ ...lib, highlights: [...lib.highlights, { ...input, id, comment: '', links: [], createdAt: Date.now() }] }))
      return id
    },

    updateHighlight(id, patch) {
      mutate((lib) => ({ ...lib, highlights: lib.highlights.map((h) => (h.id === id ? { ...h, ...patch } : h)) }))
    },

    removeHighlight(id) {
      mutate((lib) => ({ ...lib, highlights: lib.highlights.filter((h) => h.id !== id) }))
    },

    addProject(name, color) {
      const id = newProjectId()
      mutate((lib) => ({ ...lib, projects: [...lib.projects, { id, name, color, description: '' }] }))
      return id
    },

    updateSettings(patch) {
      mutate((lib) => ({ ...lib, settings: { ...lib.settings, ...patch } }))
    },

    createDraft({ title, template, projectId }) {
      const id = newDraftId()
      const files = TEMPLATES[template].files(title).map((f) => ({ ...f, id: newDraftFileId() }))
      const [first, ...rest] = files
      if (first === undefined) throw new Error(`template "${template}" has no files`)
      mutate((lib) => ({ ...lib, drafts: [{ id, title, template, projectId, files: [first, ...rest], updatedAt: Date.now() }, ...lib.drafts] }))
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

    addDraftFile(draftId, path) {
      mutate((lib) => ({
        ...lib,
        drafts: lib.drafts.map((d) => (d.id === draftId ? { ...d, files: [...d.files, { id: newDraftFileId(), path, content: '' }] } : d))
      }))
    }
  }
})

export const useLibrary = (): Library => {
  const library = useStore((s) => s.library)
  if (library === null) throw new Error('useLibrary called before the library loaded')
  return library
}
