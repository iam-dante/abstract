import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { PROVIDERS, type AiKeys, type AiProvider, type ChatRequest, type ChatResult, type ModelsRequest } from '@shared/ai'

/** Turns a key into bytes only this computer can read, and back. Electron's safeStorage in the app. */
export type Cipher = { available: () => boolean; encrypt: (plain: string) => string; decrypt: (stored: string) => string }

/** `origin` binds a key for a user-entered server (Other) to that server, so it can never be sent anywhere else. */
type StoredKey = { value: string; encrypted: boolean; origin?: string }
export type SavedKey = { key: string; origin: string | null }
type KeyFile = { version: 1; keys: Partial<Record<AiProvider, StoredKey>> }

/**
 * API keys live in their own file, outside the library folder, so they are never part of
 * a backup zip or the Google Drive copy. The renderer only ever learns whether a key is set.
 */
export function createKeyStore(file: string, cipher: Cipher) {
  let cache: KeyFile | null = null
  const read = async (): Promise<KeyFile> => {
    if (cache !== null) return cache
    try {
      const parsed = JSON.parse(await readFile(file, 'utf8')) as KeyFile
      cache = { version: 1, keys: parsed.keys ?? {} }
    } catch {
      cache = { version: 1, keys: {} }
    }
    return cache
  }
  const write = async (next: KeyFile): Promise<void> => {
    await mkdir(dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.tmp`
    await writeFile(tmp, JSON.stringify(next), { mode: 0o600 })
    await rename(tmp, file)
    cache = next
  }
  return {
    async status(): Promise<AiKeys> {
      const { keys } = await read()
      const out: AiKeys['keys'] = {}
      for (const [provider, stored] of Object.entries(keys) as Array<[AiProvider, StoredKey]>) {
        const plain = safeDecrypt(cipher, stored)
        out[provider] = { set: plain !== null, hint: plain === null ? '' : plain.slice(-4), origin: stored.origin ?? null }
      }
      return { keys: out, encrypted: cipher.available() }
    },
    async get(provider: AiProvider): Promise<SavedKey | null> {
      const stored = (await read()).keys[provider]
      const key = stored === undefined ? null : safeDecrypt(cipher, stored)
      return key === null ? null : { key, origin: stored?.origin ?? null }
    },
    /** Saves a key. For a provider without a fixed address, `baseUrl` is the one server the key may go to. */
    async set(provider: AiProvider, key: string | null, baseUrl = ''): Promise<void> {
      const current = await read()
      const keys = { ...current.keys }
      const trimmed = key?.trim() ?? ''
      if (trimmed === '') delete keys[provider]
      else {
        const origin = PROVIDERS[provider].baseUrl === null ? keyOrigin(endpointFor(provider, baseUrl)) : undefined
        keys[provider] = { ...(cipher.available() ? { value: cipher.encrypt(trimmed), encrypted: true } : { value: trimmed, encrypted: false }), ...(origin === undefined ? {} : { origin }) }
      }
      await write({ version: 1, keys })
    }
  }
}

function safeDecrypt(cipher: Cipher, stored: StoredKey): string | null {
  if (!stored.encrypted) return stored.value
  try {
    return cipher.decrypt(stored.value)
  } catch {
    return null // Encrypted on another computer or by another user account.
  }
}

export type KeyStore = ReturnType<typeof createKeyStore>

/** Where a request for this provider may go. A saved key is only ever sent to its own provider's address. */
export function endpointFor(provider: AiProvider, baseUrl: string): string {
  const fixed = PROVIDERS[provider].baseUrl
  const url = (fixed ?? baseUrl).trim().replace(/\/+$/, '')
  if (!/^https?:\/\/[^\s/]+/i.test(url)) throw new Error('Enter the server address in Settings → AI assistant, for example http://localhost:11434/v1.')
  return url
}

const LOOPBACK = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i

/** The server a key is bound to. Keys only travel encrypted, except to this computer. */
export function keyOrigin(url: string): string {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:' && !LOOPBACK.test(parsed.hostname)) throw new Error('API keys are only sent over https. Use an https:// address, or a server on this computer.')
  return parsed.origin
}

/** Reads `data:` lines from a server-sent event stream, across chunk boundaries. */
export function createSseParser(onData: (data: string) => void): { push: (chunk: string) => void; end: () => void } {
  let buffer = ''
  const flush = (line: string): void => {
    const trimmed = line.replace(/\r$/, '')
    if (trimmed.startsWith('data:')) onData(trimmed.slice(5).trimStart())
  }
  return {
    push(chunk) {
      buffer += chunk
      let nl = buffer.indexOf('\n')
      while (nl !== -1) {
        flush(buffer.slice(0, nl))
        buffer = buffer.slice(nl + 1)
        nl = buffer.indexOf('\n')
      }
    },
    end() {
      if (buffer !== '') flush(buffer)
      buffer = ''
    }
  }
}

/** The text in one OpenAI-style streaming chunk, or '' when it carries none. */
export function openAiDelta(data: string): string {
  if (data === '[DONE]' || data === '') return ''
  let raw: unknown
  try {
    raw = JSON.parse(data)
  } catch {
    return '' // A keep-alive or a line some servers add. Not worth failing the answer over.
  }
  const parsed = raw as { choices?: Array<{ delta?: { content?: string | null } }>; error?: { message?: string } }
  if (parsed.error?.message !== undefined) throw new Error(parsed.error.message)
  return parsed.choices?.[0]?.delta?.content ?? ''
}

/** Text models only: drops embeddings, speech, image and moderation models from a provider's list. */
export function chatModels(ids: string[]): string[] {
  const skip = /(embed|whisper|tts|dall-e|davinci|babbage|moderation|transcribe|audio|realtime|image|search|similarity|rerank|imagen|veo|aqa)/i
  return [...new Set(ids.map((id) => id.replace(/^models\//, '')).filter((id) => !skip.test(id)))].sort((a, b) => a.localeCompare(b))
}

async function httpError(response: Response, provider: AiProvider): Promise<Error> {
  let detail = ''
  try {
    const body = (await response.json()) as { error?: { message?: string } | string; message?: string }
    detail = typeof body.error === 'string' ? body.error : (body.error?.message ?? body.message ?? '')
  } catch {
    // Not JSON. The status is enough.
  }
  const name = PROVIDERS[provider].label
  if (response.status === 401 || response.status === 403) return new Error(`${name} rejected the API key. Check it in Settings → AI assistant.`)
  if (response.status === 404) return new Error(detail || `${name} does not know this model or address.`)
  if (response.status === 429) return new Error(detail || `${name} is rate limiting requests. Wait a moment and try again.`)
  return new Error(detail || `${name} answered with an error (${response.status}).`)
}

function anthropicError(error: unknown): Error {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return new Error('Anthropic rejected the API key. Check it in Settings → AI assistant.')
  if (error instanceof Anthropic.NotFoundError) return new Error('Anthropic does not know this model. Pick another one in Settings → AI assistant.')
  if (error instanceof Anthropic.RateLimitError) return new Error('Anthropic is rate limiting requests. Wait a moment and try again.')
  if (error instanceof Anthropic.APIConnectionError) return new Error('Could not reach Anthropic. Check your internet connection.')
  if (error instanceof Anthropic.APIError) return new Error(error.message)
  return error instanceof Error ? error : new Error(String(error))
}

/** Models that refuse some requests on safety grounds and can hand them to an older model instead. */
const FALLBACK_MODELS = /^claude-(fable-5|opus-5-5|opus-5$|sonnet-5-5)/

export type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

export function createAiService({ keys, fetch: rawFetch }: { keys: KeyStore; fetch: Fetch }) {
  const running = new Map<string, AbortController>()
  // A redirect could carry the key to another server, so requests never follow one.
  const fetch: Fetch = (input, init) => rawFetch(input, { ...init, redirect: 'error' })

  /** The key for this request, checked against the server it is about to go to. */
  const keyFor = async (provider: AiProvider, url: string | null): Promise<string | null> => {
    const saved = await keys.get(provider)
    if (saved === null) {
      if (PROVIDERS[provider].key === 'required') throw new Error(`Add your ${PROVIDERS[provider].label} API key in Settings → AI assistant.`)
      return null
    }
    if (PROVIDERS[provider].baseUrl === null) {
      const origin = keyOrigin(url ?? '')
      if (saved.origin !== origin) throw new Error(`Your saved key is for ${saved.origin ?? 'another server'}. Paste it again in Settings → AI assistant to use it with ${origin}.`)
    }
    return saved.key
  }
  /** Provider error messages sometimes quote the key back; never show it. */
  const scrub = (error: unknown, key: string | null): unknown =>
    key !== null && key.length >= 8 && error instanceof Error && error.message.includes(key) ? new Error(error.message.split(key).join('••••')) : error

  const anthropic = (apiKey: string): Anthropic =>
    // The address is pinned so an ANTHROPIC_BASE_URL in the environment can never redirect the key.
    new Anthropic({ apiKey, baseURL: PROVIDERS.anthropic.baseUrl, maxRetries: 1, fetch })
  /** Each Claude model's output limit, learned from the Models API. */
  const outputLimits = new Map<string, number>()
  const outputLimit = async (client: Anthropic, model: string): Promise<number> => {
    let limit = outputLimits.get(model)
    if (limit === undefined) {
      limit = await client.models.retrieve(model).then(
        (m) => m.max_tokens ?? 16000,
        () => 16000
      )
      outputLimits.set(model, limit)
    }
    return Math.min(64000, limit)
  }

  return {
    async listModels({ provider, baseUrl }: ModelsRequest): Promise<string[]> {
      if (PROVIDERS[provider].protocol === 'anthropic') {
        const key = await keyFor(provider, null)
        try {
          const ids: string[] = []
          for await (const model of anthropic(key ?? '').models.list()) {
            ids.push(model.id)
            if (model.max_tokens !== null) outputLimits.set(model.id, model.max_tokens)
          }
          return ids
        } catch (error) {
          throw scrub(anthropicError(error), key)
        }
      }
      const url = endpointFor(provider, baseUrl)
      const key = await keyFor(provider, url)
      let response: Response
      try {
        response = await fetch(`${url}/models`, { headers: key === null ? {} : { Authorization: `Bearer ${key}` } })
      } catch {
        throw new Error(`Could not reach ${url}. ${provider === 'ollama' ? 'Is Ollama running?' : 'Check the address and your connection.'}`)
      }
      if (!response.ok) throw scrub(await httpError(response, provider), key)
      const body = (await response.json()) as { data?: Array<{ id: string }>; models?: Array<{ id?: string; name?: string }> }
      return chatModels([...(body.data ?? []).map((m) => m.id), ...(body.models ?? []).map((m) => m.id ?? m.name ?? '')].filter(Boolean))
    },

    /** Streams an answer: `onDelta` gets each piece of text as it arrives. */
    async chat(request: ChatRequest, onDelta: (text: string) => void): Promise<ChatResult> {
      const controller = new AbortController()
      running.set(request.id, controller)
      let text = ''
      const emit = (piece: string): void => {
        if (piece === '') return
        text += piece
        onDelta(piece)
      }
      let key: string | null = null
      try {
        if (PROVIDERS[request.provider].protocol === 'anthropic') {
          key = await keyFor(request.provider, null)
          const fallback = FALLBACK_MODELS.test(request.model)
          const client = anthropic(key ?? '')
          const stream = client.beta.messages.stream(
            {
              model: request.model,
              max_tokens: await outputLimit(client, request.model),
              // The paper is the same for every question, so it is cached after the first one.
              system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
              messages: request.messages,
              ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {})
            },
            { signal: controller.signal }
          )
          for await (const event of stream) {
            if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') emit(event.delta.text)
          }
          const final = await stream.finalMessage()
          if (final.stop_reason === 'refusal') throw new Error('The model declined to answer this question.')
          return { text, stopped: false }
        }

        const url = endpointFor(request.provider, request.baseUrl)
        key = await keyFor(request.provider, url)
        const response = await fetch(`${url}/chat/completions`, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', ...(key === null ? {} : { Authorization: `Bearer ${key}` }), ...(request.provider === 'openrouter' ? { 'X-Title': 'Abstract' } : {}) },
          body: JSON.stringify({ model: request.model, stream: true, messages: [{ role: 'system', content: request.system }, ...request.messages] })
        }).catch((error: unknown) => {
          if (controller.signal.aborted) throw error
          throw new Error(`Could not reach ${url}. ${request.provider === 'ollama' ? 'Is Ollama running?' : 'Check the address and your connection.'}`)
        })
        if (!response.ok || response.body === null) throw await httpError(response, request.provider)
        const parser = createSseParser((data) => emit(openAiDelta(data)))
        const decoder = new TextDecoder()
        const reader = response.body.getReader()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          parser.push(decoder.decode(value, { stream: true }))
        }
        parser.end()
        return { text, stopped: false }
      } catch (error) {
        if (controller.signal.aborted) return { text, stopped: true }
        throw scrub(PROVIDERS[request.provider].protocol === 'anthropic' ? anthropicError(error) : error, key)
      } finally {
        running.delete(request.id)
      }
    },

    cancel(id: string): void {
      running.get(id)?.abort()
    }
  }
}
