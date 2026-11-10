import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { clsx } from 'clsx'

export type MenuItem = { kind: 'item'; label: string; icon?: ReactNode; danger?: boolean; onSelect: () => void } | { kind: 'separator' }

export type MenuAnchor = { x: number; y: number }

export function ContextMenu({ anchor, items, onClose }: { anchor: MenuAnchor; items: MenuItem[]; onClose: () => void }): ReactNode {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState(anchor)

  useLayoutEffect(() => {
    const el = ref.current
    if (el === null) return
    const { width, height } = el.getBoundingClientRect()
    setPos({ x: Math.min(anchor.x, window.innerWidth - width - 8), y: Math.min(anchor.y, window.innerHeight - height - 8) })
  }, [anchor])

  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      if (ref.current !== null && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  // Rendered into <body>: a fixed element inside a transformed or animated ancestor (a lifted
  // card, a list that fades in) would otherwise be placed relative to that ancestor.
  return createPortal(
    <div ref={ref} role="menu" style={{ left: pos.x, top: pos.y }} className="pop-in fixed z-[70] min-w-[200px] rounded-xl bg-surface/95 p-1 shadow-xl backdrop-blur-xl">
      {items.map((item, i) =>
        item.kind === 'separator' ? (
          <div key={i} className="mx-2 my-1 h-px bg-line" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            onClick={() => {
              onClose()
              item.onSelect()
            }}
            className={clsx('flex h-[30px] w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13px] transition-colors duration-100', item.danger === true ? 'text-red-600 hover:bg-red-500/10' : 'hover:bg-hover')}
          >
            <span className="flex w-4 justify-center text-fg-muted">{item.icon}</span>
            {item.label}
          </button>
        )
      )}
    </div>,
    document.body
  )
}
