import { z } from 'zod'

/** Who answers questions about a paper. Everything but Anthropic speaks the OpenAI chat format. */
export const AI_PROVIDERS = ['anthropic', 'openai', 'gemini', 'openrouter', 'ollama', 'custom'] as const
export const AiProvider = z.enum(AI_PROVIDERS)
export type AiProvider = z.infer<typeof AiProvider>

export type ProviderInfo = {
  label: string
  /** One line for the provider card. */
  blurb: string
  protocol: 'anthropic' | 'openai'
  /** The fixed endpoint. Null when the user types it (Ollama has a default they can change). */
  baseUrl: string | null
  defaultBaseUrl?: string
  key: 'required' | 'optional' | 'none'
  keyPlaceholder: string
  keyUrl: string | null
  /** Picked when the user has not chosen a model yet. Empty means "load the list first". */
  defaultModel: string
}

export const PROVIDERS: Record<AiProvider, ProviderInfo> = {
  anthropic: {
    label: 'Anthropic',
    blurb: 'Claude',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    key: 'required',
    keyPlaceholder: 'sk-ant-…',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    defaultModel: 'claude-opus-5-5'
  },
  openai: {
    label: 'OpenAI',
    blurb: 'GPT',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    key: 'required',
    keyPlaceholder: 'sk-…',
    keyUrl: 'https://platform.openai.com/api-keys',
    defaultModel: ''
  },
  gemini: {
    label: 'Google Gemini',
    blurb: 'Gemini',
    protocol: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    key: 'required',
    keyPlaceholder: 'AIza…',
    keyUrl: 'https://aistudio.google.com/apikey',
    defaultModel: ''
  },
  openrouter: {
    label: 'OpenRouter',
    blurb: 'Many models',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    key: 'required',
    keyPlaceholder: 'sk-or-…',
    keyUrl: 'https://openrouter.ai/keys',
    defaultModel: ''
  },
  ollama: {
    label: 'Ollama',
    blurb: 'On this computer',
    protocol: 'openai',
    baseUrl: null,
    defaultBaseUrl: 'http://localhost:11434/v1',
    key: 'none',
    keyPlaceholder: '',
    keyUrl: null,
    defaultModel: ''
  },
  custom: {
    label: 'Other',
    blurb: 'Groq, LM Studio…',
    protocol: 'openai',
    baseUrl: null,
    defaultBaseUrl: '',
    key: 'optional',
    keyPlaceholder: 'Optional',
    keyUrl: null,
    defaultModel: ''
  }
}

/** How much of the paper goes with each question, in characters (about 4 per token). */
export const CONTEXT_SIZES = { short: 32_000, standard: 200_000, full: 1_200_000 } as const
export const ContextSize = z.enum(['short', 'standard', 'full'])
export type ContextSize = z.infer<typeof ContextSize>

export const AiSettings = z.object({
  provider: AiProvider.default('anthropic'),
  models: z.partialRecord(AiProvider, z.string()).default({}),
  baseUrls: z.partialRecord(AiProvider, z.string()).default({}),
  context: ContextSize.default('standard')
})
export type AiSettings = z.infer<typeof AiSettings>
export const DEFAULT_AI_SETTINGS: AiSettings = { provider: 'anthropic', models: {}, baseUrls: {}, context: 'standard' }

export const modelFor = (ai: AiSettings, provider: AiProvider = ai.provider): string => ai.models[provider] ?? PROVIDERS[provider].defaultModel
export const baseUrlFor = (ai: AiSettings, provider: AiProvider = ai.provider): string => PROVIDERS[provider].baseUrl ?? ai.baseUrls[provider] ?? PROVIDERS[provider].defaultBaseUrl ?? ''

export const ChatTurn = z.object({ role: z.enum(['user', 'assistant']), content: z.string() })
export type ChatTurn = z.infer<typeof ChatTurn>

export const ChatRequest = z.object({
  id: z.string().min(1).max(64),
  provider: AiProvider,
  model: z.string().min(1).max(200),
  baseUrl: z.string().max(500),
  system: z.string().max(2_000_000),
  messages: z.array(ChatTurn).min(1).max(200)
})
export type ChatRequest = z.infer<typeof ChatRequest>

export const ModelsRequest = z.object({ provider: AiProvider, baseUrl: z.string().max(500) })
export type ModelsRequest = z.infer<typeof ModelsRequest>

/** What the renderer may know about a saved key: never the key itself. `origin` is the server an Other key is bound to. */
export type KeyStatus = { set: boolean; hint: string; origin: string | null }
export type AiKeys = { keys: Partial<Record<AiProvider, KeyStatus>>; encrypted: boolean }
export type ChatResult = { text: string; stopped: boolean }
export type ChatDelta = { id: string; text: string }
