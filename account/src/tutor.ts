import { countEvent, countTrial } from "./tutor-stats.ts"
import type { D1DatabaseLike, Env } from "./types.ts"

/*
 * The tutor's trial: a signed-in reader may put a few questions a day to a model on the service's own key,
 * before (or instead of) getting a key of their own. The courses' tutor normally talks to a model straight
 * from the browser with the reader's key (jim-learn/kit/tutor); this is the one path that goes through here.
 *
 *   GET  /v1/tutor                    → { available, limit, used, remaining, resetAt }
 *   POST /v1/tutor/chat/completions   → the model's answer, streamed (OpenAI's chat completions format)
 *
 * What keeps it from costing more than it should, outermost first:
 * - the key itself has a spending limit at the provider (an OpenRouter key made for this, capped there):
 *   whatever goes wrong here, that is the ceiling. When it is reached the provider refuses, and readers are
 *   told the trial is used up for now;
 * - each account gets TUTOR_DAILY questions a day (Beijing time), counted before the model is asked and given
 *   back when the model didn't answer;
 * - a question is bounded: size of the conversation, length of the answer, the model fixed here.
 *
 * Nothing of what is asked or answered is kept: the usage table holds a count per account per day, for the limit,
 * and tutor-stats.ts keeps counts of how much the tutor is used, per course.
 * Without TUTOR_KEY the trial is off: GET says so, POST refuses.
 */

export const DEFAULT_TUTOR_BASE = "https://openrouter.ai/api/v1"
export const DEFAULT_TUTOR_MODEL = "deepseek/deepseek-v4.1-flash"
export const DEFAULT_TUTOR_DAILY = 10

/** A conversation sent here: this many messages, this many characters in all, an answer this long at most. */
export const MAX_MESSAGES = 40
export const MAX_CHARS = 60_000
export const MAX_ANSWER_TOKENS = 1500
/** The thinking counts too, and comes first: cut short, there is no answer. A drawn circuit (Ohmwork) needed over 3000 one time in seven, over 8000 one in seventy. */
export const MAX_THINKING_ANSWER_TOKENS = 8000
export const MAX_TUTOR_BODY_BYTES = 256 * 1024

export interface TutorCtx {
  request: Request
  db: D1DatabaseLike
  now: number
  env: Pick<Env, "TUTOR_KEY" | "TUTOR_BASE_URL" | "TUTOR_MODEL" | "TUTOR_DAILY">
  /** The network, for the call to the model's service (tests pass a stand-in). */
  fetch: typeof fetch
  json(data: unknown, status: number, cors: Record<string, string>): Response
  /** True while the bucket is under its limit. */
  rateLimit(bucket: string, limit: number, ttlSec: number): Promise<boolean>
}

const BEIJING_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** The date in Beijing, and when the next one starts. */
export function tutorDay(now: number): { day: string; resetAt: number } {
  const local = now + BEIJING_MS
  return { day: new Date(local).toISOString().slice(0, 10), resetAt: Math.floor(local / DAY_MS) * DAY_MS + DAY_MS - BEIJING_MS }
}

function dailyLimit(env: TutorCtx["env"]): number {
  const n = Number(env.TUTOR_DAILY ?? DEFAULT_TUTOR_DAILY)
  return Number.isInteger(n) && n > 0 && n <= 1000 ? n : DEFAULT_TUTOR_DAILY
}

async function usedToday(c: TutorCtx, userId: string, day: string): Promise<number> {
  const row = await c.db.prepare("SELECT count FROM tutor_usage WHERE user_id = ? AND day = ?").bind(userId, day).first<{ count: number }>()
  return row?.count ?? 0
}

type Message = { role: "system" | "user" | "assistant"; content: string }

/** The conversation as sent, when it is one this service will pass on. */
function readMessages(raw: unknown): Message[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_MESSAGES) return null
  let chars = 0
  const out: Message[] = []
  for (const m of raw) {
    const { role, content } = (m ?? {}) as { role?: unknown; content?: unknown }
    if ((role !== "system" && role !== "user" && role !== "assistant") || typeof content !== "string") return null
    chars += content.length
    if (chars > MAX_CHARS) return null
    out.push({ role, content })
  }
  return out[out.length - 1].role === "user" ? out : null
}

const refusal = (c: TutorCtx, status: number, code: string, message: string, cors: Record<string, string>) => c.json({ error: { code, message } }, status, cors)

/** Counting must never cost a reader their answer: a failure is logged and that is all. */
async function counted(write: Promise<void>): Promise<void> {
  try {
    await write
  } catch (error) {
    console.error("tutor stats", error)
  }
}

/** `app` is the course the reader's session belongs to. */
export async function handleTutor(c: TutorCtx, userId: string, app: string, path: string, cors: Record<string, string>): Promise<Response | null> {
  const method = c.request.method
  const key = c.env.TUTOR_KEY?.trim()
  const limit = dailyLimit(c.env)
  const { day, resetAt } = tutorDay(c.now)

  if (method === "GET" && path === "/v1/tutor") {
    const used = key ? await usedToday(c, userId, day) : 0
    return c.json({ available: Boolean(key), limit, used, remaining: key ? Math.max(0, limit - used) : 0, resetAt }, 200, cors)
  }

  if (method !== "POST" || path !== "/v1/tutor/chat/completions") return null
  if (!key) return refusal(c, 503, "tutor_off", "这里没有开放试用", cors)

  const length = Number(c.request.headers.get("Content-Length") ?? "0")
  if (Number.isFinite(length) && length > MAX_TUTOR_BODY_BYTES) return refusal(c, 413, "tutor_too_long", "对话太长了", cors)
  const text = await c.request.text()
  if (text.length > MAX_TUTOR_BODY_BYTES) return refusal(c, 413, "tutor_too_long", "对话太长了", cors)
  let body: { messages?: unknown; thinking?: { type?: unknown } }
  try {
    body = JSON.parse(text) as typeof body
  } catch {
    return refusal(c, 400, "tutor_bad_request", "请求格式不正确", cors)
  }
  const messages = readMessages(body?.messages)
  if (!messages) return refusal(c, 400, "tutor_bad_request", "对话太长，或者格式不正确", cors)
  const think = body.thinking?.type === "enabled"

  // a burst from one account (a script holding its token) is slowed before it reaches the day's count
  if (!(await c.rateLimit(`tutor:${userId}`, 6, 60))) return refusal(c, 429, "tutor_busy", "问得太快了，稍等一会儿", cors)

  // count the question first, in one statement: two requests at once can't both take the last one
  const [, taken] = await c.db.batch<{ count: number }>([
    c.db.prepare("DELETE FROM tutor_usage WHERE day < ?").bind(tutorDay(c.now - 7 * DAY_MS).day),
    c.db
      .prepare(
        `INSERT INTO tutor_usage (user_id, day, count) VALUES (?, ?, 1)
         ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1 WHERE tutor_usage.count < ?
         RETURNING count`,
      )
      .bind(userId, day, limit),
  ])
  const count = taken?.results[0]?.count
  if (count === undefined) return refusal(c, 429, "tutor_quota", "今天的试用次数用完了", { ...cors, "X-Tutor-Remaining": "0" })
  const giveBack = async () => {
    await c.db.prepare("UPDATE tutor_usage SET count = MAX(count - 1, 0) WHERE user_id = ? AND day = ?").bind(userId, day).run()
    // the reader leaving before the answer began is not the trial failing them
    if (!c.request.signal.aborted) await counted(countEvent(c.db, day, app, "trial_failed", false))
  }

  const base = (c.env.TUTOR_BASE_URL?.trim() || DEFAULT_TUTOR_BASE).replace(/\/+$/, "")
  let upstream: Response
  try {
    upstream = await c.fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, "X-Title": "jim-learn tutor" },
      body: JSON.stringify({
        model: c.env.TUTOR_MODEL?.trim() || DEFAULT_TUTOR_MODEL,
        messages,
        stream: true,
        max_tokens: think ? MAX_THINKING_ANSWER_TOKENS : MAX_ANSWER_TOKENS,
        // OpenRouter's switch for thinking, and for the token counts at the end of the stream
        reasoning: think ? { effort: "low" } : { enabled: false },
        usage: { include: true },
      }),
      signal: c.request.signal,
    })
  } catch {
    await giveBack()
    return refusal(c, 502, "tutor_unreachable", "模型服务连不上，稍后再试", cors)
  }
  if (!upstream.ok || !upstream.body) {
    await giveBack()
    const said = (await upstream.text().catch(() => "")).slice(0, 2000)
    // the key's own spending limit (or the account's credit) is used up: the trial is over for now, for everyone
    if (upstream.status === 402 || (upstream.status === 403 && /limit|credit|quota/i.test(said))) return refusal(c, 429, "tutor_budget", "试用额度暂时用完了", cors)
    if (upstream.status === 429) return refusal(c, 429, "tutor_busy", "模型服务繁忙，稍后再试", cors)
    return refusal(c, 502, "tutor_failed", "模型服务出错了", cors)
  }
  await counted(countTrial(c.db, day, app, userId))
  return new Response(upstream.body, {
    status: 200,
    headers: { ...cors, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Tutor-Remaining": String(Math.max(0, limit - count)) },
  })
}
