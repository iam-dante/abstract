import { useEffect, type ReactNode } from 'react'
import { useStore } from '@/state/store'
import { useApplyAppearance } from '@/lib/theme'
import { pickAndImport } from '@/lib/importPdfs'
import { Sidebar } from '@/components/Sidebar'
import { AddPapersDialog } from '@/components/AddPapersDialog'
import { SettingsDialog } from '@/components/SettingsDialog'
import { ConnectDriveDialog } from '@/components/ConnectDriveDialog'
import { LinkPaperDialog, SearchDialog } from '@/components/Palettes'
import { LibraryView } from '@/views/LibraryView'
import { ReaderView } from '@/views/ReaderView'
import { DraftView } from '@/views/DraftView'
import { NewDraftView } from '@/views/NewDraftView'
import { HighlightsView } from '@/views/HighlightsView'
import { GraphView } from '@/views/GraphView'
import { TrashView } from '@/views/TrashView'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { CiteInDraftDialog } from '@/components/CiteInDraftDialog'
import { WelcomeGuide } from '@/components/WelcomeGuide'

export function App(): ReactNode {
  const loaded = useStore((s) => s.library !== null)
  const loadError = useStore((s) => s.loadError)
  const load = useStore((s) => s.load)
  useApplyAppearance()

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey)) return
      const { openDialog, back, dialog } = useStore.getState()
      if (e.key === 'k') {
        e.preventDefault()
        openDialog({ kind: 'search' })
      } else if (e.key === 'o') {
        e.preventDefault()
        void pickAndImport()
      } else if (e.key === ',') {
        e.preventDefault()
        openDialog({ kind: 'settings', section: 'appearance' })
      } else if (e.key === '[' && dialog.kind === 'none') {
        e.preventDefault()
        back()
      }
    }
    const preventFileNavigation = (e: DragEvent): void => e.preventDefault()
    window.addEventListener('keydown', onKey)
    window.addEventListener('dragover', preventFileNavigation)
    window.addEventListener('drop', preventFileNavigation)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('dragover', preventFileNavigation)
      window.removeEventListener('drop', preventFileNavigation)
    }
  }, [])

  if (loadError !== null) {
    return (
      <div className="flex h-full items-center justify-center p-10 text-center">
        <div>
          <h1 className="text-[16px] font-semibold">Abstract could not open your library</h1>
          <p className="mt-2 max-w-md text-[13px] text-fg-muted">{loadError}</p>
        </div>
      </div>
    )
  }
  if (!loaded) return <div className="drag flex h-full items-center justify-center text-[13px] text-fg-subtle">Opening library…</div>

  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="flex min-w-0 flex-1">
        <Route />
      </main>
      <Dialogs />
      <Toast />
    </div>
  )
}

function Route(): ReactNode {
  const route = useStore((s) => s.route)
  switch (route.kind) {
    case 'library':
      return <LibraryView scope={route.scope} />
    case 'reader':
      return <ReaderView paperId={route.paperId} focus={route.focus} page={route.page ?? null} />
    case 'draft':
      return <DraftView draftId={route.draftId} />
    case 'newDraft':
      return <NewDraftView />
    case 'highlights':
      return <HighlightsView />
    case 'graph':
      return <GraphView projectId={route.projectId ?? null} idea={route.idea ?? null} />
    case 'trash':
      return <TrashView />
    default: {
      const exhaustive: never = route
      return exhaustive
    }
  }
}

function Dialogs(): ReactNode {
  const dialog = useStore((s) => s.dialog)
  switch (dialog.kind) {
    case 'none':
      return null
    case 'addPapers':
      return <AddPapersDialog key={dialog.files.length} files={dialog.files} />
    case 'settings':
      return <SettingsDialog section={dialog.section} />
    case 'connectDrive':
      return <ConnectDriveDialog />
    case 'linkPaper':
      return <LinkPaperDialog highlightId={dialog.highlightId} />
    case 'search':
      return <SearchDialog />
    case 'guide':
      return <WelcomeGuide />
    case 'citeInDraft':
      return <CiteInDraftDialog text={dialog.text} citeKey={dialog.citeKey} />
    case 'confirm':
      return <ConfirmDialog title={dialog.title} body={dialog.body} confirmLabel={dialog.confirmLabel} onConfirm={dialog.onConfirm} />
    default: {
      const exhaustive: never = dialog
      return exhaustive
    }
  }
}

function Toast(): ReactNode {
  const toast = useStore((s) => s.toast)
  if (toast === null) return null
  return (
    <div key={toast.id} role="status" className="pop-in fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-md bg-[#111]/92 px-3.5 py-2 text-[12.5px] font-medium text-white shadow-xl backdrop-blur-md dark:bg-[#f4f3f1]/95 dark:text-[#111]">
      {toast.text}
    </div>
  )
}
