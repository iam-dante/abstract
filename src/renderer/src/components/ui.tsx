import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { X } from 'lucide-react'
import type { Swatch } from '@shared/schema'
import { chipStyle } from '@/lib/colors'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'destructive'; size?: 'sm' | 'md' }

export function Button({ variant = 'secondary', size = 'md', className, ...rest }: ButtonProps): ReactNode {
  return (
    <button
      type="button"
      {...rest}
      className={clsx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors disabled:opacity-50',
        size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-[13px]',
        variant === 'primary' && 'bg-accent text-white hover:brightness-110',
        variant === 'secondary' && 'border border-line bg-surface text-fg hover:bg-hover',
        variant === 'ghost' && 'text-fg-muted hover:bg-hover hover:text-fg',
        variant === 'danger' && 'text-red-600 hover:bg-red-500/10',
        variant === 'destructive' && 'bg-red-600 text-white hover:bg-red-700',
        className
      )}
    />
  )
}

export function IconButton({ label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }): ReactNode {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={clsx('inline-flex h-7 min-w-7 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-hover hover:text-fg disabled:opacity-40', className)}
    />
  )
}

export function Chip({ swatch, children, className }: { swatch: Swatch; children: ReactNode; className?: string }): ReactNode {
  return (
    <span style={chipStyle(swatch)} className={clsx('inline-flex h-5 items-center rounded px-1.5 text-[11px] font-medium whitespace-nowrap', className)}>
      {children}
    </span>
  )
}

export function NeutralChip({ children }: { children: ReactNode }): ReactNode {
  return <span className="inline-flex h-5 items-center rounded bg-muted px-1.5 text-[11px] font-medium whitespace-nowrap text-fg-muted">{children}</span>
}

export function Progress({ value }: { value: number }): ReactNode {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1 w-10 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      <span className="w-8 text-right text-[11px] text-fg-subtle tabular-nums">{Math.round(value * 100)}%</span>
    </div>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }): ReactNode {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={clsx('relative h-[18px] w-8 shrink-0 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-hover')}
    >
      <span className={clsx('absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[16px]' : 'translate-x-[2px]')} />
    </button>
  )
}

export function Kbd({ children }: { children: ReactNode }): ReactNode {
  return <kbd className="rounded border border-line bg-surface px-1 font-sans text-[10px] text-fg-subtle">{children}</kbd>
}

export function Modal({
  onClose,
  children,
  width = 560,
  className,
  labelledBy
}: {
  onClose: () => void
  children: ReactNode
  width?: number
  className?: string
  labelledBy?: string
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    if (ref.current !== null && !ref.current.contains(document.activeElement)) ref.current.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6 dark:bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        style={{ width }}
        className={clsx('pop-in max-h-full overflow-hidden rounded-xl border border-line bg-surface shadow-2xl outline-none', className)}
      >
        {children}
      </div>
    </div>
  )
}

export function ModalHeader({ title, subtitle, onClose, id }: { title: string; subtitle?: string; onClose: () => void; id?: string }): ReactNode {
  return (
    <div className="flex items-start justify-between px-5 pt-4 pb-3">
      <div>
        <h2 id={id} className="text-[15px] font-semibold">
          {title}
        </h2>
        {subtitle !== undefined && <p className="mt-0.5 text-[12px] text-fg-muted">{subtitle}</p>}
      </div>
      <IconButton label="Close" onClick={onClose}>
        <X size={15} />
      </IconButton>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-medium text-fg-muted">{label}</span>
      {children}
    </label>
  )
}

export const inputClass = 'h-8 w-full rounded-md border border-line bg-surface px-2.5 text-[13px] text-fg outline-none placeholder:text-fg-subtle focus:border-accent focus:ring-2 focus:ring-accent/20'
