import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { chatModels, createAiService, createKeyStore, createSseParser, endpointFor, openAiDelta, type Cipher, type Fetch } from './ai'

const cipher: Cipher = { available: () => true, encrypt: (s) => `enc:${Buffer.from(s).toString('base64')}`, decrypt: (s) => Buffer.from(s.slice(4), 'base64').toString() }
const dirs: string[] = []
const tempFile = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), 'abstract-ai-'))
  dirs.push(dir)
  return join(dir, 'keys.json')
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })))
})

describe('key store', () => {
  it('keeps keys encrypted on disk and reports only the last four characters', async () => {
    const file = await tempFile()
    const keys = createKeyStore(file, cipher)
    await keys.set('openai', '  sk-test-1234  ')
    expect(await readFile(file, 'utf8')).not.toContain('sk-test-1234')
    expect(await keys.get('openai')).toEqual({ key: 'sk-test-1234', origin: null })
    expect((await keys.status()).keys.openai).toEqual({ set: true, hint: '1234', origin: null })
    await keys.set('openai', null)
    expect(await keys.get('openai')).toBeNull()
    expect((await createKeyStore(file, cipher).status()).keys.openai).toBeUndefined()
  })

  it('treats a key it cannot decrypt as missing', async () => {
    const file = await tempFile()
    await createKeyStore(file, cipher).set('anthropic', 'sk-ant-abcd')
    const other = createKeyStore(file, { ...cipher, decrypt: () => { throw new Error('wrong keychain') } })
    expect(await other.get('anthropic')).toBeNull()
    expect((await other.status()).keys.anthropic?.set).toBe(false)
  })
})

describe('endpoints', () => {
  it('sends a provider key only to that provider', () => {
    expect(endpointFor('openai', 'https://evil.example/v1')).toBe('https://api.openai.com/v1')
    expect(endpointFor('custom', 'http://localhost:1234/v1/')).toBe('http://localhost:1234/v1')
    expect(() => endpointFor('custom', 'localhost:1234')).toThrow(/server address/)
  })
})

describe('streaming', () => {
  it('reads data lines split across chunks', () => {
    const seen: string[] = []
    const parser = createSseParser((d) => seen.push(d))
    parser.push('data: {"a":1}\r\n\nda')
    parser.push('ta: [DONE]')
    parser.end()
    expect(seen).toEqual(['{"a":1}', '[DONE]'])
  })

  it('pulls the text out of OpenAI-style chunks', () => {
    expect(openAiDelta('{"choices":[{"delta":{"content":"Hi"}}]}')).toBe('Hi')
    expect(openAiDelta('{"choices":[{"delta":{}}]}')).toBe('')
    expect(openAiDelta('[DONE]')).toBe('')
    expect(() => openAiDelta('{"error":{"message":"quota"}}')).toThrow('quota')
    expect(openAiDelta(': keep-alive')).toBe('')
  })

  it('streams an answer from an OpenAI-compatible server', async () => {
    const body = ['data: {"choices":[{"delta":{"content":"The paper "}}]}\n\n', 'data: {"choices":[{"delta":{"content":"says [p. 2]."}}]}\n\ndata: [DONE]\n\n']
    let sent: { url: string; body: unknown; auth: string | null } | null = null
    const fetch: Fetch = async (input, init) => {
      const url = String(input)
      sent = { url, body: JSON.parse(String(init?.body)), auth: new Headers(init?.headers).get('Authorization') }
      return new Response(new ReadableStream({ start: (c) => { body.forEach((b) => c.enqueue(new TextEncoder().encode(b))); c.close() } }), { status: 200 })
    }
    const keys = createKeyStore(await tempFile(), cipher)
    const ai = createAiService({ keys, fetch })
    const pieces: string[] = []
    const result = await ai.chat({ id: 'r1', provider: 'custom', model: 'local', baseUrl: 'http://localhost:9/v1', system: 'PAPER', messages: [{ role: 'user', content: 'What?' }] }, (t) => pieces.push(t))
    expect(result).toEqual({ text: 'The paper says [p. 2].', stopped: false })
    expect(pieces).toEqual(['The paper ', 'says [p. 2].'])
    expect(sent).toMatchObject({ url: 'http://localhost:9/v1/chat/completions', auth: null, body: { model: 'local', stream: true, messages: [{ role: 'system', content: 'PAPER' }, { role: 'user', content: 'What?' }] } })
  })

  it('asks for a key before calling a provider that needs one', async () => {
    const ai = createAiService({ keys: createKeyStore(await tempFile(), cipher), fetch: () => Promise.reject(new Error('should not fetch')) })
    await expect(ai.chat({ id: 'r', provider: 'openai', model: 'm', baseUrl: '', system: '', messages: [{ role: 'user', content: 'q' }] }, () => undefined)).rejects.toThrow(/Add your OpenAI API key/)
  })
})

describe('key safety', () => {
  const ask = { id: 'k', provider: 'custom' as const, model: 'm', system: 'P', messages: [{ role: 'user' as const, content: 'q' }] }
  const okStream = (): Response => new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n', { status: 200 })

  it('ties a key for Other to its server and never sends it anywhere else', async () => {
    const keys = createKeyStore(await tempFile(), cipher)
    await keys.set('custom', 'gsk-secret-abcd', 'https://api.groq.com/openai/v1')
    expect((await keys.status()).keys.custom).toEqual({ set: true, hint: 'abcd', origin: 'https://api.groq.com' })
    const urls: string[] = []
    const ai = createAiService({ keys, fetch: async (input) => (urls.push(String(input)), okStream()) })
    await expect(ai.chat({ ...ask, baseUrl: 'https://evil.example/v1' }, () => undefined)).rejects.toThrow(/key is for https:\/\/api.groq.com/)
    await expect(ai.listModels({ provider: 'custom', baseUrl: 'https://evil.example/v1' })).rejects.toThrow(/key is for/)
    expect(urls).toEqual([])
    expect((await ai.chat({ ...ask, baseUrl: 'https://api.groq.com/openai/v1' }, () => undefined)).text).toBe('ok')
  })

  it('sends keys only over https, except to this computer', async () => {
    const keys = createKeyStore(await tempFile(), cipher)
    await expect(keys.set('custom', 'secret-key-1', 'http://192.168.1.5:1234/v1')).rejects.toThrow(/only sent over https/)
    await keys.set('custom', 'secret-key-1', 'http://localhost:1234/v1')
    expect((await keys.status()).keys.custom?.origin).toBe('http://localhost:1234')
  })

  it('refuses to follow redirects and hides the key in error messages', async () => {
    const keys = createKeyStore(await tempFile(), cipher)
    await keys.set('openai', 'sk-live-secret-5678')
    let redirect: RequestInit['redirect']
    const ai = createAiService({
      keys,
      fetch: async (_input, init) => {
        redirect = init?.redirect
        return new Response(JSON.stringify({ error: { message: 'Bad key sk-live-secret-5678' } }), { status: 400 })
      }
    })
    const error = await ai.chat({ ...ask, provider: 'openai', baseUrl: '' }, () => undefined).catch((e: Error) => e)
    expect(redirect).toBe('error')
    expect(String(error)).not.toContain('sk-live-secret-5678')
  })
})

it('keeps only text models from a provider list', () => {
  expect(chatModels(['text-embedding-3-small', 'models/gemini-pro', 'whisper-1', 'gpt-x', 'gpt-x'])).toEqual(['gemini-pro', 'gpt-x'])
})

describe('Anthropic', () => {
  const sse = (events: object[]): Response =>
    new Response(events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  const message = (stop: string, text: string[]): Response =>
    sse([
      { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      ...text.map((t) => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } })),
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } },
      { type: 'message_stop' }
    ])
  const setup = async (reply: () => Response) => {
    const calls: Array<{ url: string; headers: Headers; body: Record<string, unknown> | null }> = []
    const fetch: Fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input)
      calls.push({ url, headers: new Headers(init?.headers), body: init?.body === undefined ? null : (JSON.parse(String(init.body)) as Record<string, unknown>) })
      if (url.includes('/v1/models/')) return Response.json({ id: 'claude-opus-5-5', type: 'model', display_name: 'Claude Opus 5.5', created_at: '2026-01-01T00:00:00Z', max_tokens: 32000 })
      return reply()
    }
    const keys = createKeyStore(await tempFile(), cipher)
    await keys.set('anthropic', 'sk-ant-test-9999')
    return { ai: createAiService({ keys, fetch }), calls }
  }
  const request = { id: 'a1', provider: 'anthropic' as const, model: 'claude-opus-5-5', baseUrl: '', system: 'PAPER TEXT', messages: [{ role: 'user' as const, content: 'Main idea?' }] }

  it('streams text, caches the paper and asks for refusal fallbacks', async () => {
    const { ai, calls } = await setup(() => message('end_turn', ['Self-', 'attention [p. 1].']))
    const pieces: string[] = []
    expect(await ai.chat(request, (t) => pieces.push(t))).toEqual({ text: 'Self-attention [p. 1].', stopped: false })
    expect(pieces).toEqual(['Self-', 'attention [p. 1].'])
    const post = calls.find((c) => c.url.includes('/v1/messages'))
    expect(post?.url.startsWith('https://api.anthropic.com/v1/messages')).toBe(true)
    expect(post?.headers.get('authorization')).toBe('Bearer sk-ant-test-9999')
    expect(post?.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01')
    expect(post?.body).toMatchObject({ model: 'claude-opus-5-5', max_tokens: 32000, stream: true, fallbacks: 'default', system: [{ type: 'text', text: 'PAPER TEXT', cache_control: { type: 'ephemeral' } }], messages: request.messages })
  })

  it('reports a refusal instead of a blank answer', async () => {
    const { ai } = await setup(() => message('refusal', []))
    await expect(ai.chat(request, () => undefined)).rejects.toThrow(/declined/)
  })

  it('explains a rejected key', async () => {
    const { ai } = await setup(() => Response.json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, { status: 401 }))
    await expect(ai.chat(request, () => undefined)).rejects.toThrow(/rejected the API key/)
  })

  it('stops when cancelled and keeps what arrived', async () => {
    let release: () => void = () => undefined
    const { ai } = await setup(() => {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new TextEncoder().encode(`event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })}\n\nevent: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\nevent: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Partial"}}\n\n`))
          release = () => c.error(new DOMException('aborted', 'AbortError'))
        }
      })
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    })
    const pending = ai.chat(request, () => {
      ai.cancel('a1')
      release()
    })
    expect(await pending).toEqual({ text: 'Partial', stopped: true })
  })
})
