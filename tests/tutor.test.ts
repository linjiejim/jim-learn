/**
 * The tutor's trial on the account service (account/src/tutor.ts) against real SQLite: only for a signed-in
 * reader, a fixed number of questions a day, the model and the answer's length decided here, the count given
 * back when the model didn't answer, and the provider's own spending limit passed on as "used up".
 */
import { describe, expect, it } from "vitest"
import { createSqliteD1 } from "../account/dev/sqlite-d1.ts"
import { handleRequest } from "../account/src/app.ts"
import { randomHex, sha256Hex } from "../account/src/crypto.ts"
import { MAX_ANSWER_TOKENS, MAX_CHARS, tutorDay } from "../account/src/tutor.ts"
import type { Env } from "../account/src/types.ts"

const ACCOUNT = "https://account.jimlin.me"
const OHM = "https://ohmwork.linjiejim.com"
const HOUR = 60 * 60 * 1000

type Upstream = { url: string; auth: string | null; body: Record<string, unknown> }

async function harness(env: Partial<Env> = { TUTOR_KEY: "or-key-with-a-limit" }) {
  // 2026-12-24 10:00 in Beijing
  let now = Date.UTC(2026, 11, 24, 2, 0, 0)
  const { db } = createSqliteD1(":memory:")
  const full: Env = { DB: db, APPS: { ohmwork: { name: "Ohmwork", origins: [OHM] } }, ...env }
  const asked: Upstream[] = []
  let answer: (call: Upstream) => Response = () => new Response('data: {"choices":[{"delta":{"content":"好"}}]}\n\ndata: [DONE]\n\n', { headers: { "Content-Type": "text/event-stream" } })
  const upstream = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(url), auth: new Headers(init?.headers).get("Authorization"), body: JSON.parse(String(init?.body)) as Record<string, unknown> }
    asked.push(call)
    return answer(call)
  }) as typeof fetch

  const signIn = async (name: string) => {
    const id = crypto.randomUUID()
    const token = randomHex(32)
    await db.prepare("INSERT INTO users (id, username, username_lower, password_hash, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)").bind(id, name, name, now, now).run()
    await db.prepare("INSERT INTO sessions (token_hash, user_id, app, created_at, expires_at) VALUES (?, ?, 'ohmwork', ?, ?)").bind(await sha256Hex(token), id, now, now + 30 * 24 * HOUR).run()
    return token
  }
  const call = (path: string, init: { token?: string; json?: unknown; method?: string } = {}) =>
    handleRequest(
      new Request(`${ACCOUNT}${path}`, {
        method: init.method ?? (init.json === undefined ? "GET" : "POST"),
        headers: { Origin: OHM, ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.json === undefined ? {} : { "Content-Type": "application/json" }) },
        body: init.json === undefined ? undefined : JSON.stringify(init.json),
      }),
      full,
      { now: () => now, fetch: upstream },
    )
  const ask = (token: string, body: unknown = { messages: [{ role: "system", content: "你是助教" }, { role: "user", content: "为什么？" }] }) => call("/v1/tutor/chat/completions", { token, json: body })
  return {
    asked,
    signIn,
    call,
    ask,
    advance: (ms: number) => void (now += ms),
    answerWith: (fn: (call: Upstream) => Response) => void (answer = fn),
  }
}

describe("the trial", () => {
  it("is for signed-in readers only", async () => {
    const h = await harness()
    expect((await h.call("/v1/tutor")).status).toBe(401)
    expect((await h.call("/v1/tutor/chat/completions", { json: { messages: [{ role: "user", content: "hi" }] } })).status).toBe(401)
    expect(h.asked).toEqual([])
  })

  it("says how many questions are left today", async () => {
    const h = await harness()
    const token = await h.signIn("ada")
    const quota = await (await h.call("/v1/tutor", { token })).json()
    expect(quota).toEqual({ available: true, limit: 10, used: 0, remaining: 10, resetAt: Date.UTC(2026, 11, 24, 16, 0, 0) })
  })

  it("is off without a key: it says so and passes nothing on", async () => {
    const h = await harness({})
    const token = await h.signIn("ada")
    expect(await (await h.call("/v1/tutor", { token })).json()).toMatchObject({ available: false, remaining: 0 })
    const res = await h.ask(token)
    expect(res.status).toBe(503)
    expect((await res.json()).error.code).toBe("tutor_off")
    expect(h.asked).toEqual([])
  })

  it("passes the conversation to the model with its own key, model and limits, and streams the answer back", async () => {
    const h = await harness({ TUTOR_KEY: "or-key-with-a-limit", TUTOR_MODEL: "deepseek/some-model" })
    const token = await h.signIn("ada")
    const res = await h.ask(token, { model: "gpt-expensive", max_tokens: 100000, messages: [{ role: "user", content: "为什么？" }], thinking: { type: "disabled" } })
    expect(res.status).toBe(200)
    expect(res.headers.get("Content-Type")).toContain("text/event-stream")
    expect(res.headers.get("X-Tutor-Remaining")).toBe("9")
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(OHM)
    expect(await res.text()).toContain('"content":"好"')
    expect(h.asked).toHaveLength(1)
    expect(h.asked[0].url).toBe("https://openrouter.ai/api/v1/chat/completions")
    expect(h.asked[0].auth).toBe("Bearer or-key-with-a-limit")
    // what the page asked for beyond the conversation is not the page's to decide
    expect(h.asked[0].body).toMatchObject({ model: "deepseek/some-model", stream: true, max_tokens: MAX_ANSWER_TOKENS, reasoning: { enabled: false } })
    expect(h.asked[0].body.messages).toEqual([{ role: "user", content: "为什么？" }])
    // the reader's own session token never leaves for the provider
    expect(JSON.stringify(h.asked[0])).not.toContain(token)
  })

  it("gives each account its questions for the day, and new ones the next day in Beijing", async () => {
    const h = await harness({ TUTOR_KEY: "k", TUTOR_DAILY: "3" })
    const ada = await h.signIn("ada")
    const bob = await h.signIn("bob")
    for (let i = 0; i < 3; i++) {
      expect((await h.ask(ada)).status).toBe(200)
      h.advance(20_000)
    }
    const over = await h.ask(ada)
    expect(over.status).toBe(429)
    expect((await over.json()).error.code).toBe("tutor_quota")
    expect(h.asked).toHaveLength(3)
    expect(await (await h.call("/v1/tutor", { token: ada })).json()).toMatchObject({ limit: 3, used: 3, remaining: 0 })
    // another account is untouched
    expect((await h.ask(bob)).status).toBe(200)
    // 14 hours later it is past midnight in Beijing
    h.advance(14 * HOUR)
    expect(await (await h.call("/v1/tutor", { token: ada })).json()).toMatchObject({ used: 0, remaining: 3 })
    expect((await h.ask(ada)).status).toBe(200)
  })

  it("can't be raced past the limit", async () => {
    const h = await harness({ TUTOR_KEY: "k", TUTOR_DAILY: "2" })
    const token = await h.signIn("ada")
    const all = await Promise.all([h.ask(token), h.ask(token), h.ask(token), h.ask(token)])
    expect(all.filter((r) => r.status === 200)).toHaveLength(2)
    expect(h.asked).toHaveLength(2)
  })

  it("slows a burst from one account before it eats the day", async () => {
    const h = await harness({ TUTOR_KEY: "k", TUTOR_DAILY: "100" })
    const token = await h.signIn("ada")
    const statuses: number[] = []
    for (let i = 0; i < 8; i++) statuses.push((await h.ask(token)).status)
    expect(statuses.filter((s) => s === 200)).toHaveLength(6)
    expect(statuses.slice(6)).toEqual([429, 429])
    expect(await (await h.call("/v1/tutor", { token })).json()).toMatchObject({ used: 6 })
  })

  it("gives the question back when the model didn't answer", async () => {
    const h = await harness()
    const token = await h.signIn("ada")
    h.answerWith(() => new Response("upstream is down", { status: 500 }))
    const failed = await h.ask(token)
    expect(failed.status).toBe(502)
    expect((await failed.json()).error.code).toBe("tutor_failed")
    h.answerWith(() => {
      throw new TypeError("fetch failed")
    })
    expect((await (await h.ask(token)).json()).error.code).toBe("tutor_unreachable")
    expect(await (await h.call("/v1/tutor", { token })).json()).toMatchObject({ used: 0, remaining: 10 })
  })

  it("tells readers the trial is used up when the key's spending limit is reached, without charging them", async () => {
    const h = await harness()
    const token = await h.signIn("ada")
    h.answerWith(() => new Response(JSON.stringify({ error: { message: "Key limit exceeded", code: 403 } }), { status: 403 }))
    const res = await h.ask(token)
    expect(res.status).toBe(429)
    expect((await res.json()).error.code).toBe("tutor_budget")
    h.answerWith(() => new Response(JSON.stringify({ error: { message: "Insufficient credits" } }), { status: 402 }))
    expect((await (await h.ask(token)).json()).error.code).toBe("tutor_budget")
    expect(await (await h.call("/v1/tutor", { token })).json()).toMatchObject({ used: 0 })
  })

  it("refuses what isn't a conversation, or is too long, before counting it", async () => {
    const h = await harness()
    const token = await h.signIn("ada")
    const bad = [
      {},
      { messages: [] },
      { messages: [{ role: "tool", content: "x" }] },
      { messages: [{ role: "user", content: 5 }] },
      { messages: [{ role: "user", content: "问" }, { role: "assistant", content: "答" }] },
      { messages: [{ role: "user", content: "长".repeat(MAX_CHARS + 1) }] },
      { messages: Array.from({ length: 41 }, () => ({ role: "user", content: "x" })) },
    ]
    for (const body of bad) expect((await h.ask(token, body)).status).toBe(400)
    expect(h.asked).toEqual([])
    expect(await (await h.call("/v1/tutor", { token })).json()).toMatchObject({ used: 0 })
  })

  it("asks for a little thinking when the reader wants it, with room for a longer answer", async () => {
    const h = await harness()
    const token = await h.signIn("ada")
    await h.ask(token, { messages: [{ role: "user", content: "难题" }], thinking: { type: "enabled" } })
    expect(h.asked[0].body).toMatchObject({ reasoning: { effort: "low" }, max_tokens: 8000 })
  })
})

describe("tutorDay", () => {
  it("turns over at midnight in Beijing", () => {
    expect(tutorDay(Date.UTC(2026, 11, 24, 15, 59, 59)).day).toBe("2026-12-24")
    expect(tutorDay(Date.UTC(2026, 11, 24, 16, 0, 0)).day).toBe("2026-12-25")
    expect(tutorDay(Date.UTC(2026, 11, 24, 2, 0, 0)).resetAt).toBe(Date.UTC(2026, 11, 24, 16, 0, 0))
  })
})
