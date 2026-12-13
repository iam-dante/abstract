import { useEffect, useState, type ReactNode } from 'react'
import { timeAgo } from '@/lib/time'
import { clsx } from 'clsx'
import { ArchiveRestore, Check, Cloud, Download, FolderOpen, HardDrive, Laptop, Highlighter, Keyboard, Link2, Lock, Monitor, Moon, Palette, BookOpen, Sparkles, Sun, X } from 'lucide-react'
import { HIGHLIGHT_COLORS, SWATCHES, type Settings } from '@shared/schema'
import { HIGHLIGHT_HEX, SWATCH_HEX } from '@/lib/colors'
import { useLibrary, useStore, type SettingsSection } from '@/state/store'
import { Button, IconButton, Kbd, Toggle } from './ui'
import { AiSettings } from './AiSettings'
import type { BackupInfo } from '@shared/ipc'

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? '0.2.0'

const SECTIONS: Array<{ id: SettingsSection; label: string; icon: ReactNode }> = [
  { id: 'appearance', label: 'Appearance', icon: <Palette size={14} /> },
  { id: 'reading', label: 'Reading', icon: <BookOpen size={14} /> },
  { id: 'highlights', label: 'Highlights', icon: <Highlighter size={14} /> },
  { id: 'ai', label: 'AI assistant', icon: <Sparkles size={14} /> },
  { id: 'storage', label: 'Storage & backup', icon: <HardDrive size={14} /> },
  { id: 'shortcuts', label: 'Shortcuts', icon: <Keyboard size={14} /> },
  { id: 'import', label: 'Linking', icon: <Link2 size={14} /> }
]

const TITLES: Record<SettingsSection, string> = {
  appearance: 'Appearance',
  reading: 'Reading',
  highlights: 'Highlights',
  ai: 'AI assistant',
  storage: 'Storage & backup',
  shortcuts: 'Shortcuts',
  import: 'Linking'
}

export function SettingsDialog({ section }: { section: SettingsSection }): ReactNode {
  const close = useStore((s) => s.closeDialog)
  const openDialog = useStore((s) => s.openDialog)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])
  return (
    <div className="fade-in fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-6 backdrop-blur-[3px]" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-label="Settings" className="pop-in flex h-[620px] w-[860px] max-w-full overflow-hidden rounded-2xl bg-surface shadow-2xl">
        <nav className="flex w-[208px] shrink-0 flex-col gap-px border-r border-line bg-sidebar p-2.5">
          <div className="px-2 pt-2 pb-2.5 text-[12px] font-[480] text-fg-subtle">Settings</div>
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => openDialog({ kind: 'settings', section: s.id })}
              className={clsx('flex h-[30px] items-center gap-2.5 rounded-lg px-2 text-[13px] transition-[background-color,color,box-shadow]', section === s.id ? 'bg-surface font-medium text-fg shadow-xs' : 'text-fg-muted hover:bg-hover hover:text-fg')}
            >
              {s.icon}
              {s.label}
            </button>
          ))}
          <div className="mt-auto px-2 pb-1 text-[11px] text-fg-subtle">Abstract {APP_VERSION}</div>
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between px-8 pt-6 pb-1">
            <h2 className="text-[18px] font-semibold tracking-[-0.015em]">{TITLES[section]}</h2>
            <IconButton label="Close settings" onClick={close}>
              <X size={15} />
            </IconButton>
          </div>
          <div key={section} className="fade-in scroll-thin flex-1 overflow-y-auto px-8 pb-8">
            {section === 'appearance' && <Appearance />}
            {section === 'reading' && <Reading />}
            {section === 'highlights' && <Highlights />}
            {section === 'ai' && <AiSettings />}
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
      <h3 className="text-[13px] font-medium">{title}</h3>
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
      <div className={clsx('h-[86px] w-[150px] overflow-hidden rounded-xl transition-shadow', active ? 'shadow-[0_0_0_2px_var(--accent),0_0_0_5px_color-mix(in_srgb,var(--accent)_18%,transparent)]' : 'shadow-xs hover:shadow-sm')}>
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
      <Group title="Theme" hint="Choose how Abstract looks. System follows your OS setting.">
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
          <span className="ml-2 rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] text-fg-muted">{SWATCH_HEX[settings.accent]}</span>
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
        <h3 className="text-[13px] font-medium">Reading font</h3>
        <p className="mt-0.5 mb-3 text-[12px] text-fg-muted">Used for notes and the LaTeX preview.</p>
        <div className="flex gap-2">
          {fonts.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={settings.readingFont === f.id}
              onClick={() => update({ readingFont: f.id })}
              className={clsx('flex h-[62px] w-[70px] flex-col items-center justify-center rounded-xl transition-shadow', settings.readingFont === f.id ? 'bg-accent-soft shadow-[0_0_0_2px_var(--accent)]' : 'bg-surface shadow-xs hover:shadow-sm')}
            >
              <span className={clsx('text-[20px]', f.className)}>Ag</span>
              <span className="text-[11px] text-fg-muted">{f.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3 className="text-[13px] font-medium">Page tint</h3>
        <p className="mt-0.5 mb-3 text-[12px] text-fg-muted">Tints the PDF page to reduce glare.</p>
        <div className="flex gap-2">
          {tints.map((t) => (
            <button key={t.id} type="button" aria-pressed={settings.pageTint === t.id} onClick={() => update({ pageTint: t.id })} className="flex flex-col items-center gap-1">
              <span className={clsx('h-[46px] w-[46px] rounded-lg transition-shadow', settings.pageTint === t.id ? 'shadow-[0_0_0_2px_var(--accent),0_0_0_5px_color-mix(in_srgb,var(--accent)_18%,transparent)]' : 'shadow-xs')} style={{ backgroundColor: t.bg }} />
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
    <Group title="Highlight categories" hint="Categories you can give any highlight, like Key claim or Evidence. A new highlight has no category until you pick one.">
      <div className="grid grid-cols-2 gap-2">
        {HIGHLIGHT_COLORS.map((color) => (
          <label key={color} className="flex h-9 items-center gap-2.5 rounded-lg bg-surface px-3 shadow-xs focus-within:shadow-[0_0_0_1px_var(--accent)]">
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
            className={clsx('flex items-start gap-3 rounded-xl p-3.5 text-left transition-shadow', drive === null ? 'bg-accent-soft shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface shadow-xs hover:shadow-sm')}
          >
            <HardDrive size={18} className="mt-0.5 text-fg-muted" />
            <span>
              <span className="block text-[13px] font-medium">This computer only</span>
              <span className="block text-[12px] text-fg-muted">Private. Use a backup file to move or protect it.</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => openDialog({ kind: 'connectDrive' })}
            className={clsx('flex items-start gap-3 rounded-xl p-3.5 text-left transition-shadow', drive !== null ? 'bg-accent-soft shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface shadow-xs hover:shadow-sm')}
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
      <Backup />
      <LibraryFolder />
      <Group title="Library contents">
        <div className="grid grid-cols-3 gap-3 text-[12px]">
          {[
            ['Papers', library.papers.length],
            ['Highlights', library.highlights.length],
            ['Drafts', library.drafts.filter((d) => d.trashedAt === null).length]
          ].map(([label, n]) => (
            <div key={label} className="rounded-xl bg-surface px-3.5 py-2.5 shadow-xs">
              <div className="text-[18px] font-semibold tabular-nums">{n}</div>
              <div className="text-fg-muted">{label}</div>
            </div>
          ))}
        </div>
      </Group>
      <p className="flex items-center gap-1.5 pt-4 text-[12px] text-fg-subtle">
        <Lock size={12} /> Abstract never sends your papers anywhere unless you turn on sync or ask the AI assistant a question.
      </p>
    </>
  )
}

function LibraryFolder(): ReactNode {
  const [dir, setDir] = useState<string | null>(null)
  useEffect(() => {
    void window.abstractApp.dataDir().then(setDir)
  }, [])
  return (
    <Group title="Library folder" hint="Abstract saves here automatically a moment after each change. Reinstalling the app keeps this folder.">
      <div className="flex items-center gap-3 rounded-xl bg-surface p-3 shadow-xs">
        <span className="min-w-0 flex-1 font-mono text-[12px] break-all">{dir ?? '…'}</span>
        <Button size="sm" onClick={() => void window.abstractApp.revealDataDir()}>
          <FolderOpen size={13} /> {window.abstractApp.platform === 'darwin' ? 'Show in Finder' : 'Open folder'}
        </Button>
      </div>
    </Group>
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
      <div className="flex items-center gap-3 rounded-xl bg-surface p-3 shadow-xs">
        <Cloud size={18} className="text-accent" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium">{drive.status?.account ?? 'Checking…'}</div>
          <div className="text-[12px] text-fg-muted">
            {drive.status?.folder ?? 'My Drive / Abstract'} · {drive.busy === 'syncing' ? 'syncing…' : lastSync === null ? 'not synced yet' : `synced ${timeAgo(lastSync)}`}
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
    ['Ask AI about this paper', '⌘ J'],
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

const formatBytes = (n: number): string => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : n < 1024 ** 3 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`)
const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

function Backup(): ReactNode {
  const notify = useStore((s) => s.notify)
  const flushSave = useStore((s) => s.flushSave)
  const suspendSaving = useStore((s) => s.suspendSaving)
  const [busy, setBusy] = useState<'idle' | 'saving' | 'reading' | 'restoring'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<BackupInfo | null>(null)

  const run = async (kind: 'saving' | 'reading', task: () => Promise<void>): Promise<void> => {
    setBusy(kind)
    setError(null)
    try {
      await task()
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      setBusy('idle')
    }
  }

  const save = (): Promise<void> =>
    run('saving', async () => {
      await flushSave()
      const result = await window.abstractApp.backupExport()
      if (result !== null) notify(`Backup saved · ${formatBytes(result.bytes)}`)
    })

  const pick = (): Promise<void> =>
    run('reading', async () => {
      setPending(await window.abstractApp.backupPick())
    })

  const restore = async (info: BackupInfo): Promise<void> => {
    setBusy('restoring')
    setError(null)
    try {
      await flushSave()
      suspendSaving()
      await window.abstractApp.backupRestore(info.path)
      window.location.reload()
    } catch (e) {
      setError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
      // Nothing was replaced. Reload so the app keeps saving the library it still has.
      window.setTimeout(() => window.location.reload(), 2500)
    }
  }

  return (
    <Group title="Backup and moving to a new computer" hint="Save your whole library as one zip file: every paper, highlight, note, project and draft, with images. Restore it on any computer to pick up where you left off.">
      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={busy !== 'idle'} onClick={() => void save()} className="lift flex items-start gap-3 rounded-xl bg-surface p-3.5 text-left shadow-xs disabled:opacity-60">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Download size={16} />
          </span>
          <span>
            <span className="block text-[13px] font-medium">{busy === 'saving' ? 'Saving backup…' : 'Save backup…'}</span>
            <span className="block text-[12px] text-fg-muted">One zip file you can carry anywhere.</span>
          </span>
        </button>
        <button type="button" disabled={busy !== 'idle'} onClick={() => void pick()} className="lift flex items-start gap-3 rounded-xl bg-surface p-3.5 text-left shadow-xs disabled:opacity-60">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-fg-muted">
            <ArchiveRestore size={16} />
          </span>
          <span>
            <span className="block text-[13px] font-medium">{busy === 'reading' ? 'Reading backup…' : 'Restore from backup…'}</span>
            <span className="block text-[12px] text-fg-muted">Choose a backup zip to open here.</span>
          </span>
        </button>
      </div>

      {pending !== null && (
        <div role="alertdialog" aria-label="Restore backup" className="pop-in mt-3 rounded-xl bg-surface p-4 shadow-sm">
          <div className="flex items-start gap-3">
            <ArchiveRestore size={18} className="mt-0.5 shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium">{pending.name}</div>
              <div className="mt-0.5 text-[12px] text-fg-muted">
                Saved {new Date(pending.createdAt).toLocaleString()} · {formatBytes(pending.bytes)}
              </div>
              <div className="mt-2 text-[12px] text-fg-muted">
                {plural(pending.counts.papers, 'paper')} · {plural(pending.counts.highlights, 'highlight')} · {plural(pending.counts.projects, 'project')} · {plural(pending.counts.drafts, 'draft')}
              </div>
              <p className="mt-3 text-[12px] text-fg-muted">This replaces the library on this computer. Your current library is not deleted: it moves to a folder named “Abstract (before restore …)” next to it.</p>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button size="sm" variant="ghost" disabled={busy === 'restoring'} onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" disabled={busy === 'restoring'} onClick={() => void restore(pending)}>
              {busy === 'restoring' ? 'Restoring…' : 'Replace my library'}
            </Button>
          </div>
        </div>
      )}
      {error !== null && (
        <p className="mt-2 text-[12px] text-red-600" role="alert">
          {error}
        </p>
      )}
      <div className="mt-3 flex items-start gap-2.5 rounded-xl bg-muted px-3.5 py-3 text-[12px] text-fg-muted shadow-[inset_0_0_0_1px_var(--ring)]">
        <Laptop size={14} className="mt-px shrink-0" />
        <span>
          On a new computer you can also skip this screen: install Abstract, put the backup zip in <span className="font-mono text-[11px] text-fg">Documents/Abstract</span>, and open the app. It restores the backup on first start.
        </span>
      </div>
    </Group>
  )
}
