import { type ReactNode } from 'react'
import { Cloud, HardDrive, Info, Lock } from 'lucide-react'
import { useStore } from '@/state/store'
import { Button, Modal } from './ui'

const STEPS = [
  { title: 'Sign in with Google', body: 'Pyra asks only for access to files it creates (drive.file scope).' },
  { title: 'Choose a folder', body: 'Pick where the library lives in your Drive, for example “My Drive / Pyra”.' },
  { title: 'First upload', body: 'PDFs, highlights and drafts are uploaded. Later changes sync in the background.' }
]

export function ConnectDriveDialog(): ReactNode {
  const close = useStore((s) => s.closeDialog)
  const openDialog = useStore((s) => s.openDialog)
  return (
    <Modal onClose={close} width={460} labelledBy="drive-title">
      <div className="px-6 pt-6 pb-2 text-center">
        <div className="mb-4 flex items-center justify-center gap-3 text-fg-muted">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted"><HardDrive size={18} /></span>
          <span className="tracking-[0.3em] text-fg-subtle">·····</span>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent"><Cloud size={18} /></span>
        </div>
        <h2 id="drive-title" className="text-[16px] font-semibold">Keep your library in Google Drive</h2>
        <p className="mt-1 text-[12px] text-fg-muted">Your library stays on this computer. Drive keeps a synced copy you can open anywhere.</p>
      </div>
      <ol className="mx-6 mt-3 space-y-2">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-3 rounded-lg border border-line p-3">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-fg-muted">{i + 1}</span>
            <span>
              <span className="block text-[13px] font-medium">{step.title}</span>
              <span className="block text-[12px] text-fg-muted">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mx-6 mt-3 flex gap-2 rounded-lg bg-amber-500/10 p-3 text-[12px] text-fg">
        <Info size={14} className="mt-0.5 shrink-0 text-amber-600" />
        <span>
          Drive sync is not connected in this build. It needs a Google Cloud OAuth client ID, which you configure yourself. See <code className="font-mono">docs/GOOGLE_DRIVE.md</code>.
        </span>
      </div>
      <p className="mx-6 mt-3 flex items-center gap-1.5 text-[11px] text-fg-subtle">
        <Lock size={11} /> Pyra can only see files it created. It cannot read the rest of your Drive.
      </p>
      <div className="mt-4 flex justify-end gap-2 border-t border-line px-6 py-3">
        <Button onClick={() => openDialog({ kind: 'settings', section: 'storage' })}>Keep it on this computer</Button>
        <Button variant="primary" disabled title="Requires a Google OAuth client ID">
          Sign in with Google
        </Button>
      </div>
    </Modal>
  )
}
