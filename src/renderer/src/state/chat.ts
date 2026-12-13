import { create } from 'zustand'
import { nanoid } from 'nanoid'
import { baseUrlFor, modelFor, type AiSettings, type ChatTurn } from '@shared/ai'
import { questionWithQuote } from '@/lib/paperChat'
import type { Source } from '@/lib/projectChat'

export type Quote = { text: string; page: number }

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  text: string
  quote?: Quote
  status: 'done' | 'streaming' | 'stopped' | 'error'
  error?: string
  /** The model that wrote an answer. */
  model?: string
  /** For an answer about several papers: which paper each [S1] citation meant when it was asked. */
  sources?: Source[]
}

/** What goes with a question: the instructions and paper text, and for a project the papers it cites. */
export type ChatContext = { system: string; sources?: Source[] }

/** A conversation's key: a paper id, or `project:` and a project id. */
type ChatState = {
  /** One conversation per paper or project. Kept for this session only: never saved or synced. */
  threads: Record<string, ChatMessage[]>
  /** A passage waiting in the composer, sent with the next question. */
  quotes: Record<string, Quote | null>
  /** Unsent text in the question box, so switching tabs does not lose it. */
  drafts: Record<string, string>
  setDraft: (key: string, text: string) => void
  send: (key: string, input: { question: string; quote: Quote | null; context: ChatContext; ai: AiSettings }) => Promise<void>
  /** Asks the last question again, replacing a failed or stopped answer. */
  retry: (key: string, input: { context: ChatContext; ai: AiSettings }) => Promise<void>
  stop: (key: string) => void
  clear: (key: string) => void
  setQuote: (key: string, quote: Quote | null) => void
}

const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/** A request too big for the model, which only a smaller context size fixes. */
export function isTooLarge(message: string): boolean {
  return /too large|context length|maximum context|context window|tokens per minute|reduce the length|prompt is too long/i.test(message)
}

export const TOO_LARGE_HINT = 'Choose Short under “Paper sent with each question” in Settings → AI assistant.'

const withHint = (message: string): string => (isTooLarge(message) ? `${message} ${TOO_LARGE_HINT}` : message)

/** The conversation as the model sees it: finished turns only, with quotes inlined. */
function turns(messages: ChatMessage[]): ChatTurn[] {
  const out: ChatTurn[] = []
  for (const m of messages) {
    if (m.role === 'user') out.push({ role: 'user', content: questionWithQuote(m.text, m.quote ?? null) })
    else if (m.status === 'done' || (m.status === 'stopped' && m.text !== '')) out.push({ role: 'assistant', content: m.text })
    else out.pop() // A failed answer: drop its question too, so the roles keep alternating.
  }
  return out
}

let subscribed = false

export const useChat = create<ChatState>((set, get) => {
  const patch = (paperId: string, id: string, change: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)): void =>
    set((s) => ({ threads: { ...s.threads, [paperId]: (s.threads[paperId] ?? []).map((m) => (m.id === id ? { ...m, ...(typeof change === 'function' ? change(m) : change) } : m)) } }))

  /** Which paper and message each running request writes into. */
  const live = new Map<string, { paperId: string; messageId: string }>()

  const ensureSubscribed = (): void => {
    if (subscribed) return
    subscribed = true
    window.abstractApp.onAiDelta(({ id, text }) => {
      const target = live.get(id)
      if (target !== undefined) patch(target.paperId, target.messageId, (m) => ({ text: m.text + text }))
    })
  }

  const ask = async (paperId: string, history: ChatMessage[], { system, sources }: ChatContext, ai: AiSettings): Promise<void> => {
    ensureSubscribed()
    const model = modelFor(ai)
    const answer: ChatMessage = { id: nanoid(8), role: 'assistant', text: '', status: 'streaming', model, ...(sources === undefined ? {} : { sources }) }
    set((s) => ({ threads: { ...s.threads, [paperId]: [...history, answer] } }))
    if (model === '') {
      patch(paperId, answer.id, { status: 'error', error: 'Choose a model in Settings → AI assistant.' })
      return
    }
    const requestId = nanoid(12)
    live.set(requestId, { paperId, messageId: answer.id })
    try {
      const result = await window.abstractApp.aiChat({ id: requestId, provider: ai.provider, model, baseUrl: baseUrlFor(ai), system, messages: turns(history) })
      // The final text is authoritative; deltas may still be in flight.
      patch(paperId, answer.id, { text: result.text, status: result.stopped ? 'stopped' : 'done' })
    } catch (e) {
      patch(paperId, answer.id, { status: 'error', error: withHint(errorText(e)) })
    } finally {
      live.delete(requestId)
    }
  }

  const requestFor = (paperId: string): string | undefined => {
    const streaming = (get().threads[paperId] ?? []).find((m) => m.status === 'streaming')
    return [...live.entries()].find(([, t]) => t.paperId === paperId && t.messageId === streaming?.id)?.[0]
  }

  return {
    threads: {},
    quotes: {},
    drafts: {},
    setDraft(paperId, text) {
      set((s) => ({ drafts: { ...s.drafts, [paperId]: text } }))
    },
    async send(paperId, { question, quote, context, ai }) {
      if (requestFor(paperId) !== undefined) return
      const user: ChatMessage = { id: nanoid(8), role: 'user', text: question.trim(), ...(quote === null ? {} : { quote }), status: 'done' }
      set((s) => ({ quotes: { ...s.quotes, [paperId]: null } }))
      await ask(paperId, [...(get().threads[paperId] ?? []), user], context, ai)
    },
    async retry(paperId, { context, ai }) {
      const thread = get().threads[paperId] ?? []
      const lastUser = thread.map((m) => m.role).lastIndexOf('user')
      if (lastUser === -1 || requestFor(paperId) !== undefined) return
      await ask(paperId, thread.slice(0, lastUser + 1), context, ai)
    },
    stop(paperId) {
      const id = requestFor(paperId)
      if (id !== undefined) void window.abstractApp.aiCancel(id)
    },
    clear(paperId) {
      get().stop(paperId)
      set((s) => ({ threads: { ...s.threads, [paperId]: [] } }))
    },
    setQuote(paperId, quote) {
      set((s) => ({ quotes: { ...s.quotes, [paperId]: quote } }))
    }
  }
})
