import { useEffect, useSyncExternalStore } from 'react'
import { SWATCH_HEX } from './colors'
import { useStore } from '@/state/store'

const query = window.matchMedia('(prefers-color-scheme: dark)')
const subscribe = (cb: () => void): (() => void) => {
  query.addEventListener('change', cb)
  return () => query.removeEventListener('change', cb)
}
const systemDark = (): boolean => query.matches

export function useResolvedTheme(): 'light' | 'dark' {
  const theme = useStore((s) => s.library?.settings.theme ?? 'light')
  const dark = useSyncExternalStore(subscribe, systemDark)
  return theme === 'system' ? (dark ? 'dark' : 'light') : theme
}

export function useApplyAppearance(): void {
  const resolved = useResolvedTheme()
  const accent = useStore((s) => s.library?.settings.accent ?? 'blue')
  const tint = useStore((s) => s.library?.settings.pageTint ?? 'white')
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', resolved === 'dark')
    root.style.setProperty('--accent', SWATCH_HEX[accent])
    if (resolved === 'light') root.style.setProperty('--accent-soft', `color-mix(in srgb, ${SWATCH_HEX[accent]} 10%, white)`)
    else root.style.removeProperty('--accent-soft')
    root.dataset.tint = tint
  }, [resolved, accent, tint])
}
