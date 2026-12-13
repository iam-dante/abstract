import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { Check, ChevronDown, ExternalLink, Eye, EyeOff, KeyRound, Lock, PenLine, RefreshCw, Server, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react'
import { AI_PROVIDERS, PROVIDERS, baseUrlFor, modelFor, type AiKeys, type AiProvider, type AiSettings as Ai, type ContextSize } from '@shared/ai'
import { useLibrary, useStore } from '@/state/store'
import { Button } from './ui'

// Mid-tone colors that read on both the light and the dark surface.
const MARKS: Record<AiProvider, { glyph: string; color: string }> = {
  anthropic: { glyph: 'A', color: '#c8643f' },
  openai: { glyph: 'O', color: '#10a37f' },
  gemini: { glyph: 'G', color: '#4f7cff' },
  openrouter: { glyph: 'R', color: '#7c66e6' },
  ollama: { glyph: 'L', color: 'var(--fg-muted)' },
  custom: { glyph: '+', color: 'var(--fg-subtle)' }
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** A text field with things inside it (an icon, a show button, a save button), drawn as one control. */
const fieldShell = 'flex h-9 items-center gap-2 rounded-lg bg-surface pr-1 pl-2.5 shadow-xs transition-shadow focus-within:shadow-[0_0_0_1px_var(--accent),0_0_0_4px_color-mix(in_srgb,var(--accent)_16%,transparent)]'
const fieldInput = 'h-full min-w-0 flex-1 bg-transparent font-mono text-[12px] text-fg outline-none placeholder:font-sans placeholder:text-fg-subtle disabled:opacity-50'

function Mark({ provider, size = 28 }: { provider: AiProvider; size?: number }): ReactNode {
  const mark = MARKS[provider]
  return (
    <span className="flex shrink-0 items-center justify-center rounded-lg font-semibold" style={{ width: size, height: size, fontSize: size * 0.46, backgroundColor: `color-mix(in srgb, ${mark.color} 15%, transparent)`, color: mark.color }}>
      {mark.glyph}
    </span>
  )
}

function Section({ title, hint, children, aside }: { title: string; hint?: ReactNode; children: ReactNode; aside?: ReactNode }): ReactNode {
  return (
    <section className="border-b border-line py-5 last:border-b-0">
      <div className="flex min-h-5 items-center justify-between gap-3">
        <h3 className="text-[13px] font-medium">{title}</h3>
        {aside}
      </div>
      {hint !== undefined ? <p className="mt-0.5 mb-3 text-[12px] leading-[1.5] text-fg-muted">{hint}</p> : <div className="mb-3" />}
      {children}
    </section>
  )
}

type Connection = { state: 'idle' | 'loading' | 'ok' | 'error'; count: number; error: string }

export function AiSettings(): ReactNode {
  const ai = useLibrary().settings.ai
  const updateSettings = useStore((s) => s.updateSettings)
  const update = useCallback((patch: Partial<Ai>) => updateSettings({ ai: { ...ai, ...patch } }), [ai, updateSettings])
  const [keys, setKeys] = useState<AiKeys | null>(null)
  const [connection, setConnection] = useState<Connection>({ state: 'idle', count: 0, error: '' })
  useEffect(() => {
    void window.abstractApp.aiKeys().then(setKeys)
  }, [])

  const provider = ai.provider
  const info = PROVIDERS[provider]
  const keyReady = info.key !== 'required' || keys?.keys[provider]?.set === true
  const baseUrl = baseUrlFor(ai)
  const needsUrl = info.baseUrl === null
  const model = modelFor(ai)

  return (
    <>
      <StatusCard provider={provider} model={model} keyReady={keyReady} needsUrl={needsUrl && baseUrl === ''} connection={connection} />

      <Section title="Provider">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="AI provider">
          {AI_PROVIDERS.map((p) => {
            const active = p === provider
            const saved = keys?.keys[p]?.set === true
            return (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => update({ provider: p })}
                className={clsx('press relative flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-[box-shadow,background-color]', active ? 'bg-accent-soft shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface shadow-xs hover:shadow-sm')}
              >
                <Mark provider={p} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium">{PROVIDERS[p].label}</span>
                  <span className="block truncate text-[11.5px] text-fg-subtle">{PROVIDERS[p].blurb}</span>
                </span>
                {saved && (
                  <span className="absolute top-1/2 right-2.5 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" title="Key saved" aria-label="key saved">
                    <Check size={10} strokeWidth={2.5} />
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </Section>

      {needsUrl && <ServerAddress key={`url-${provider}`} value={baseUrl} placeholder={info.defaultBaseUrl || 'https://api.example.com/v1'} onCommit={(url) => update({ baseUrls: { ...ai.baseUrls, [provider]: url } })} />}

      {info.key !== 'none' && keys !== null && <ApiKey key={`key-${provider}`} provider={provider} baseUrl={baseUrl} keys={keys} onChange={setKeys} />}

      <ModelPicker
        key={`model-${provider}`}
        provider={provider}
        baseUrl={baseUrl}
        model={model}
        enabled={keyReady && (!needsUrl || baseUrl !== '')}
        keyHint={keys?.keys[provider]?.hint ?? ''}
        onPick={(m) => update({ models: { ...ai.models, [provider]: m } })}
        onConnection={setConnection}
      />

      <Section
        title="Paper sent with each question"
        hint={provider === 'ollama' ? 'Most Ollama models read only a few thousand tokens. Short is safest.' : undefined}
      >
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Paper context size">
          {(
            [
              ['short', 'Short', 'First ~8k tokens', 1],
              ['standard', 'Standard', 'First ~50k tokens', 2],
              ['full', 'Whole paper', 'Up to ~300k tokens', 3]
            ] as Array<[ContextSize, string, string, number]>
          ).map(([id, label, detail, bars]) => {
            const active = ai.context === id
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => update({ context: id })}
                className={clsx('press flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-[box-shadow,background-color]', active ? 'bg-accent-soft shadow-[0_0_0_1.5px_var(--accent)]' : 'bg-surface shadow-xs hover:shadow-sm')}
              >
                <span className="flex h-6 items-end gap-[3px]" aria-hidden>
                  {[1, 2, 3].map((n) => (
                    <span key={n} className={clsx('w-[4px] rounded-[1.5px]', n <= bars ? (active ? 'bg-accent' : 'bg-fg-muted') : 'bg-line')} style={{ height: 8 + n * 5 }} />
                  ))}
                </span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-medium">{label}</span>
                  <span className="block text-[11px] text-fg-muted">{detail}</span>
                </span>
              </button>
            )
          })}
        </div>
      </Section>

      <p className="flex items-start gap-1.5 pt-4 text-[12px] leading-[1.5] text-fg-subtle">
        <Lock size={12} className="mt-0.5 shrink-0" />
        <span>The paper and your question go to {provider === 'ollama' ? 'Ollama on this computer' : provider === 'custom' ? 'the server above' : info.label} only when you ask. Chats are not saved.</span>
      </p>
    </>
  )
}

/** One line that says whether the assistant is ready, and what to do if not. */
function StatusCard({ provider, model, keyReady, needsUrl, connection }: { provider: AiProvider; model: string; keyReady: boolean; needsUrl: boolean; connection: Connection }): ReactNode {
  const info = PROVIDERS[provider]
  const [tone, label] = needsUrl
    ? (['warn', 'Add the server address'] as const)
    : !keyReady
      ? (['warn', 'Add your API key'] as const)
      : connection.state === 'error'
        ? (['error', 'Cannot connect'] as const)
        : model === ''
          ? (['warn', 'Choose a model'] as const)
          : connection.state === 'loading'
            ? (['muted', 'Checking…'] as const)
            : (['ok', 'Ready'] as const)
  return (
    <div className="mt-4 flex items-center gap-3 rounded-xl bg-surface p-3 shadow-xs" data-testid="ai-status">
      <Mark provider={provider} size={34} />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{info.label}</div>
        <div className="truncate font-mono text-[11.5px] text-fg-muted">{model === '' ? 'No model chosen' : model}</div>
      </div>
      <span
        className={clsx(
          'flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium',
          tone === 'ok' && 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400',
          tone === 'warn' && 'bg-amber-500/14 text-amber-700 dark:text-amber-400',
          tone === 'error' && 'bg-red-500/12 text-red-700 dark:text-red-400',
          tone === 'muted' && 'bg-muted text-fg-muted'
        )}
      >
        <span className={clsx('h-1.5 w-1.5 rounded-full bg-current', tone === 'muted' && 'animate-pulse')} />
        {label}
      </span>
    </div>
  )
}

function ServerAddress({ value, placeholder, onCommit }: { value: string; placeholder: string; onCommit: (url: string) => void }): ReactNode {
  const [draft, setDraft] = useState(value)
  const valid = draft.trim() === '' || /^https?:\/\/\S+$/i.test(draft.trim())
  return (
    <Section title="Server address" hint="OpenAI-compatible base URL, ending in /v1.">
      <label className={clsx(fieldShell, 'pr-2.5', !valid && 'shadow-[0_0_0_1px_rgb(220_38_38)]')}>
        <Server size={13} className="shrink-0 text-fg-subtle" />
        <input aria-label="Server address" value={draft} placeholder={placeholder} spellCheck={false} onChange={(e) => setDraft(e.target.value)} onBlur={() => valid && onCommit(draft.trim())} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className={fieldInput} />
      </label>
      {!valid && <p className="mt-1.5 text-[12px] text-red-600">Start the address with http:// or https://</p>}
    </Section>
  )
}

function ApiKey({ provider, baseUrl, keys, onChange }: { provider: AiProvider; baseUrl: string; keys: AiKeys; onChange: (k: AiKeys) => void }): ReactNode {
  const info = PROVIDERS[provider]
  const status = keys.keys[provider]
  const saved = status?.set === true
  const [mode, setMode] = useState<'view' | 'edit' | 'confirmRemove'>(saved ? 'view' : 'edit')
  const [value, setValue] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  // A key for a user-entered server is tied to that server; a new address needs the key again.
  const currentOrigin = useMemo(() => {
    try {
      return new URL(baseUrl).origin
    } catch {
      return null
    }
  }, [baseUrl])
  const boundElsewhere = saved && info.baseUrl === null && status.origin !== currentOrigin

  const save = async (key: string | null): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      const next = await window.abstractApp.aiSetKey(provider, key, baseUrl)
      onChange(next)
      setValue('')
      setShow(false)
      setMode(next.keys[provider]?.set === true ? 'view' : 'edit')
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section
      title={info.key === 'optional' ? 'API key (optional)' : 'API key'}
      aside={
        info.keyUrl !== null && (
          <a href={info.keyUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] text-accent transition-colors hover:bg-accent-soft">
            Get a {info.label} key <ExternalLink size={11} />
          </a>
        )
      }
    >
      {mode === 'view' && saved ? (
        <div className="pop-in flex items-center gap-3 rounded-xl bg-surface p-2.5 pl-3 shadow-xs">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
            <KeyRound size={15} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium">Key saved</span>
            <span className="block truncate font-mono text-[11.5px] tracking-wide text-fg-muted">
              ••••••••{status.hint}
              {status.origin !== null && <span className="font-sans tracking-normal text-fg-subtle"> · for {status.origin.replace(/^https?:\/\//, '')}</span>}
            </span>
          </span>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              onClick={() => {
                setMode('edit')
                setTimeout(() => input.current?.focus(), 0)
              }}
            >
              <PenLine size={12} /> Replace
            </Button>
            <button type="button" aria-label="Remove key" title="Remove key" onClick={() => setMode('confirmRemove')} className="press flex h-7 w-7 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-red-500/10 hover:text-red-600">
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      ) : mode === 'confirmRemove' ? (
        <div role="alertdialog" aria-label="Remove key" className="pop-in flex items-center gap-3 rounded-xl bg-red-500/[0.06] p-2.5 pl-3 shadow-[inset_0_0_0_1px_rgb(239_68_68/0.22)]">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-500/12 text-red-600 dark:text-red-400">
            <Trash2 size={14} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-medium">Remove this key?</span>
            <span className="block text-[11.5px] text-fg-muted">The assistant stops until you add one again.</span>
          </span>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode('view')}>
            Cancel
          </Button>
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => void save(null)}>
            Remove key
          </Button>
        </div>
      ) : (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (value.trim() !== '') void save(value)
          }}
        >
          <label className={clsx(fieldShell, 'flex-1')}>
            <KeyRound size={13} className="shrink-0 text-fg-subtle" />
            <input
              ref={input}
              aria-label={`${info.label} API key`}
              type={show ? 'text' : 'password'}
              value={value}
              autoComplete="off"
              spellCheck={false}
              placeholder={saved ? 'Paste the new key' : info.key === 'optional' ? 'Paste a key if your server needs one' : `Paste your key (${info.keyPlaceholder})`}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && saved) {
                  e.stopPropagation()
                  e.nativeEvent.stopImmediatePropagation()
                  setMode('view')
                }
              }}
              className={fieldInput}
            />
            <button type="button" aria-label={show ? 'Hide key' : 'Show key'} title={show ? 'Hide key' : 'Show key'} onClick={() => setShow((s) => !s)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-fg-subtle transition-colors hover:bg-hover hover:text-fg">
              {show ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>
            <Button type="submit" size="sm" variant="primary" disabled={busy || value.trim() === ''} className="h-7">
              {busy ? 'Saving…' : 'Save key'}
            </Button>
          </label>
          {saved && (
            <Button variant="ghost" className="h-9" onClick={() => setMode('view')}>
              Cancel
            </Button>
          )}
        </form>
      )}
      {boundElsewhere && mode === 'view' && (
        <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-amber-700 dark:text-amber-400" role="alert">
          <ShieldAlert size={12} className="shrink-0" /> This key is for {status.origin?.replace(/^https?:\/\//, '') ?? 'another server'}. Replace it to use it with this address.
        </p>
      )}
      {error !== '' && (
        <p className="mt-2 text-[12px] text-red-700 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
      <p className={clsx('mt-2 flex items-center gap-1.5 text-[11.5px]', keys.encrypted ? 'text-fg-subtle' : 'text-amber-700 dark:text-amber-400')}>
        {keys.encrypted ? <ShieldCheck size={12} className="shrink-0" /> : <ShieldAlert size={12} className="shrink-0" />}
        {keys.encrypted ? 'Encrypted with your system keychain. Never in backups or sync.' : 'No keychain on this computer, so the key is stored unencrypted. Never in backups or sync.'}
      </p>
    </Section>
  )
}

function ModelPicker({
  provider,
  baseUrl,
  model,
  enabled,
  keyHint,
  onPick,
  onConnection
}: {
  provider: AiProvider
  baseUrl: string
  model: string
  enabled: boolean
  keyHint: string
  onPick: (model: string) => void
  onConnection: (c: Connection) => void
}): ReactNode {
  const [models, setModels] = useState<string[] | null>(null)
  const [state, setState] = useState<Connection['state']>('idle')
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState(model)
  const [cursor, setCursor] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)

  const load = useCallback(async (): Promise<void> => {
    setState('loading')
    onConnection({ state: 'loading', count: 0, error: '' })
    try {
      const found = await window.abstractApp.aiModels({ provider, baseUrl })
      setModels(found)
      setState('ok')
      onConnection({ state: 'ok', count: found.length, error: '' })
    } catch (e) {
      setError(errorText(e))
      setState('error')
      onConnection({ state: 'error', count: 0, error: errorText(e) })
    }
  }, [provider, baseUrl, onConnection])

  // Load the list whenever the key or address that it depends on changes.
  useEffect(() => {
    if (enabled) void load()
    else onConnection({ state: 'idle', count: 0, error: '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, keyHint, provider, baseUrl])
  useEffect(() => setQuery(model), [model])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (box.current !== null && !box.current.contains(e.target as Node)) {
        setOpen(false)
        setQuery(model)
      }
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open, model])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const all = models ?? []
    return q === '' || q === model.toLowerCase() ? all : all.filter((m) => m.toLowerCase().includes(q))
  }, [models, query, model])
  useEffect(() => setCursor(Math.max(0, filtered.indexOf(model))), [filtered, model])
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [cursor, open])

  const commit = (value: string): void => {
    const id = value.trim()
    setOpen(false)
    if (id !== '' && id !== model) onPick(id)
    else setQuery(model)
  }
  const custom = query.trim() !== '' && query.trim() !== model && !(models ?? []).includes(query.trim())

  return (
    <Section
      title="Model"
      hint={enabled ? undefined : PROVIDERS[provider].key === 'required' ? 'Save a key first.' : 'Enter the server address first.'}
      aside={
        enabled && (
          <Button size="sm" variant="ghost" onClick={() => void load()} disabled={state === 'loading'} className="-mr-1.5 h-6 px-2 text-[12px] font-normal">
            <RefreshCw size={11} className={state === 'loading' ? 'animate-spin' : ''} /> {state === 'loading' ? 'Checking…' : 'Test connection'}
          </Button>
        )
      }
    >
      <div ref={box} className="relative">
        <label className={clsx(fieldShell, 'pr-2.5', !enabled && 'opacity-60')}>
          <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', state === 'ok' && model !== '' ? 'bg-emerald-500' : state === 'error' ? 'bg-red-500' : 'bg-[color-mix(in_srgb,var(--fg)_22%,transparent)]')} />
          <input
            aria-label="Model"
            role="combobox"
            aria-expanded={open}
            value={query}
            spellCheck={false}
            disabled={!enabled}
            placeholder={models !== null && models.length > 0 ? 'Choose a model' : 'model-id'}
            onFocus={(e) => {
              setOpen(true)
              e.currentTarget.select()
            }}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
              setCursor(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                setOpen(true)
                setCursor((c) => Math.max(0, Math.min(filtered.length - 1, c + (e.key === 'ArrowDown' ? 1 : -1))))
              }
              if (e.key === 'Enter') commit(open && filtered[cursor] !== undefined && !custom ? filtered[cursor] : query)
              // The first Escape closes the list; the next one closes Settings.
              if (e.key === 'Escape' && open) {
                e.stopPropagation()
                e.nativeEvent.stopImmediatePropagation()
                setOpen(false)
                setQuery(model)
              }
            }}
            className={fieldInput}
          />
          {models !== null && models.length > 0 && <span className="shrink-0 text-[11px] text-fg-subtle tabular-nums">{models.length}</span>}
          <ChevronDown size={13} className={clsx('shrink-0 text-fg-subtle transition-transform', open && 'rotate-180')} />
        </label>
        {open && enabled && (filtered.length > 0 || custom) && (
          <div ref={list} role="listbox" className="pop-in scroll-thin absolute top-[calc(100%+4px)] right-0 left-0 z-10 max-h-[232px] overflow-y-auto rounded-xl bg-surface p-1 shadow-xl">
            {custom && (
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => commit(query)} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] text-fg-muted hover:bg-hover">
                Use <span className="font-mono text-fg">{query.trim()}</span>
              </button>
            )}
            {filtered.slice(0, 200).map((m, i) => (
              <button
                key={m}
                type="button"
                role="option"
                data-index={i}
                aria-selected={m === model}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setCursor(i)}
                onClick={() => commit(m)}
                className={clsx('flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-left font-mono text-[12px]', i === cursor && 'bg-hover', m === model && 'text-accent')}
              >
                <span className="truncate">{m}</span>
                {m === model && <Check size={12} className="shrink-0" />}
              </button>
            ))}
          </div>
        )}
      </div>
      {state === 'ok' && models !== null && (
        <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-emerald-700 dark:text-emerald-400">
          <Check size={12} /> Connected · {models.length} {models.length === 1 ? 'model' : 'models'} available
          {model === '' && <span className="text-fg-muted">· choose one above</span>}
        </p>
      )}
      {state === 'error' && (
        <p className="mt-2 rounded-lg bg-red-500/[0.06] px-3 py-2 text-[12px] text-red-700 shadow-[inset_0_0_0_1px_rgb(239_68_68/0.18)] dark:text-red-400" role="alert">
          {error}
        </p>
      )}
    </Section>
  )
}
