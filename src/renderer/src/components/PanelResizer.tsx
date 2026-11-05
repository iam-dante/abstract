import type { ReactNode } from 'react'

export function PanelResizer({ width, min, max, defaultWidth, onResize, onCommit, label = 'Resize panel' }: { width: number; min: number; max: () => number; defaultWidth: number; onResize: (w: number) => void; onCommit: (w: number) => void; label?: string }): ReactNode {
  const clamp = (w: number): number => Math.round(Math.min(Math.max(w, min), Math.max(min, max())))
  const start = (e: React.PointerEvent<HTMLDivElement>): void => {
    e.preventDefault()
    const handle = e.currentTarget
    const pointerId = e.pointerId
    const startX = e.clientX
    const startWidth = width
    let latest = width
    handle.setPointerCapture(pointerId)
    const move = (ev: PointerEvent): void => {
      latest = clamp(startWidth + (startX - ev.clientX))
      onResize(latest)
    }
    const up = (): void => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
      handle.removeEventListener('pointercancel', up)
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId)
      document.body.style.cursor = ''
      onCommit(latest)
    }
    document.body.style.cursor = 'col-resize'
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
    handle.addEventListener('pointercancel', up)
  }
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={start}
      onDoubleClick={() => {
        onResize(defaultWidth)
        onCommit(defaultWidth)
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const next = clamp(width + (e.key === 'ArrowLeft' ? 24 : -24))
          onResize(next)
          onCommit(next)
        }
      }}
      className="group relative z-10 -mx-1 w-2 shrink-0 cursor-col-resize outline-none"
      data-testid="panel-resizer"
    >
      <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line transition-colors group-hover:w-0.5 group-hover:bg-accent group-focus-visible:bg-accent" />
    </div>
  )
}
