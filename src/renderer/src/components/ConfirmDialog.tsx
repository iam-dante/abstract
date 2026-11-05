import { type ReactNode } from 'react'
import { useStore } from '@/state/store'
import { Button, Modal } from './ui'

export function ConfirmDialog({ title, body, confirmLabel, onConfirm }: { title: string; body: string; confirmLabel: string; onConfirm: () => void }): ReactNode {
  const close = useStore((s) => s.closeDialog)
  return (
    <Modal onClose={close} width={400} labelledBy="confirm-title">
      <div className="px-5 pt-5 pb-4">
        <h2 id="confirm-title" className="text-[15px] font-semibold">
          {title}
        </h2>
        <p className="mt-1.5 text-[13px] text-fg-muted">{body}</p>
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
        <Button onClick={close}>Cancel</Button>
        <Button
          autoFocus
          variant="destructive"
          onClick={() => {
            close()
            onConfirm()
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
