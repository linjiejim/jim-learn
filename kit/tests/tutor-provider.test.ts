/**
 * The model client: a streamed answer read from an event stream however the network cuts it up, the service's
 * refusals told apart, and the reader's key never left in what is shown.
 */
import { describe, expect, it } from "vitest"
import { checkKey, costOf, DEEPSEEK, ModelError, streamChat, withoutKey, type Delta } from "../src/tutor/provider.ts"

const KEY = "sk-test-0123456789abcdef"

/** A fetch that answers with an event stream, cut into the given pieces. */
function streaming(pieces: string[], seen: { url?: string; init?: RequestInit } = {}): typeof fetch {
  return (async (url: RequestInfo | URL, init?: RequestInit) => {
    seen.url = String(url)
    seen.init = init
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const piece of pieces) controller.enqueue(new TextEncoder().encode(piece))
        controller.close()
      },
    })
    return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } })
  }) as typeof fetch
}

const refusing = (status: number, body: unknown): typeof fetch => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch

const event = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`

async function collect(stream: AsyncGenerator<Delta>) {
  const out: Delta[] = []
  for await (const d of stream) out.push(d)
  return out
}

const request = (fetcher: typeof fetch, think = false) => streamChat({ baseUrl: "https://api.example.com/", apiKey: KEY, model: "m", messages: [{ role: "user", content: "hi" }], think, extra: DEEPSEEK.extra(think), fetch: fetcher })

describe("streamChat", () => {
  it("posts an OpenAI-style streamed request with the key as a bearer token", async () => {
    const seen: { url?: string; init?: RequestInit } = {}
    await collect(request(streaming(["data: [DONE]\n\n"], seen)))
    expect(seen.url).toBe("https://api.example.com/chat/completions")
    expect(new Headers(seen.init?.headers).get("Authorization")).toBe(`Bearer ${KEY}`)
    const body = JSON.parse(String(seen.init?.body))
    expect(body).toMatchObject({ model: "m", stream: true, stream_options: { include_usage: true }, thinking: { type: "disabled" } })
  })

  it("reads text, thinking, the finish and the usage, however the stream is cut", async () => {
    const whole =
      ": keep-alive\n\n" +
      event({ choices: [{ delta: { reasoning_content: "想" } }] }) +
      event({ choices: [{ delta: { content: "电流" } }] }) +
      event({ choices: [{ delta: { content: "减半" } }] }) +
      event({ choices: [{ delta: {}, finish_reason: "stop" }] }) +
      event({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 20, prompt_cache_hit_tokens: 80 } }) +
      "data: [DONE]\n\n"
    // cut in the middle of a line, in the middle of a multi-byte character
    const bytes = new TextEncoder().encode(whole)
    const pieces = [bytes.slice(0, 37), bytes.slice(37, 95), bytes.slice(95)]
    const fetcher = (async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            for (const p of pieces) c.enqueue(p)
            c.close()
          },
        }),
      )) as typeof fetch
    const deltas = await collect(request(fetcher, true))
    expect(deltas.map((d) => d.thinking).filter(Boolean)).toEqual(["想"])
    expect(deltas.map((d) => d.text).filter(Boolean).join("")).toBe("电流减半")
    expect(deltas.find((d) => d.finish)?.finish).toBe("stop")
    expect(deltas.find((d) => d.usage)?.usage).toEqual({ input: 100, cached: 80, output: 20 })
  })

  it("tells a bad key, an empty balance and a busy service apart", async () => {
    const kind = async (status: number, message: string) => {
      try {
        await collect(request(refusing(status, { error: { message } })))
      } catch (e) {
        return (e as ModelError).kind
      }
    }
    expect(await kind(401, "Authentication Fails")).toBe("key")
    expect(await kind(402, "Insufficient Balance")).toBe("balance")
    expect(await kind(429, "Rate limit")).toBe("busy")
    expect(await kind(500, "boom")).toBe("other")
  })

  it("takes the key out of an error that echoes it", async () => {
    const error = await collect(request(refusing(401, { error: { message: `Your api key: ${KEY} is invalid` } }))).catch((e: ModelError) => e)
    expect(error).toBeInstanceOf(ModelError)
    expect((error as ModelError).detail).toBe("Your api key: •••• is invalid")
    expect(withoutKey(`x ${KEY} y ${KEY}`, KEY)).toBe("x •••• y ••••")
  })

  it("reports a request that never got an answer as a network failure, and a stop as the abort it is", async () => {
    const down = (async () => {
      throw new TypeError("Failed to fetch")
    }) as typeof fetch
    await expect(collect(request(down))).rejects.toMatchObject({ kind: "network" })
    const stop = new AbortController()
    stop.abort()
    const aborted = (async () => {
      throw new DOMException("aborted", "AbortError")
    }) as typeof fetch
    await expect(collect(streamChat({ baseUrl: "https://x", apiKey: KEY, model: "m", messages: [], think: false, signal: stop.signal, fetch: aborted }))).rejects.toMatchObject({ name: "AbortError" })
  })
})

describe("DeepSeek", () => {
  it("knows what a key looks like and how to switch thinking", () => {
    // (a made-up key that doesn't have a real one's exact shape: a scanner for leaked keys would take that for one)
    expect(DEEPSEEK.keyLooksRight(KEY)).toBe(true)
    expect(DEEPSEEK.keyLooksRight("sk-short")).toBe(false)
    expect(DEEPSEEK.keyLooksRight("0123456789abcdef")).toBe(false)
    expect(DEEPSEEK.extra(true)).toEqual({ thinking: { type: "enabled" } })
  })

  it("charges double on weekday working hours in Beijing", () => {
    const peak = DEEPSEEK.price!(new Date("2026-12-24T02:30:00Z")) // Thursday 10:30 in Beijing
    const night = DEEPSEEK.price!(new Date("2026-12-24T15:00:00Z")) // Thursday 23:00
    const weekend = DEEPSEEK.price!(new Date("2026-12-26T02:30:00Z")) // Saturday 10:30
    expect(peak).toEqual({ input: 2, cached: 0.04, output: 8 })
    expect(night).toEqual({ input: 1, cached: 0.02, output: 4 })
    expect(weekend).toEqual(night)
    expect(costOf({ input: 5000, cached: 4000, output: 500 }, peak)).toBeCloseTo((1000 * 2 + 4000 * 0.04 + 500 * 8) / 1e6, 10)
  })

  it("checks a key by asking for the balance", async () => {
    const seen: string[] = []
    const fetcher = (async (url: RequestInfo | URL) => {
      seen.push(String(url))
      return new Response(JSON.stringify({ is_available: true, balance_infos: [{ currency: "CNY", total_balance: "12.30" }] }))
    }) as typeof fetch
    expect(await checkKey(DEEPSEEK, { baseUrl: DEEPSEEK.baseUrl, model: DEEPSEEK.model }, KEY, fetcher)).toEqual({ balance: "¥12.30" })
    expect(seen).toEqual(["https://api.deepseek.com/user/balance"])
    await expect(checkKey(DEEPSEEK, { baseUrl: DEEPSEEK.baseUrl, model: DEEPSEEK.model }, KEY, refusing(401, { error: { message: "no" } }))).rejects.toMatchObject({ kind: "key" })
  })

  it("checks a key at another address with the shortest question there is", async () => {
    const seen: { url?: string; init?: RequestInit } = {}
    expect(await checkKey(DEEPSEEK, { baseUrl: "http://127.0.0.1:8799", model: "m" }, KEY, streaming(["data: [DONE]\n\n"], seen))).toEqual({ balance: null })
    expect(seen.url).toBe("http://127.0.0.1:8799/chat/completions")
    expect(JSON.parse(String(seen.init?.body)).max_tokens).toBe(1)
  })
})
