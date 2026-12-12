import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { clsx } from 'clsx'
import { PROJECT_ICONS, SWATCHES, type Project } from '@shared/schema'
import { SWATCH_HEX } from '@/lib/colors'
import { ProjectGlyph } from '@/lib/projectIcons'
import { useStore } from '@/state/store'
import type { MenuAnchor } from './Menu'

export function IconPicker({ project, anchor, onClose }: { project: Project; anchor: MenuAnchor; onClose: () => void }): ReactNode {
  const ref = useRef<HTMLDivElement>(null)
  const updateProject = useStore((s) => s.updateProject)

  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      if (ref.current !== null && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label="Choose project icon"
      style={{ left: Math.min(anchor.x, window.innerWidth - 300), top: Math.min(anchor.y, window.innerHeight - 250) }}
      className="pop-in fixed z-[70] w-[292px] rounded-xl bg-surface p-3 shadow-xl"
    >
      <div className="mb-2 text-[11px] font-medium text-fg-subtle">Icon</div>
      <div className="grid grid-cols-8 gap-1">
        {PROJECT_ICONS.map((icon) => (
          <button
            key={icon}
            type="button"
            aria-label={`Icon ${icon}`}
            aria-pressed={project.icon === icon}
            onClick={() => updateProject(project.id, { icon })}
            className={clsx('flex h-8 w-8 items-center justify-center rounded-md', project.icon === icon ? 'bg-accent-soft ring-1 ring-accent' : 'hover:bg-hover')}
          >
            <ProjectGlyph icon={icon} color={project.color} size={18} />
          </button>
        ))}
      </div>
      <div className="mt-3 mb-2 text-[11px] font-medium text-fg-subtle">Color</div>
      <div className="flex gap-1.5">
        {SWATCHES.map((swatch) => (
          <button
            key={swatch}
            type="button"
            aria-label={`Color ${swatch}`}
            aria-pressed={project.color === swatch}
            onClick={() => updateProject(project.id, { color: swatch })}
            className="h-5 w-5 rounded-full"
            style={{ backgroundColor: SWATCH_HEX[swatch], boxShadow: project.color === swatch ? `0 0 0 2px var(--surface), 0 0 0 3.5px ${SWATCH_HEX[swatch]}` : undefined }}
          />
        ))}
      </div>
    </div>,
    document.body
  )
}
