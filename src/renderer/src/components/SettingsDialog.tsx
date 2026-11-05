import { useEffect, type ReactNode } from 'react'
import { timeAgo } from '@/lib/time'
import { clsx } from 'clsx'
import { Check, Cloud, HardDrive, Highlighter, Keyboard, Link2, Lock, Monitor, Moon, Palette, BookOpen, Sun, X } from 'lucide-react'
import { HIGHLIGHT_COLORS, SWATCHES, type Settings } from '@shared/schema'
import { HIGHLIGHT_HEX, SWATCH_HEX } from '@/lib/colors'
import { useLibrary, useStore, type SettingsSection } from '@/state/store'
import { Button, IconButton, Kbd, Toggle } from './ui'

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: ReactNode }> = [
  { id: 'appearance', label: 'Appearance', icon: <Palette size={14} /> },
  { id: 'reading', label: 'Reading', icon: <BookOpen size={14} /> },
  { id: 'highlights', label: 'Highlights', icon: <Highlighter size={14} /> },
  { id: 'storage', label: 'Storage & sync', icon: <Cloud size={14} /> },
  { id: 'shortcuts', label: 'Shortcuts', icon: <Keyboard size={14} /> },
  { id: 'import', label: 'Linking', icon: <Link2 size={14} /> }
]

const TITLES: Record<SettingsSection, string> = {
  appearance: 'Appearance',
  reading: 'Reading',
  highlights: 'Highlights',
  storage: 'Storage & sync',
  shortcuts: 'Shortcuts',
  import: 'Linking'
}

export function SettingsDialog({ section }: { section: SettingsSection }): ReactNode {
  const close = useStore((s) => s.closeDialog)
  const openDialog = useStore((s) => s.openDialog)
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6 dark:bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-label="Settings" className="pop-in flex h-[620px] w-[860px] max-w-full overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
        <nav className="flex w-[200px] shrink-0 flex-col border-r border-line bg-sidebar p-2">
          <div className="px-2 pt-2 pb-2 text-[11px] font-medium text-fg-subtle">Settings</div>
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => openDialog({ kind: 'settings', section: s.id })}
              className={clsx('flex h-7 items-center gap-2 rounded-md px-2 text-[13px]', section === s.id ? 'bg-hover font-medium text-fg' : 'text-fg-muted hover:bg-hover/70')}
            >
              {s.icon}
              {s.label}
            </button>
          ))}
          <div className="mt-auto px-2 pb-1 text-[11px] text-fg-subtle">Pyra 0.1.0</div>
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between px-7 pt-5 pb-1">
            <h2 className="text-[18px] font-semibold">{TITLES[section]}</h2>
            <IconButton label="Close settings" onClick={close}>
              <X size={15} />
            </IconButton>
          </div>
          <div className="scroll-thin flex-1 overflow-y-auto px-7 pb-7">
            {section === 'appearance' && <Appearance />}
            {section === 'reading' && <Reading />}
            {section === 'highlights' && <Highlights />}
            {section === 'storage' && <Storage />}
            {section === 'shortcuts' && <Shortcuts />}
            {section === 'import' && <Linking />}
          </div>
        </div>
      </div>
    </div>
  )
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }): ReactNode {
  return (
    <section className="border-b border-line py-5 last:border-b-0">
      <h3 className="text-[13px] font-semibold">{title}</h3>
      {hint !== undefined && <p className="mt-0.5 mb-3 text-[12px] text-fg-muted">{hint}</p>}
      {hint === undefined && <div className="mb-3" />}
      {children}
    </section>
  )
}

function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  return [useLibrary().settings, useStore((s) => s.updateSettings)]
}

function ThemeCard({ theme, active, onClick }: { theme: Settings['theme']; active: boolean; onClick: () => void }): ReactNode {
  const preview = (dark: boolean): ReactNode => (
    <div className={clsx('flex h-full w-full gap-1.5 p-2', dark ? 'bg-[#1d1d20]' : 'bg-[#f7f7f5]')}>
      <div className={clsx('w-1/4 space-y-1 rounded', dark ? 'bg-[#2a2a2e]' : 'bg-white')}>
        <div className={clsx('m-1 h-1 rounded', dark ? 'bg-neutral-600' : 'bg-neutral-300')} />
      </div>
      <div className={clsx('flex-1 space-y-1 rounded p-1.5', dark ? 'bg-[#26262a]' : 'bg-white')}>
        <div className={clsx('h-1.5 w-1/2 rounded', dark ? 'bg-neutral-500' : 'bg-neutral-400')} />
        <div className={clsx('h-1 w-full rounded', dark ? 'bg-neutral-700' : 'bg-neutral-200')} />
        <div className={clsx('h-1 w-4/5 rounded', dark ? 'bg-neutral-700' : 'bg-neutral-200')} />
      </div>
    </div>
  )
  const label = { light: 'Light', dark: 'Dark', system: 'System' }[theme]
  const icon = { light: <Sun size={12} />, dark: <Moon size={12} />, system: <Monitor size={12} /> }[theme]
  return (
    <button type="button" onClick={onClick} aria-pressed={active} className="flex flex-col gap-1.5 text-left">
      <div className={clsx('h-[86px] w-[150px] overflow-hidden rounded-lg border-2', active ? 'border-accent' : 'border-line')}>
        {theme === 'system' ? (
          <div className="flex h-full">
            <div className="w-1/2 overflow-hidden">{preview(false)}</div>
            <div className="w-1/2 overflow-hidden">{preview(true)}</div>
          </div>
        ) : (
          preview(theme === 'dark')
        )}
      </div>
      <span className="flex items-center gap-1.5 text-[12px] text-fg-muted">
        {icon}
        {label}
      </span>
    </button>
  )
}

function Appearance(): ReactNode {
  const [settings, update] = useSettings()
  return (
    <>
      <Group title="Theme" hint="Choose how Pyra looks. System follows your OS setting.">
        <div className="flex gap-4">
          {(['light', 'dark', 'system'] as const).map((t) => (
            <ThemeCard key={t} theme={t} active={settings.theme === t} onClick={() => update({ theme: t })} />
          ))}
        </div>
      </Group>
      <Group title="Accent color" hint="Used for buttons, selection, links and the reading progress bar.">
        <div className="flex items-center gap-2.5">
          {SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              aria-label={`Accent ${swatch}`}
              aria-pressed={settings.accent === swatch}
              onClick={() => update({ accent: swatch })}
              className="flex h-6 w-6 items-center justify-center rounded-full ring-offset-2 ring-offset-surface"
              style={{ backgroundColor: SWATCH_HEX[swatch], boxShadow: settings.accent === swatch ? `0 0 0 2px var(--surface), 0 0 0 4px ${SWATCH_HEX[swatch]}` : undefined }}
            >
              {settings.accent === swatch && <Check size={12} className="text-white" />}
            </button>
          ))}
          <span className="ml-2 rounded border border-line px-2 py-0.5 font-mono text-[11px] text-fg-muted">{SWATCH_HEX[settings.accent]}</span>
        </div>
      </Group>
      <ReadingControls />
    </>
  )
}

function ReadingControls(): ReactNode {
  const [settings, update] = useSettings()
  const fonts = [
    { id: 'serif', label: 'Serif', className: 'font-serif' },
    { id: 'sans', label: 'Sans', className: 'font-sans' },
    { id: 'mono', label: 'Mono', className: 'font-mono' }
  ] as const
  const tints = [
    { id: 'white', label: 'White', bg: '#ffffff' },
    { id: 'sepia', label: 'Sepia', bg: '#f8f1e3' },
    { id: 'gray', label: 'Gray', bg: '#eeeeec' },
    { id: 'night', label: 'Night', bg: '#1f1f22' }
  ] as const
  return (
    <div className="grid grid-cols-2 gap-6 border-b border-line py-5">
      <div>
        <h3 className="text-[13px] font-semibold">Reading font</h3>
        <p className="mt-0.5 mb-3 text-[12px] text-fg-muted">Used for notes and the LaTeX preview.</p>
        <div className="flex gap-2">
          {fonts.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={settings.readingFont === f.id}
              onClick={() => update({ readingFont: f.id })}
              className={clsx('flex h-[62px] w-[70px] flex-col items-center justify-center rounded-lg border-2', settings.readingFont === f.id ? 'border-accent bg-accent-soft' : 'border-line')}
            >
              <span className={clsx('text-[20px]', f.className)}>Ag</span>
              <span className="text-[11px] text-fg-muted">{f.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3 className="text-[13px] font-semibold">Page tint</h3>
        <p className="mt-0.5 mb-3 text-[12px] text-fg-muted">Tints the PDF page to reduce glare.</p>
        <div className="flex gap-2">
          {tints.map((t) => (
            <button key={t.id} type="button" aria-pressed={settings.pageTint === t.id} onClick={() => update({ pageTint: t.id })} className="flex flex-col items-center gap-1">
              <span className={clsx('h-[46px] w-[46px] rounded-md border-2', settings.pageTint === t.id ? 'border-accent' : 'border-line')} style={{ backgroundColor: t.bg }} />
              <span className="text-[11px] text-fg-muted">{t.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function Reading(): ReactNode {
  return <ReadingControls />
}

function Highlights(): ReactNode {
  const [settings, update] = useSettings()
  return (
    <Group title="Highlight colors" hint="Give each color a meaning. Labels show in the selection toolbar and the notes panel.">
      <div className="grid grid-cols-2 gap-2">
        {HIGHLIGHT_COLORS.map((color) => (
          <label key={color} className="flex h-9 items-center gap-2 rounded-md border border-line px-2.5">
            <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: HIGHLIGHT_HEX[color] }} />
            <input
              value={settings.highlightLabels[color] ?? ''}
              onChange={(e) => update({ highlightLabels: { ...settings.highlightLabels, [color]: e.target.value } })}
              className="flex-1 bg-transparent text-[13px] outline-none"
              aria-label={`${color} label`}
            />
          </label>
        ))}
      </div>
    </Group>
  )
}

function Storage(): ReactNode {
  const [settings, update] = useSettings()
  const openDialog = useStore((s) => s.openDialog)
  const library = useLibrary()
  const drive = settings.storage.kind === 'drive' ? settings.storage : null
  return (
    <>
      <Group title="Where your library lives" hint="Your PDFs, highlights and drafts are always stored on this computer. Sync adds a copy in Google Drive.">
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => update({ storage: { kind: 'local' } })}
            className={clsx('flex items-start gap-3 rounded-lg border-2 p-3 text-left', drive === null ? 'border-accent bg-accent-soft' : 'border-line')}
          >
            <HardDrive size={18} className="mt-0.5 text-fg-muted" />
            <span>
              <span className="block text-[13px] font-medium">This computer only</span>
              <span className="block text-[12px] text-fg-muted">Private. Back up the library folder yourself.</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => openDialog({ kind: 'connectDrive' })}
            className={clsx('flex items-start gap-3 rounded-lg border-2 p-3 text-left', drive !== null ? 'border-accent bg-accent-soft' : 'border-line')}
          >
            <Cloud size={18} className="mt-0.5 text-fg-muted" />
            <span>
              <span className="block text-[13px] font-medium">This computer + Google Drive</span>
              <span className="block text-[12px] text-fg-muted">Keep a synced copy you can open on other machines.</span>
            </span>
          </button>
        </div>
      </Group>
      {drive !== null && <DriveConnected />}
      <Group title="Library contents">
        <div className="grid grid-cols-3 gap-3 text-[12px]">
          {[
            ['Papers', library.papers.length],
            ['Highlights', library.highlights.length],
            ['Drafts', library.drafts.length]
          ].map(([label, n]) => (
            <div key={label} className="rounded-lg border border-line px-3 py-2">
              <div className="text-[18px] font-semibold tabular-nums">{n}</div>
              <div className="text-fg-muted">{label}</div>
            </div>
          ))}
        </div>
      </Group>
      <p className="flex items-center gap-1.5 pt-4 text-[12px] text-fg-subtle">
        <Lock size={12} /> Pyra never sends your papers anywhere unless you turn on sync.
      </p>
    </>
  )
}

function DriveConnected(): ReactNode {
  const drive = useStore((s) => s.drive)
  const refreshDrive = useStore((s) => s.refreshDrive)
  const syncDrive = useStore((s) => s.syncDrive)
  const disconnectDrive = useStore((s) => s.disconnectDrive)
  useEffect(() => {
    void refreshDrive()
  }, [refreshDrive])
  const lastSync = drive.status?.lastSync ?? null
  return (
    <Group title="Google Drive">
      <div className="flex items-center gap-3 rounded-lg border border-line p-3">
        <Cloud size={18} className="text-accent" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium">{drive.status?.account ?? 'Checking…'}</div>
          <div className="text-[12px] text-fg-muted">
            {drive.status?.folder ?? 'My Drive / Pyra'} · {drive.busy === 'syncing' ? 'syncing…' : lastSync === null ? 'not synced yet' : `synced ${timeAgo(lastSync)}`}
          </div>
        </div>
        <Button size="sm" disabled={drive.busy !== 'idle'} onClick={() => void syncDrive()}>
          Sync now
        </Button>
        <Button size="sm" variant="danger" onClick={() => void disconnectDrive()}>
          Disconnect
        </Button>
      </div>
      {drive.error !== null && <p className="mt-2 text-[12px] text-red-600" role="alert">{drive.error}</p>}
      <p className="mt-2 text-[12px] text-fg-subtle">Changes upload automatically about 15 seconds after you stop editing.</p>
    </Group>
  )
}

function Shortcuts(): ReactNode {
  const rows: Array<[string, string]> = [
    ['Search library', '⌘ K'],
    ['Add papers', '⌘ O'],
    ['Open settings', '⌘ ,'],
    ['Zoom in / out (reader)', '⌘ + / ⌘ −'],
    ['Toggle notes panel', '⌘ \\'],
    ['Highlight selection (yellow…purple)', '1 – 5'],
    ['Insert equation (editor)', '⌘ E'],
    ['Go back', '⌘ ['],
    ['Close dialog', 'Esc']
  ]
  return (
    <div className="pt-3">
      {rows.map(([label, keys]) => (
        <div key={label} className="flex h-9 items-center justify-between border-b border-line text-[13px]">
          <span>{label}</span>
          <span className="flex gap-1">
            {keys.split(' ').map((k, i) => (
              <Kbd key={i}>{k}</Kbd>
            ))}
          </span>
        </div>
      ))}
    </div>
  )
}

function Linking(): ReactNode {
  return (
    <Group title="Linking highlights to papers" hint="Select text in the reader, choose Link to paper, and pick a paper from your library. Linked papers show a peek card and appear in that paper's backlinks.">
      <Button onClick={() => useStore.getState().closeDialog()}>
        Got it
      </Button>
    </Group>
  )
}
