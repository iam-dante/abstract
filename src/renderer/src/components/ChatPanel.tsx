import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { clsx } from 'clsx'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ArrowUp, Check, Copy, FileText, KeyRound, NotebookPen, Quote as QuoteIcon, RotateCcw, Sparkles, Square, SquarePen, X } from 'lucide-react'
import { PROVIDERS, modelFor, type AiKeys } from '@shared/ai'
import type { Paper } from '@shared/schema'
import { buildPaperContext, extractPaperText, type PaperText } from '@/lib/paperChat'
import type { Source } from '@/lib/projectChat'
import { useLibrary, useStore } from '@/state/store'
import { useChat, type ChatContext, type ChatMessage, type Quote } from '@/state/chat'
import { ChatMarkdown } from './ChatMarkdown'
import { Button, IconButton, Kbd } from './ui'

const PAPER_SUGGESTIONS = [
  'Summarize this paper in five points',
  'What problem does it solve, and what is new?',
  'Explain the method step by step',
  'What are the main results and limitations?',
  'Walk me through the key equations'
]

const EMPTY: ChatMessage[] = []
const mod = window.abstractApp.platform === 'darwin' ? '⌘' : 'Ctrl'

/** Fetches which providers have a key, again each time a dialog closes (the user may have just added one). */
let lastKeys: AiKeys | null = null

export function useAiKeys(): AiKeys | null {
  const dialog = useStore((s) => s.dialog.kind)
  // Start from the last answer, so switching views does not flash "set up" while the keys load again.
  const [keys, setKeys] = useState<AiKeys | null>(lastKeys)
  useEffect(() => {
    if (dialog !== 'none') return
    let alive = true
    void window.abstractApp.aiKeys().then((k) => {
      lastKeys = k
      if (alive) setKeys(k)
    })
    return () => {
      alive = false
    }
  }, [dialog])
  return keys
}

/** Whether a model is set up to answer: a key where one is needed, and a model chosen. */
export function useAiReady(): { ready: boolean; keysLoaded: boolean; hasKey: boolean; providerLabel: string; model: string } {
  const ai = useLibrary().settings.ai
  const keys = useAiKeys()
  const info = PROVIDERS[ai.provider]
  const model = modelFor(ai)
  const hasKey = info.key !== 'required' || keys?.keys[ai.provider]?.set === true
  return { ready: keys !== null && hasKey && model !== '', keysLoaded: keys !== null, hasKey, providerLabel: info.label, model }
}

function usePaperText(doc: PDFDocumentProxy | null, pdfFile: string | null): { status: 'waiting' | 'reading' | 'ready' | 'error'; text: PaperText | null } {
  const [state, setState] = useState<{ status: 'waiting' | 'reading' | 'ready' | 'error'; text: PaperText | null }>({ status: 'waiting', text: null })
  useEffect(() => {
    if (doc === null || pdfFile === null) return
    let alive = true
    setState({ status: 'reading', text: null })
    extractPaperText(doc, pdfFile)
      .then((text) => alive && setState({ status: 'ready', text }))
      .catch(() => alive && setState({ status: 'error', text: null }))
    return () => {
      alive = false
    }
  }, [doc, pdfFile])
  return state
}

type PaperProps = {
  paper: Paper
  doc: PDFDocumentProxy | null
  onJumpToPage: (page: number) => void
  /** Changes whenever the reader wants the question box focused (⌘J, Ask AI on a selection). */
  focusToken: number
}

/** The reader's Ask AI tab: questions about the open paper. */
export function ChatPanel({ paper, doc, onJumpToPage, focusToken }: PaperProps): ReactNode {
  const ai = useLibrary().settings.ai
  const updatePaper = useStore((s) => s.updatePaper)
  const notify = useStore((s) => s.notify)
  const paperText = usePaperText(doc, paper.pdfFile)
  const context = useMemo(() => (paperText.text === null ? null : buildPaperContext(paper, paperText.text, ai.context)), [paper, paperText.text, ai.context])

  const addToNotes = (answer: ChatMessage, question: string): void => {
    const title = question !== '' ? question : 'From the AI assistant'
    const block = `## ${title.replace(/\n+/g, ' ')}\n${answer.text.trim()}`
    updatePaper(paper.id, { notes: paper.notes.trim() === '' ? block : `${paper.notes.trimEnd()}\n\n${block}` })
    notify('Added to reading notes')
  }

  return (
    <ChatThread
      threadKey={paper.id}
      contextFor={context === null ? null : () => ({ system: context.system })}
      status={<ContextStatus status={paperText.status} context={context} hasPdf={paper.pdfFile !== null} />}
      empty={{
        title: 'Ask about this paper',
        description: 'The assistant reads the whole paper with your question. Answers point to the pages they come from, so you can check them.',
        suggestions: PAPER_SUGGESTIONS,
        tip: (
          <>
            Tip: select text in the paper and choose <span className="font-medium text-fg-muted">Ask AI</span> to ask about that passage. <Kbd>{mod} J</Kbd> jumps here.
          </>
        )
      }}
      inputLabel="Ask about this paper"
      placeholder="Ask about this paper…"
      thinking="Reading the paper…"
      onCite={onJumpToPage}
      onNotes={addToNotes}
      focusToken={focusToken}
    />
  )
}

export type ChatThreadProps = {
  /** Which conversation: a paper id, or `project:` and a project id. */
  threadKey: string
  /** What goes with a question. Null while the paper text is still being read. */
  contextFor: ((question: string) => ChatContext) | null
  /** One line about what the assistant can see, shown in the header. */
  status: ReactNode
  empty: { title: string; description: string; suggestions: readonly string[]; tip?: ReactNode }
  inputLabel: string
  placeholder: string
  /** Shown while waiting for the first words of an answer. */
  thinking: string
  onCite: (page: number) => void
  onSource?: (source: Source, page: number | null) => void
  /** Saves an answer to reading notes. Left out where there are no notes to add to. */
  onNotes?: (answer: ChatMessage, question: string) => void
  focusToken?: number
}

/** A conversation with the assistant: header, messages and question box. */
export function ChatThread({ threadKey, contextFor, status, empty, inputLabel, placeholder, thinking, onCite, onSource, onNotes, focusToken = 0 }: ChatThreadProps): ReactNode {
  const ai = useLibrary().settings.ai
  const openDialog = useStore((s) => s.openDialog)
  const thread = useChat((s) => s.threads[threadKey] ?? EMPTY)
  const quote = useChat((s) => s.quotes[threadKey] ?? null)
  const { send, retry, stop, clear, setQuote } = useChat.getState()
  const { ready, keysLoaded, hasKey, providerLabel, model } = useAiReady()
  const busy = thread.some((m) => m.status === 'streaming')

  const draft = useChat((s) => s.drafts[threadKey] ?? '')
  const setDraft = (text: string): void => useChat.getState().setDraft(threadKey, text)
  const input = useRef<HTMLTextAreaElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)

  useEffect(() => {
    input.current?.focus()
  }, [focusToken])

  // Follow a streaming answer unless the user scrolled up to read.
  useLayoutEffect(() => {
    const el = scroller.current
    if (el !== null && pinned.current) el.scrollTop = el.scrollHeight
  }, [thread])

  useLayoutEffect(() => {
    const el = input.current
    if (el === null) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [draft])

  const canSend = ready && contextFor !== null && !busy && (draft.trim() !== '' || quote !== null)
  const submit = (question: string = draft): void => {
    if (!ready || contextFor === null || busy || (question.trim() === '' && quote === null)) return
    pinned.current = true
    setDraft('')
    void send(threadKey, { question, quote, context: contextFor(`${quote?.text ?? ''} ${question}`), ai })
  }
  const askAgain = (): void => {
    if (contextFor === null) return
    const last = [...thread].reverse().find((m) => m.role === 'user')
    void retry(threadKey, { context: contextFor(`${last?.quote?.text ?? ''} ${last?.text ?? ''}`), ai })
  }
  const questionBefore = (index: number): string =>
    thread
      .slice(0, index)
      .reverse()
      .find((m) => m.role === 'user')?.text ?? ''
  const openSettings = (): void => openDialog({ kind: 'settings', section: 'ai' })

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="chat-panel">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-4">
        {status}
        <span className="flex-1" />
        <button type="button" onClick={openSettings} title="Change model" className="flex h-6 max-w-[55%] min-w-0 items-center gap-1.5 rounded-md px-1.5 text-[11.5px] text-fg-muted transition-colors hover:bg-hover hover:text-fg">
          <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', ready ? 'bg-emerald-500' : 'bg-[color-mix(in_srgb,var(--fg)_25%,transparent)]')} />
          <span className="truncate">{model === '' ? providerLabel : model}</span>
        </button>
        {thread.length > 0 && (
          <IconButton label="New chat" className="h-6 min-w-6" onClick={() => clear(threadKey)}>
            <SquarePen size={13} />
          </IconButton>
        )}
      </div>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
        className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-4"
      >
        {thread.length === 0 ? (
          <EmptyState {...empty} ready={ready} keysLoaded={keysLoaded} hasKey={hasKey} providerLabel={providerLabel} disabled={contextFor === null || busy} onSuggest={submit} onSettings={openSettings} />
        ) : (
          <div className="space-y-5">
            {thread.map((m, i) =>
              m.role === 'user' ? (
                <UserMessage key={m.id} message={m} onJump={onCite} />
              ) : (
                <AnswerMessage
                  key={m.id}
                  message={m}
                  last={i === thread.length - 1}
                  thinking={thinking}
                  onJump={onCite}
                  onSource={onSource}
                  onRetry={askAgain}
                  onNotes={onNotes === undefined ? undefined : () => onNotes(m, questionBefore(i))}
                  onSettings={openSettings}
                />
              )
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 px-3 pt-1 pb-3">
        <div className={clsx('rounded-xl bg-surface shadow-sm transition-shadow focus-within:shadow-[0_0_0_1px_var(--accent),0_0_0_4px_color-mix(in_srgb,var(--accent)_14%,transparent)]', !ready && 'opacity-60')}>
          {quote !== null && <QuoteChip quote={quote} onRemove={() => setQuote(threadKey, null)} onJump={onCite} />}
          <textarea
            ref={input}
            aria-label={inputLabel}
            value={draft}
            rows={1}
            disabled={!ready}
            placeholder={!ready ? 'Connect a model to start asking' : quote !== null ? 'Ask about this passage…' : placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              } else if (e.key === 'Escape' && busy) {
                e.preventDefault()
                stop(threadKey)
              }
            }}
            className="block max-h-[180px] w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-[13px] leading-[1.5] outline-none placeholder:text-fg-subtle"
          />
          <div className="flex items-center gap-2 px-2.5 pb-2">
            <span className="flex items-center gap-1 pl-1 text-[11px] text-fg-subtle">
              <Kbd>↵</Kbd> send <span className="mx-0.5">·</span> <Kbd>⇧↵</Kbd> new line
            </span>
            <span className="flex-1" />
            {busy ? (
              <button type="button" aria-label="Stop answering" title="Stop (Esc)" onClick={() => stop(threadKey)} className="press flex h-7 w-7 items-center justify-center rounded-lg bg-fg text-app transition-transform">
                <Square size={10} fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                aria-label="Send question"
                title="Send (↵)"
                disabled={!canSend}
                onClick={() => submit()}
                className="press flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-white transition-[opacity,transform,filter] hover:brightness-110 disabled:opacity-30"
              >
                <ArrowUp size={14} strokeWidth={2.25} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function ContextStatus({ status, context, hasPdf }: { status: 'waiting' | 'reading' | 'ready' | 'error'; context: ReturnType<typeof buildPaperContext> | null; hasPdf: boolean }): ReactNode {
  let label: string
  let tone: 'muted' | 'warn' = 'muted'
  let title = 'The text of this paper is sent with every question.'
  if (!hasPdf) {
    label = 'Details only, no PDF'
    tone = 'warn'
  } else if (status === 'error') {
    label = 'Could not read the text'
    tone = 'warn'
  } else if (context === null) label = 'Reading the paper…'
  else if (context.empty) {
    label = 'No text layer (scanned?)'
    tone = 'warn'
    title = 'This PDF has no selectable text, so the assistant only knows its title and abstract.'
  } else if (context.truncated) {
    label = `Pages 1–${context.pagesIncluded} of ${context.pagesTotal}`
    tone = 'warn'
    title = 'The paper is longer than the context size in Settings → AI assistant, so later pages are left out.'
  } else label = `Whole paper · ${context.pagesTotal} ${context.pagesTotal === 1 ? 'page' : 'pages'}`
  return (
    <span title={title} className={clsx('flex min-w-0 items-center gap-1.5 text-[11.5px]', tone === 'warn' ? 'text-amber-700 dark:text-amber-400' : 'text-fg-subtle')} data-testid="chat-context">
      <FileText size={12} className={clsx('shrink-0', context === null && hasPdf && status !== 'error' && 'animate-pulse')} />
      <span className="truncate">{label}</span>
    </span>
  )
}

function EmptyState({
  title,
  description,
  suggestions,
  tip,
  ready,
  keysLoaded,
  hasKey,
  providerLabel,
  disabled,
  onSuggest,
  onSettings
}: ChatThreadProps['empty'] & { ready: boolean; keysLoaded: boolean; hasKey: boolean; providerLabel: string; disabled: boolean; onSuggest: (q: string) => void; onSettings: () => void }): ReactNode {
  return (
    <div className="fade-in flex min-h-full flex-col pt-6">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
        <Sparkles size={17} />
      </span>
      <h2 className="mt-3.5 text-[17px] font-semibold tracking-[-0.015em]">{title}</h2>
      <p className="mt-1 max-w-[360px] text-[12.5px] leading-[1.5] text-fg-muted">{description}</p>
      {keysLoaded && !ready ? (
        <div className="mt-5 rounded-xl bg-surface p-3.5 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-fg-muted">
              <KeyRound size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium">{hasKey ? 'Choose a model' : `Add your ${providerLabel} API key`}</div>
              <div className="mt-0.5 text-[12px] text-fg-muted">{hasKey ? 'Pick which model answers your questions.' : 'Use OpenAI, Anthropic, Gemini, a local Ollama model, or any compatible server.'}</div>
            </div>
          </div>
          <Button variant="primary" size="sm" className="mt-3 w-full" onClick={onSettings}>
            Set up AI assistant
          </Button>
        </div>
      ) : (
        <div className="stagger mt-5 flex flex-col gap-1">
          {suggestions.map((s) => (
            <button key={s} type="button" disabled={disabled || !ready} onClick={() => onSuggest(s)} className="group flex h-9 items-center gap-2.5 rounded-lg bg-surface px-3 text-left text-[12.5px] text-fg shadow-xs transition-[box-shadow,transform] hover:shadow-sm disabled:opacity-50">
              <Sparkles size={12} className="shrink-0 text-fg-subtle transition-colors group-hover:text-accent" />
              <span className="truncate">{s}</span>
            </button>
          ))}
          {tip !== undefined && <p className="mt-3 text-[11.5px] text-fg-subtle">{tip}</p>}
        </div>
      )}
    </div>
  )
}

function QuoteChip({ quote, onRemove, onJump }: { quote: Quote; onRemove: () => void; onJump: (page: number) => void }): ReactNode {
  return (
    <div className="pop-in mx-2 mt-2 flex items-start gap-2 rounded-lg bg-muted px-2.5 py-2 shadow-[inset_0_0_0_1px_var(--ring)]" data-testid="chat-quote">
      <QuoteIcon size={12} className="mt-0.5 shrink-0 text-accent" />
      <button type="button" onClick={() => onJump(quote.page)} className="line-clamp-2 min-w-0 flex-1 text-left text-[12px] leading-[1.45] text-fg-muted hover:text-fg" title={`Page ${quote.page}`}>
        {quote.text}
      </button>
      <span className="shrink-0 pt-px text-[10.5px] text-fg-subtle tabular-nums">p. {quote.page}</span>
      <button type="button" aria-label="Remove passage" onClick={onRemove} className="-mr-0.5 shrink-0 rounded p-0.5 text-fg-subtle hover:bg-hover hover:text-fg">
        <X size={12} />
      </button>
    </div>
  )
}

function UserMessage({ message, onJump }: { message: ChatMessage; onJump: (page: number) => void }): ReactNode {
  return (
    <div className="flex flex-col items-end gap-1.5">
      {message.quote !== undefined && (
        <button type="button" onClick={() => message.quote !== undefined && onJump(message.quote.page)} className="flex max-w-[88%] items-start gap-2 rounded-lg border-l-2 border-accent bg-accent-soft/60 py-1.5 pr-2.5 pl-2 text-left text-[12px] leading-[1.45] text-fg-muted hover:text-fg">
          <span className="line-clamp-3">{message.quote.text}</span>
          <span className="shrink-0 text-[10.5px] text-fg-subtle tabular-nums">p. {message.quote.page}</span>
        </button>
      )}
      {message.text !== '' && <div className="max-w-[88%] rounded-xl rounded-br-[4px] bg-muted px-3 py-2 text-[13px] leading-[1.5] whitespace-pre-wrap shadow-[inset_0_0_0_1px_var(--ring)]">{message.text}</div>}
    </div>
  )
}

function AnswerMessage({
  message,
  last,
  thinking,
  onJump,
  onSource,
  onRetry,
  onNotes,
  onSettings
}: {
  message: ChatMessage
  last: boolean
  thinking: string
  onJump: (page: number) => void
  onSource?: (source: Source, page: number | null) => void
  onRetry: () => void
  onNotes?: () => void
  onSettings: () => void
}): ReactNode {
  const [copied, setCopied] = useState(false)
  const streaming = message.status === 'streaming'
  return (
    <div className="group/answer" data-testid="chat-answer">
      {message.text === '' && streaming ? (
        <div className="flex h-6 items-center gap-2 text-[12.5px] text-fg-subtle">
          <span className="thinking-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          {thinking}
        </div>
      ) : (
        message.text !== '' && (
          <div className={clsx('text-[13px] leading-[1.62] text-fg', streaming && 'streaming-caret')}>
            <ChatMarkdown text={message.text} onCite={onJump} streaming={streaming} sources={message.sources} onSource={onSource} />
          </div>
        )
      )}

      {message.status === 'error' && (
        <div className="mt-1 flex items-start gap-2.5 rounded-lg bg-red-500/[0.07] px-3 py-2 text-[12px] text-red-700 shadow-[inset_0_0_0_1px_rgb(239_68_68/0.18)] dark:text-red-400" role="alert">
          <span className="min-w-0 flex-1">{message.error}</span>
          {/Settings/.test(message.error ?? '') ? (
            <button type="button" onClick={onSettings} className="shrink-0 font-medium underline-offset-2 hover:underline">
              Open settings
            </button>
          ) : (
            last && (
              <button type="button" onClick={onRetry} className="shrink-0 font-medium underline-offset-2 hover:underline">
                Try again
              </button>
            )
          )}
        </div>
      )}

      {!streaming && message.status !== 'error' && message.text !== '' && (
        <div className={clsx('mt-1.5 -ml-1.5 flex items-center gap-0.5 transition-opacity', last ? 'opacity-100' : 'opacity-0 group-hover/answer:opacity-100 focus-within:opacity-100')}>
          <IconButton
            label={copied ? 'Copied' : 'Copy answer'}
            className="h-6 min-w-6"
            onClick={() => {
              void navigator.clipboard.writeText(message.text)
              setCopied(true)
              setTimeout(() => setCopied(false), 1200)
            }}
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
          </IconButton>
          {onNotes !== undefined && (
            <IconButton label="Add to reading notes" className="h-6 min-w-6" onClick={onNotes}>
              <NotebookPen size={12} />
            </IconButton>
          )}
          {last && (
            <IconButton label="Ask again" className="h-6 min-w-6" onClick={onRetry}>
              <RotateCcw size={12} />
            </IconButton>
          )}
          {message.status === 'stopped' && <span className="ml-1 text-[11px] text-fg-subtle">Stopped</span>}
          {message.model !== undefined && <span className="ml-auto truncate pl-2 text-[10.5px] text-fg-subtle">{message.model}</span>}
        </div>
      )}
    </div>
  )
}
