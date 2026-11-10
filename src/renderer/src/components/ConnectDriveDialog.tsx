import { useEffect, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { Check, Cloud, ExternalLink, FileJson, HardDrive, Loader2, Lock } from 'lucide-react'
import { useStore } from '@/state/store'
import { Button, Modal } from './ui'

type StepState = 'done' | 'current' | 'todo'

function Step({ n, state, title, children }: { n: number; state: StepState; title: string; children: ReactNode }): ReactNode {
  return (
    <li className={clsx('flex gap-3 rounded-lg border p-3', state === 'current' ? 'border-accent/60 bg-accent-soft/40' : 'border-line')}>
      <span className={clsx('flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold', state === 'done' ? 'bg-green-500 text-white' : state === 'current' ? 'bg-accent text-white' : 'bg-muted text-fg-muted')}>
        {state === 'done' ? <Check size={12} /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{title}</div>
        <div className="mt-0.5 text-[12px] text-fg-muted">{children}</div>
      </div>
    </li>
  )
}

export function ConnectDriveDialog(): ReactNode {
  const close = useStore((s) => s.closeDialog)
  const openDialog = useStore((s) => s.openDialog)
  const drive = useStore((s) => s.drive)
  const refreshDrive = useStore((s) => s.refreshDrive)
  const importDriveClient = useStore((s) => s.importDriveClient)
  const connectDrive = useStore((s) => s.connectDrive)

  useEffect(() => {
    void refreshDrive()
  }, [refreshDrive])

  const configured = drive.status?.configured === true
  const account = drive.status?.account ?? null
  const synced = drive.status?.lastSync != null

  return (
    <Modal onClose={close} width={480} labelledBy="drive-title">
      <div className="px-6 pt-6 pb-2 text-center">
        <div className="mb-4 flex items-center justify-center gap-3 text-fg-muted">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted"><HardDrive size={18} /></span>
          <span className="tracking-[0.3em] text-fg-subtle">·····</span>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent"><Cloud size={18} /></span>
        </div>
        <h2 id="drive-title" className="text-[16px] font-semibold">Keep your library in Google Drive</h2>
        <p className="mt-1 text-[12px] text-fg-muted">You sign in on Google’s own page in your browser. Abstract never sees your password.</p>
      </div>
      <ol className="mx-6 mt-3 space-y-2">
        <Step n={1} state={configured ? 'done' : 'current'} title="Add your Google OAuth client">
          {configured ? (
            'Client found.'
          ) : (
            <>
              Create a <b>Desktop app</b> OAuth client in Google Cloud and download its JSON file. The steps are in <code className="font-mono">docs/GOOGLE_DRIVE.md</code>.
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => void importDriveClient()}>
                  <FileJson size={13} /> Choose client file…
                </Button>
                <Button size="sm" variant="ghost" onClick={() => window.open('https://console.cloud.google.com/apis/credentials', '_blank')}>
                  <ExternalLink size={13} /> Open Google Cloud
                </Button>
              </div>
            </>
          )}
        </Step>
        <Step n={2} state={account !== null ? 'done' : configured ? 'current' : 'todo'} title="Sign in with Google in your browser">
          {account !== null ? `Signed in as ${account}.` : drive.busy === 'connecting' ? 'Finish signing in on the browser tab Abstract opened…' : 'Abstract asks only for files it creates (drive.file).'}
        </Step>
        <Step n={3} state={synced ? 'done' : account !== null ? 'current' : 'todo'} title="First upload">
          {drive.busy === 'syncing' ? 'Uploading your library…' : synced ? `Uploaded to ${drive.status?.folder ?? 'Drive'}.` : 'library.json and your PDFs go to a “Abstract” folder in My Drive.'}
        </Step>
      </ol>
      {drive.error !== null && <p className="mx-6 mt-3 rounded-lg bg-red-500/10 p-3 text-[12px] text-red-600" role="alert">{drive.error}</p>}
      <p className="mx-6 mt-3 flex items-center gap-1.5 text-[11px] text-fg-subtle">
        <Lock size={11} /> Your Google login is encrypted with your system keychain. Abstract cannot read the rest of your Drive.
      </p>
      <div className="mt-4 flex justify-end gap-2 border-t border-line px-6 py-3">
        <Button onClick={() => openDialog({ kind: 'settings', section: 'storage' })}>{account !== null ? 'Done' : 'Keep it on this computer'}</Button>
        {account === null && (
          <Button variant="primary" disabled={!configured || drive.busy !== 'idle'} onClick={() => void connectDrive()} data-testid="google-sign-in">
            {drive.busy === 'connecting' ? <Loader2 size={13} className="animate-spin" /> : null} Sign in with Google
          </Button>
        )}
      </div>
    </Modal>
  )
}
