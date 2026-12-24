/*
 * Talking to the model's service, straight from the page: the reader's own key goes from this browser to the
 * provider and nowhere else. One client for every service that speaks OpenAI's chat completions (DeepSeek does);
 * what differs between services is in a Preset.
 *
 * No SDK: a tutor's turn is one streamed completion, which is a fetch and a few lines of parsing.
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant"
  content: string
}

/** Tokens a turn used, as the service counted them. `cached` is the part of `input` it had seen before (cheaper). */
export interface Usage {
  input: number
  cached: number
  output: number
}

/** Yuan per million tokens. */
export interface Price {
  input: number
  cached: number
  output: number
}

export interface Preset {
  id: string
  name: string
  /** Without a trailing slash; "/chat/completions" is added. */
  baseUrl: string
  model: string
  /** Where a reader makes a key. */
  keyUrl: string
  keyPlaceholder: string
  /** Does it look like one of this service's keys (a typo, a key of another service pasted by mistake)? */
  keyLooksRight(key: string): boolean
  /** Fields of the request that are this service's own: how to turn thinking on and off. */
  extra(think: boolean): Record<string, unknown>
  /** What a turn costs at the moment it is made. Undefined: unknown, show tokens only. */
  price?(at: Date): Price
  /** The account's balance, as text ("¥12.30"). Resolves null when the service doesn't say. */
  balance?(baseUrl: string, key: string, fetcher: typeof fetch): Promise<string | null>
}

/** Weekdays 9–12 and 14–18 in Beijing cost double (public holidays aren't told apart: an estimate). */
function deepseekPeak(at: Date): boolean {
  const beijing = new Date(at.getTime() + 8 * 3600_000)
  const day = beijing.getUTCDay()
  const hour = beijing.getUTCHours()
  return day >= 1 && day <= 5 && ((hour >= 9 && hour < 12) || (hour >= 14 && hour < 18))
}

/*
 * DeepSeek, as its docs had it on 2026-12-24 (api-docs.deepseek.com → 模型 & 价格): deepseek-flash, thinking on
 * by default, 2 / 0.04 / 8 yuan per million tokens at peak hours and half of that otherwise. Its API answers
 * pages on any origin (CORS), which is what lets a static site call it.
 */
export const DEEPSEEK: Preset = {
  id: "deepseek",
  name: "DeepSeek",
  baseUrl: "https://api.deepseek.com",
  model: "deepseek-flash",
  keyUrl: "https://platform.deepseek.com/api_keys",
  keyPlaceholder: "sk-…",
  keyLooksRight: (key) => /^sk-[A-Za-z0-9_-]{16,}$/.test(key),
  extra: (think) => ({ thinking: { type: think ? "enabled" : "disabled" } }),
  price: (at) => (deepseekPeak(at) ? { input: 2, cached: 0.04, output: 8 } : { input: 1, cached: 0.02, output: 4 }),
  async balance(baseUrl, key, fetcher) {
    const res = await fetcher(`${baseUrl}/user/balance`, { headers: { Authorization: `Bearer ${key}` } })
    if (!res.ok) throw await errorOf(res, key)
    const body = (await res.json()) as { balance_infos?: { currency?: string; total_balance?: string }[] }
    const first = body.balance_infos?.[0]
    if (!first?.total_balance) return null
    return `${first.currency === "USD" ? "$" : "¥"}${first.total_balance}`
  },
}

export const PRESETS: Record<string, Preset> = { [DEEPSEEK.id]: DEEPSEEK }

/** What a turn cost, in yuan. */
export function costOf(usage: Usage, price: Price): number {
  return ((usage.input - usage.cached) * price.input + usage.cached * price.cached + usage.output * price.output) / 1_000_000
}

/** "quota", "trial" and "signin" come from the trial only: today's questions used, the trial's own budget used, the reader's sign-in expired. */
export type ModelErrorKind = "key" | "balance" | "busy" | "network" | "empty" | "quota" | "trial" | "signin" | "other"

/** Why the service didn't answer. `detail` is the service's own words, with the key taken out. */
export class ModelError extends Error {
  readonly kind: ModelErrorKind
  readonly status: number
  readonly detail: string
  constructor(kind: ModelErrorKind, status: number, detail: string) {
    super(detail || kind)
    this.name = "ModelError"
    this.kind = kind
    this.status = status
    this.detail = detail
  }
}

/** A service can echo the rejected key in its error: take it out before anything is kept or shown. */
export function withoutKey(text: string, key: string | null | undefined): string {
  return (key ? text.replaceAll(key, "••••") : text).slice(0, 240)
}

function kindOf(status: number, message: string, code = ""): ModelErrorKind {
  if (code === "tutor_quota") return "quota"
  if (code === "tutor_budget" || code === "tutor_off") return "trial"
  if (status === 402 || /insufficient.{0,20}(credit|balance|quota)|余额不足/i.test(message)) return "balance"
  if (status === 401 || status === 403) return "key"
  if (status === 429 || status === 503) return "busy"
  return "other"
}

async function errorOf(res: Response, key: string): Promise<ModelError> {
  let message = ""
  let code = ""
  try {
    const text = await res.text()
    try {
      const body = JSON.parse(text) as { error?: { message?: string; code?: unknown } | string; message?: string }
      message = (typeof body.error === "string" ? body.error : body.error?.message) ?? body.message ?? text
      if (typeof body.error === "object" && typeof body.error?.code === "string") code = body.error.code
    } catch {
      message = text
    }
  } catch {
    /* no body */
  }
  return new ModelError(kindOf(res.status, message, code), res.status, withoutKey(message, key))
}

/** A request that never got an answer: Chrome, Safari and Firefox each word it their own way, all as a TypeError. */
function networkError(error: unknown, key: string): ModelError {
  return new ModelError("network", 0, withoutKey(error instanceof Error ? error.message : String(error), key))
}

export interface ChatRequest {
  baseUrl: string
  apiKey: string
  model: string
  messages: ChatMessage[]
  /** Let the model think before it answers: slower, better on a hard question. */
  think: boolean
  maxTokens?: number
  signal?: AbortSignal
  extra?: Record<string, unknown>
  fetch?: typeof fetch
}

export interface Delta {
  text?: string
  /** The model thinking aloud (not part of the answer). */
  thinking?: string
  usage?: Usage
  /** "stop" when it finished by itself, "length" when it ran out of room. */
  finish?: string
}

interface Chunk {
  // thinking is `reasoning_content` at DeepSeek, `reasoning` at OpenRouter
  choices?: { delta?: { content?: string | null; reasoning_content?: string | null; reasoning?: string | null }; finish_reason?: string | null }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } | null
  error?: { message?: string }
}

/**
 * One streamed turn. Yields the answer as it comes; throws ModelError when the service refuses or can't be
 * reached, and the fetch's own AbortError when `signal` stops it.
 */
export async function* streamChat(req: ChatRequest): AsyncGenerator<Delta> {
  const fetcher = req.fetch ?? fetch
  let res: Response
  try {
    res = await fetcher(`${req.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${req.apiKey}` },
      body: JSON.stringify({
        model: req.model,
        messages: req.messages,
        stream: true,
        stream_options: { include_usage: true },
        ...(req.maxTokens ? { max_tokens: req.maxTokens } : {}),
        ...req.extra,
      }),
      signal: req.signal,
    })
  } catch (error) {
    if (req.signal?.aborted) throw error
    throw networkError(error, req.apiKey)
  }
  if (!res.ok) throw await errorOf(res, req.apiKey)
  if (!res.body) throw new ModelError("other", res.status, "")

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    for (;;) {
      let step: ReadableStreamReadResult<Uint8Array>
      try {
        step = await reader.read()
      } catch (error) {
        if (req.signal?.aborted) throw error
        throw networkError(error, req.apiKey)
      }
      if (step.done) break
      buffer += decoder.decode(step.value, { stream: true })
      let at: number
      while ((at = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, at).trim()
        buffer = buffer.slice(at + 1)
        // comments (": keep-alive") and other fields of the event stream carry nothing
        if (!line.startsWith("data:")) continue
        const data = line.slice(5).trim()
        if (data === "[DONE]") return
        let chunk: Chunk
        try {
          chunk = JSON.parse(data) as Chunk
        } catch {
          continue
        }
        if (chunk.error) throw new ModelError("other", res.status, withoutKey(chunk.error.message ?? "", req.apiKey))
        const choice = chunk.choices?.[0]
        const delta: Delta = {}
        if (choice?.delta?.content) delta.text = choice.delta.content
        const thinking = choice?.delta?.reasoning_content ?? choice?.delta?.reasoning
        if (thinking) delta.thinking = thinking
        if (choice?.finish_reason) delta.finish = choice.finish_reason
        if (chunk.usage) {
          const input = chunk.usage.prompt_tokens ?? 0
          delta.usage = { input, cached: Math.min(input, chunk.usage.prompt_cache_hit_tokens ?? chunk.usage.prompt_tokens_details?.cached_tokens ?? 0), output: chunk.usage.completion_tokens ?? 0 }
        }
        if (delta.text || delta.thinking || delta.finish || delta.usage) yield delta
      }
    }
  } finally {
    reader.releaseLock()
  }
}

/** Is the key good? Asks for the balance where the service has one, else for the shortest answer there is. */
export async function checkKey(preset: Preset, config: { baseUrl: string; model: string }, key: string, fetcher: typeof fetch = fetch): Promise<{ balance: string | null }> {
  try {
    if (preset.balance && config.baseUrl === preset.baseUrl) return { balance: await preset.balance(config.baseUrl, key, fetcher) }
    for await (const _ of streamChat({ ...config, apiKey: key, messages: [{ role: "user", content: "1" }], think: false, maxTokens: 1, extra: preset.extra(false), fetch: fetcher })) break
    return { balance: null }
  } catch (error) {
    if (error instanceof ModelError) throw error
    throw networkError(error, key)
  }
}
