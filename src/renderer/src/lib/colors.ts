import type { HighlightColor, Swatch } from '@shared/schema'

export const SWATCH_HEX: Record<Swatch, string> = {
  blue: '#2f6feb',
  orange: '#e8833a',
  purple: '#8b5cf6',
  green: '#2f9e5b',
  pink: '#e0569b',
  teal: '#14a3a3',
  red: '#e5484d',
  gray: '#8a8a90'
}

export const HIGHLIGHT_HEX: Record<HighlightColor, string> = {
  yellow: '#facc15',
  green: '#4ade80',
  blue: '#60a5fa',
  pink: '#f472b6',
  purple: '#a78bfa'
}

export const chipStyle = (swatch: Swatch): { color: string; backgroundColor: string } => ({
  color: SWATCH_HEX[swatch],
  backgroundColor: `color-mix(in srgb, ${SWATCH_HEX[swatch]} 12%, transparent)`
})
