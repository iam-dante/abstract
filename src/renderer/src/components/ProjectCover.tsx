import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { clsx } from 'clsx'
import { ImageOff, Shuffle } from 'lucide-react'
import type { Project } from '@shared/schema'
import { availablePaintings, COVER_GROUPS, coverUrl, paintingById, randomPainting } from '@/lib/covers'
import { SWATCH_HEX } from '@/lib/colors'
import { useStore } from '@/state/store'
import type { MenuAnchor } from './Menu'

const coverButton = 'press flex h-7 items-center gap-1.5 rounded-md bg-surface/90 px-2.5 text-[12px] font-medium text-fg-muted shadow-xs backdrop-blur-md transition-colors hover:text-fg'

/** The painting across the top of a project page, with controls to change, reposition or remove it. */
export function ProjectCover({ project }: { project: Project & { cover: NonNullable<Project['cover']> } }): ReactNode {
  const updateProject = useStore((s) => s.updateProject)
  const [picker, setPicker] = useState<MenuAnchor | null>(null)
  const [moving, setMoving] = useState<number | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const painting = paintingById(project.cover.id)
  const url = coverUrl(project.cover.id)
  const y = moving ?? project.cover.y

  const startDrag = (event: React.MouseEvent): void => {
    if (moving === null || event.button !== 0) return
    event.preventDefault()
    const startY = event.clientY
    const startPos = moving
    const height = frame.current?.offsetHeight ?? 240
    const move = (e: MouseEvent): void => setMoving(Math.max(0, Math.min(100, startPos - ((e.clientY - startY) / height) * 60)))
    const up = (): void => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  return (
    <div ref={frame} className="group/cover relative h-[240px] w-full shrink-0 overflow-hidden bg-muted" data-testid="project-cover" onMouseDown={startDrag} style={{ cursor: moving !== null ? 'ns-resize' : undefined }}>
      {url !== null ? (
        <img src={url} alt={painting === undefined ? '' : `${painting.title} by ${painting.artist}`} draggable={false} className="fade-in absolute inset-0 h-full w-full object-cover select-none" style={{ objectPosition: `50% ${y}%` }} />
      ) : (
        <div className="absolute inset-0" style={{ background: `linear-gradient(120deg, color-mix(in srgb, ${SWATCH_HEX[project.color]} 30%, var(--muted)), var(--muted))` }} />
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/35 to-transparent opacity-0 transition-opacity duration-300 group-hover/cover:opacity-100" />

      {moving !== null ? (
        <>
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="rounded-md bg-black/45 px-3 py-1.5 text-[12px] font-medium text-white backdrop-blur-md">Drag the painting to reposition</span>
          </div>
          <div className="absolute right-4 bottom-3 flex gap-1.5" onMouseDown={(e) => e.stopPropagation()}>
            <button type="button" className={coverButton} onClick={() => setMoving(null)}>
              Cancel
            </button>
            <button
              type="button"
              className={clsx(coverButton, 'text-fg')}
              onClick={() => {
                updateProject(project.id, { cover: { id: project.cover.id, y: Math.round(moving) } })
                setMoving(null)
              }}
            >
              Save position
            </button>
          </div>
        </>
      ) : (
        <>
          {painting !== undefined && (
            <div className="pointer-events-none absolute top-3 right-4 max-w-[60%] truncate rounded-md bg-black/35 px-2 py-1 text-[11.5px] text-white/90 opacity-0 backdrop-blur-md transition-opacity duration-300 group-hover/cover:opacity-100">
              <span className="font-medium">{painting.title}</span> · {painting.artist}, {painting.year}
            </div>
          )}
          <div className="absolute right-4 bottom-3 flex gap-1.5 opacity-0 transition-opacity duration-200 group-hover/cover:opacity-100 focus-within:opacity-100">
            <button
              type="button"
              className={coverButton}
              onClick={(e) => {
                const box = e.currentTarget.getBoundingClientRect()
                setPicker({ x: box.right, y: box.bottom + 6 })
              }}
            >
              Change cover
            </button>
            {url !== null && (
              <button type="button" className={coverButton} onClick={() => setMoving(project.cover.y)}>
                Reposition
              </button>
            )}
            <button type="button" className={coverButton} onClick={() => updateProject(project.id, { cover: null })}>
              Remove
            </button>
          </div>
        </>
      )}
      {picker !== null && <CoverPicker project={project} anchor={picker} onClose={() => setPicker(null)} />}
    </div>
  )
}

/** "Add cover" on a project without one: picks a painting at random, which can then be changed. */
export function AddCoverButton({ project }: { project: Project }): ReactNode {
  const updateProject = useStore((s) => s.updateProject)
  if (availablePaintings().length === 0) return null
  return (
    <button
      type="button"
      onClick={() => {
        const painting = randomPainting()
        if (painting !== null) updateProject(project.id, { cover: { id: painting.id, y: painting.y } })
      }}
      className="press flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-fg-subtle opacity-0 transition-[opacity,background-color,color] group-hover/heading:opacity-100 hover:bg-hover hover:text-fg-muted focus-visible:opacity-100"
    >
      <Shuffle size={13} />
      Add cover
    </button>
  )
}

export function CoverPicker({ project, anchor, onClose }: { project: Project; anchor: MenuAnchor; onClose: () => void }): ReactNode {
  const ref = useRef<HTMLDivElement>(null)
  const updateProject = useStore((s) => s.updateProject)
  const paintings = availablePaintings()
  const WIDTH = 540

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

  const choose = (id: string, y: number): void => updateProject(project.id, { cover: { id, y } })

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label="Choose a cover painting"
      onMouseDown={(e) => e.stopPropagation()}
      style={{ left: Math.max(12, Math.min(anchor.x - WIDTH, window.innerWidth - WIDTH - 12)), top: Math.min(anchor.y, window.innerHeight - 480), width: WIDTH }}
      className="pop-in fixed z-[70] rounded-xl bg-surface p-3 shadow-xl"
    >
      <div className="mb-2 flex items-center justify-between">
        <div className="text-[13px] font-medium text-fg">Cover painting</div>
        <div className="flex gap-1">
          <button
            type="button"
            className="press flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-fg-muted hover:bg-hover hover:text-fg"
            onClick={() => {
              const painting = randomPainting(project.cover?.id)
              if (painting !== null) choose(painting.id, painting.y)
            }}
          >
            <Shuffle size={13} />
            Random
          </button>
          {project.cover !== null && (
            <button type="button" className="press flex h-7 items-center rounded-md px-2 text-[12px] text-fg-muted hover:bg-hover hover:text-fg" onClick={() => updateProject(project.id, { cover: null })}>
              Remove
            </button>
          )}
        </div>
      </div>
      {paintings.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-8 text-center text-[12.5px] text-fg-subtle">
          <ImageOff size={18} />
          The cover paintings are not part of this build.
        </div>
      ) : (
        <div className="scroll-thin max-h-[400px] overflow-y-auto pr-1">
          {COVER_GROUPS.map(({ group, label }) => (
            <div key={group} className="mb-3 last:mb-0">
              <div className="eyebrow mb-1.5">{label}</div>
              <div className="grid grid-cols-4 gap-1.5">
                {paintings
                  .filter((p) => p.group === group)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      title={`${p.title} · ${p.artist}, ${p.year}`}
                      aria-label={`Cover ${p.title} by ${p.artist}`}
                      aria-pressed={project.cover?.id === p.id}
                      onClick={() => choose(p.id, p.y)}
                      className={clsx('press group/thumb relative h-[68px] overflow-hidden rounded-md shadow-xs', project.cover?.id === p.id && 'ring-2 ring-accent ring-offset-2 ring-offset-surface')}
                    >
                      <img src={coverUrl(p.id) ?? ''} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 ease-[var(--ease-smooth)] group-hover/thumb:scale-[1.06]" style={{ objectPosition: `50% ${p.y}%` }} />
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-2.5 border-t border-line pt-2 text-[11px] leading-[15px] text-fg-subtle">Public-domain works from the Art Institute of Chicago.</div>
    </div>,
    document.body
  )
}
