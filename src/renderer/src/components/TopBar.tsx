import type { ReactNode } from 'react'
import { clsx } from 'clsx'

export const TOP_BAR_HEIGHT = 52

export function TopBar({ children, className }: { children?: ReactNode; className?: string }): ReactNode {
  return <header className={clsx('drag flex h-[52px] shrink-0 items-center border-b border-line', className)}>{children}</header>
}
