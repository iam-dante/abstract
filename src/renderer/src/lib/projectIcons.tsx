import { useId, type ReactNode } from 'react'
import type { ProjectIcon as ProjectIconName, Swatch } from '@shared/schema'
import { SWATCH_HEX } from './colors'

/**
 * Project icons, drawn for Abstract: solid shapes in the project's colour with details cut out of them
 * (bubbles in a flask, the slit of a pen nib, the gap around a nucleus). Each has one part that moves
 * when the row, button or card holding it is hovered. See `.project-glyph` in styles.css.
 * All are on a 24-unit grid with cut-outs at least 1.4 units wide, so they still read at 13 px.
 */

/** A four-pointed star with softly pinched sides. */
function star(cx: number, cy: number, r: number, pinch = 0.2): string {
  const k = r * pinch
  return `M${cx} ${cy - r}Q${cx + k} ${cy - k} ${cx + r} ${cy}Q${cx + k} ${cy + k} ${cx} ${cy + r}Q${cx - k} ${cy + k} ${cx - r} ${cy}Q${cx - k} ${cy - k} ${cx} ${cy - r}Z`
}

type Draw = (cut: (id: string) => string) => ReactNode

/** `cut(name)` returns a mask reference; masks are defined inside each drawing with `<Cut id={...}>`. */
function Cut({ id, children }: { id: string; children: ReactNode }): ReactNode {
  return (
    <mask id={id} maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28">
      <rect x="-2" y="-2" width="28" height="28" fill="#fff" />
      <g fill="#000" stroke="#000" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </g>
    </mask>
  )
}

const DRAWINGS: Record<ProjectIconName, Draw> = {
  folder: (cut) => (
    <>
      <Cut id={cut('a')}>
        <circle cx="17" cy="15.8" r="1.5" stroke="none" />
      </Cut>
      <path opacity="0.5" d="M2 7.4A2.4 2.4 0 0 1 4.4 5h4.4l2.1 2.2h8.7A2.4 2.4 0 0 1 22 9.6V10H2Z" />
      <g className="pg-lid">
        <rect x="2" y="11.6" width="20" height="8.6" rx="2.4" mask={`url(#${cut('a')})`} />
      </g>
    </>
  ),
  book: (cut) => (
    <>
      <Cut id={cut('a')}>
        <path d="M15.2 9.4 19.2 9M15.2 12.6 19.2 12.2" strokeWidth="1.5" fill="none" />
      </Cut>
      <path opacity="0.55" d="M11.2 6.2C8.8 4.8 5.6 4.5 2.5 5v13.8c3.1-.4 6.3 0 8.7 1.4Z" />
      <g className="pg-page">
        <path d="M12.8 6.2c2.4-1.4 5.6-1.7 8.7-1.2v13.8c-3.1-.4-6.3 0-8.7 1.4Z" mask={`url(#${cut('a')})`} />
      </g>
    </>
  ),
  brain: (cut) => (
    <>
      <Cut id={cut('a')}>
        <g fill="none" strokeWidth="1.5">
          <path d="M11.4 9.2c-1.7 0-2.8-1-3-2.4M11.4 14c-1.9 0-3.5-1.2-4.1-2.7M7.6 16.8c.7-.8 1.9-1 2.8-.6" />
          <path d="M12.6 9.2c1.7 0 2.8-1 3-2.4M12.6 14c1.9 0 3.5-1.2 4.1-2.7M16.4 16.8c-.7-.8-1.9-1-2.8-.6" />
        </g>
      </Cut>
      <g mask={`url(#${cut('a')})`}>
        <path className="pg-left" d="M11.2 4.5C8 4.2 5.2 5.8 4.6 8.6c-1.8 1-2.2 4-.8 5.6-.2 2.8 2 5.2 4.8 5.2 1 .6 1.9.7 2.6.5Z" />
        <path className="pg-right" opacity="0.55" d="M12.8 4.5c3.2-.3 6 1.3 6.6 4.1 1.8 1 2.2 4 .8 5.6.2 2.8-2 5.2-4.8 5.2-1 .6-1.9.7-2.6.5Z" />
      </g>
    </>
  ),
  flask: (cut) => (
    <>
      <Cut id={cut('a')}>
        <path d="M6.8 13.7c2-1 3.4 1 5.3 0s3.4 1 5.3 0" strokeWidth="1.5" fill="none" />
        <g className="pg-bubbles" stroke="none">
          <circle cx="10" cy="17.3" r="1.15" />
          <circle cx="13.7" cy="16.1" r="0.85" />
          <circle cx="12.3" cy="18.8" r="0.65" />
        </g>
      </Cut>
      <path d="M9 3h6v1.6h-.8v4.6l5.3 8.6c.9 1.5-.2 3.2-1.9 3.2H6.4c-1.7 0-2.8-1.7-1.9-3.2l5.3-8.6V4.6H9Z" mask={`url(#${cut('a')})`} />
    </>
  ),
  atom: (cut) => (
    <>
      <Cut id={cut('a')}>
        <circle cx="12" cy="12" r="4" stroke="none" />
      </Cut>
      <circle cx="12" cy="12" r="2.4" />
      <g mask={`url(#${cut('a')})`}>
        <g className="pg-orbits" fill="none" stroke="currentColor" strokeWidth="1.7" opacity="0.6">
          <ellipse cx="12" cy="12" rx="9.6" ry="3.7" />
          <ellipse cx="12" cy="12" rx="9.6" ry="3.7" transform="rotate(60 12 12)" />
          <ellipse cx="12" cy="12" rx="9.6" ry="3.7" transform="rotate(120 12 12)" />
        </g>
      </g>
    </>
  ),
  eye: (cut) => (
    <>
      <Cut id={cut('a')}>
        <circle cx="12" cy="12" r="4.7" stroke="none" />
      </Cut>
      <Cut id={cut('b')}>
        <circle cx="13" cy="11" r="0.9" stroke="none" />
      </Cut>
      <path d="M1.8 12C4.5 7.1 8 5 12 5s7.5 2.1 10.2 7c-2.7 4.9-6.2 7-10.2 7s-7.5-2.1-10.2-7Z" mask={`url(#${cut('a')})`} />
      <g className="pg-pupil">
        <circle cx="12" cy="12" r="2.7" mask={`url(#${cut('b')})`} />
      </g>
    </>
  ),
  sparkles: (cut) => (
    <>
      <Cut id={cut('a')}>
        <path d={star(9.8, 13.6, 2.7, 0.24)} stroke="none" />
      </Cut>
      <path d={star(9.8, 13.6, 8.2)} mask={`url(#${cut('a')})`} />
      <path className="pg-twinkle" opacity="0.55" d={star(18.6, 5.4, 3.6, 0.24)} />
    </>
  ),
  graduation: (cut) => (
    <>
      <Cut id={cut('a')}>
        <circle cx="12" cy="9" r="1.3" stroke="none" />
      </Cut>
      <path d="M12 4 22.5 9 12 14 1.5 9Z" mask={`url(#${cut('a')})`} />
      <path opacity="0.5" d="M6 12.9v3.5C6 18 8.8 19.8 12 19.8s6-1.8 6-3.4v-3.5l-6 2.9Z" />
      <g className="pg-tassel">
        <path d="M20.4 9.6V14.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="20.4" cy="16.2" r="1.5" />
      </g>
    </>
  ),
  code: (cut) => (
    <>
      <Cut id={cut('a')}>
        <path d="M7.2 9.3 10.2 12l-3 2.7" strokeWidth="1.9" fill="none" />
        <path className="pg-cursor" d="M12.4 15.1h3.9" strokeWidth="1.9" />
      </Cut>
      <rect x="2.5" y="4" width="19" height="16" rx="3.2" mask={`url(#${cut('a')})`} />
    </>
  ),
  globe: (cut) => (
    <>
      <Cut id={cut('a')}>
        <g fill="none" strokeWidth="1.5">
          <path d="M2 12h20" />
          <ellipse className="pg-spin" cx="12" cy="12" rx="3.9" ry="10.2" />
        </g>
      </Cut>
      <circle cx="12" cy="12" r="9.6" mask={`url(#${cut('a')})`} />
    </>
  ),
  microscope: (cut) => (
    <>
      <Cut id={cut('a')}>
        <path d="M8.3 6.8 13.2 4.2" strokeWidth="1.3" />
      </Cut>
      <g opacity="0.5">
        <rect x="4" y="19" width="16" height="2.6" rx="1.3" />
        <rect x="5.4" y="14.6" width="7.4" height="1.9" rx="0.95" />
        <path d="M14.8 19c3.6-1.4 4.7-6.6 1.4-9.6" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      </g>
      <g className="pg-tube" mask={`url(#${cut('a')})`}>
        <rect x="8.7" y="1.8" width="4.6" height="10.8" rx="1.3" transform="rotate(-28 11 7.2)" />
        <rect x="10.4" y="11.6" width="2.6" height="2.4" rx="0.6" transform="rotate(-28 11.7 12.8)" />
      </g>
    </>
  ),
  lightbulb: (cut) => (
    <>
      <Cut id={cut('a')}>
        <path d="M10 17.5v-5l1-3.4 1 2 1-2 1 3.4v5" strokeWidth="1.5" fill="none" />
      </Cut>
      <path d="M12 2.8c-4 0-7 3-7 6.8 0 2.6 1.4 4.3 2.8 5.6.7.7 1.2 1.4 1.2 2.2h6c0-.8.5-1.5 1.2-2.2 1.4-1.3 2.8-3 2.8-5.6 0-3.8-3-6.8-7-6.8Z" mask={`url(#${cut('a')})`} />
      <g opacity="0.5">
        <rect x="9" y="18.6" width="6" height="1.5" rx="0.75" />
        <rect x="10.2" y="21" width="3.6" height="1.3" rx="0.65" />
      </g>
      <g className="pg-rays" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
        <path d="M2.8 4.2 4 5.4M21.2 4.2 20 5.4M1.4 10h1.3M22.6 10h-1.3" />
      </g>
    </>
  ),
  rocket: (cut) => (
    <>
      <Cut id={cut('a')}>
        <circle cx="12" cy="9.4" r="2.2" stroke="none" />
      </Cut>
      <g className="pg-ship">
        <path d="M12 1.8c3.6 2.4 5 6.4 5 10.6v4H7v-4c0-4.2 1.4-8.2 5-10.6Z" mask={`url(#${cut('a')})`} />
        <path opacity="0.5" d="M5.9 13.2 3.5 15.8V19l2.4-1.2ZM18.1 13.2l2.4 2.6V19l-2.4-1.2Z" />
        <path className="pg-flame" d="M10 17.8h4c0 2.1-1 3.5-2 4.6-1-1.1-2-2.5-2-4.6Z" />
      </g>
    </>
  ),
  layers: () => (
    <>
      <path className="pg-top" d="M12 2.8 21 7.4 12 12 3 7.4Z" />
      <path opacity="0.6" d="M3.5 12 12 16.3l8.5-4.3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path className="pg-bottom" opacity="0.35" d="M3.5 16.3 12 20.6l8.5-4.3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  network: (cut) => (
    <>
      <Cut id={cut('a')}>
        <g stroke="none">
          <circle cx="12" cy="12" r="4.6" />
          <circle cx="5" cy="6" r="3.1" />
          <circle cx="19" cy="4.8" r="2.6" />
          <circle cx="19.8" cy="17.2" r="3.3" />
          <circle cx="6.2" cy="19.4" r="2.7" />
        </g>
      </Cut>
      <Cut id={cut('b')}>
        <circle cx="12" cy="12" r="1.5" stroke="none" />
      </Cut>
      <path opacity="0.55" d="M12 12 5 6M12 12l7-7.2M12 12l7.8 5.2M12 12l-5.8 7.4" fill="none" stroke="currentColor" strokeWidth="1.7" mask={`url(#${cut('a')})`} />
      <circle cx="12" cy="12" r="3.4" mask={`url(#${cut('b')})`} />
      <circle className="pg-n1" cx="5" cy="6" r="2.2" />
      <circle className="pg-n2" cx="19" cy="4.8" r="1.7" />
      <circle className="pg-n3" cx="19.8" cy="17.2" r="2.4" />
      <circle className="pg-n4" cx="6.2" cy="19.4" r="1.8" />
    </>
  ),
  pen: (cut) => (
    <>
      <Cut id={cut('a')}>
        <circle cx="12" cy="11.6" r="1.6" stroke="none" />
        <path d="M12 13.4v6.4" strokeWidth="1.3" />
        <path d="M7.6 7.5h8.8" strokeWidth="1.3" />
      </Cut>
      <g className="pg-nib">
        <path d="M12 21.6c-2.5-2.5-6-6.1-6-9.9 0-2 1.4-3.2 2.6-3.8L10 2.5h4l1.4 5.4c1.2.6 2.6 1.8 2.6 3.8 0 3.8-3.5 7.4-6 9.9Z" mask={`url(#${cut('a')})`} />
      </g>
    </>
  )
}

export function ProjectGlyph({ icon, color, size = 15 }: { icon: ProjectIconName; color: Swatch; size?: number }): ReactNode {
  const base = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const draw = DRAWINGS[icon] ?? DRAWINGS.folder
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      className={`project-glyph pg-${icon} shrink-0`}
      style={{ color: SWATCH_HEX[color] }}
      fill="currentColor"
    >
      {draw((name) => `pg${base}${name}`)}
    </svg>
  )
}
