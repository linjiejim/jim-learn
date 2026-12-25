/**
 * The tutor's counters on the account service (account/src/tutor-stats.ts) against real SQLite: the trial counted
 * per course and per reader, what a page may report without signing in, the days before the counters existed
 * brought along, and `npm run stats` reading it all.
 */
import fs from "node:fs"
import { describe, expect, it } from "vitest"
import { createSqliteD1 } from "../account/dev/sqlite-d1.ts"
import { handleRequest } from "../account/src/app.ts"
import { randomHex, sha256Hex } from "../account/src/crypto.ts"
import type { D1DatabaseLike, Env } from "../account/src/types.ts"
import { format, parseWrangler, TABLES } from "../scripts/stats.ts"

const ACCOUNT = "https://account.jimlin.me"
const OHM = "https://ohmwork.linjiejim.com"
const HEAD = "https://headroom.linjiejim.com"
const DAY = 24 * 60 * 60 * 1000

function harness() {
  // 2026-12-25 10:00 in Beijing
  let now = Date.UTC(2026, 11, 25, 2, 0, 0)
  const { db } = createSqliteD1(":memory:")
  const env: Env = { DB: db, TUTOR_KEY: "k", APPS: { ohmwork: { name: "Ohmwork", origins: [OHM] }, headroom: { name: "Headroom", origins: [HEAD] } } }
  let answer = () => new Response("data: [DONE]\n\n", { headers: { "Content-Type": "text/event-stream" } })
  const request = (path: string, init: { origin?: string | null; token?: string; body: unknown; ip?: string }) =>
    handleRequest(
      new Request(`${ACCOUNT}${path}`, {
        method: "POST",
        headers: { ...(init.origin === null ? {} : { Origin: init.origin ?? OHM }), ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), "CF-Connecting-IP": init.ip ?? "203.0.113.7" },
        body: typeof init.body === "string" ? init.body : JSON.stringify(init.body),
      }),
      env,
      { now: () => now, fetch: (async () => answer()) as typeof fetch },
    )
  return {
    db,
    advance: (ms: number) => void (now += ms),
    answerWith: (fn: () => Response) => void (answer = fn),
    user: async (name: string) => {
      const id = crypto.randomUUID()
      await db.prepare("INSERT INTO users (id, username, username_lower, password_hash, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?)").bind(id, name, name, now, now).run()
      return id
    },
    session: async (id: string, app: string) => {
      const token = randomHex(32)
      await db.prepare("INSERT INTO sessions (token_hash, user_id, app, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").bind(await sha256Hex(token), id, app, now, now + 30 * DAY).run()
      return token
    },
    ask: (token: string, origin = OHM) => request("/v1/tutor/chat/completions", { token, origin, body: { messages: [{ role: "user", content: "为什么？" }] } }),
    report: (body: unknown, origin: string | null = OHM, ip?: string) => request("/v1/tutor/events", { body, origin, ip }),
  }
}

const daily = async (db: D1DatabaseLike) => (await db.prepare("SELECT day, app, event, times, people FROM tutor_daily ORDER BY day, app, event").all()).results
const readers = async (db: D1DatabaseLike) => (await db.prepare("SELECT app, first_day, last_day, days, questions FROM tutor_readers ORDER BY app, questions DESC").all()).results

describe("the trial, counted", () => {
  it("counts questions and readers per course and day, and who came back another day", async () => {
    const h = harness()
    const ada = await h.user("ada")
    const bob = await h.user("bob")
    const adaOhm = await h.session(ada, "ohmwork")
    const adaHead = await h.session(ada, "headroom")
    const bobOhm = await h.session(bob, "ohmwork")
    for (const token of [adaOhm, adaOhm, bobOhm]) expect((await h.ask(token)).status).toBe(200)
    expect((await h.ask(adaHead, HEAD)).status).toBe(200)
    h.advance(3 * DAY)
    expect((await h.ask(adaOhm)).status).toBe(200)
    expect(await daily(h.db)).toEqual([
      { day: "2026-12-25", app: "headroom", event: "trial", times: 1, people: 1 },
      { day: "2026-12-25", app: "ohmwork", event: "trial", times: 3, people: 2 },
      { day: "2026-12-28", app: "ohmwork", event: "trial", times: 1, people: 1 },
    ])
    expect(await readers(h.db)).toEqual([
      { app: "headroom", first_day: "2026-12-25", last_day: "2026-12-25", days: 1, questions: 1 },
      { app: "ohmwork", first_day: "2026-12-25", last_day: "2026-12-28", days: 2, questions: 3 },
      { app: "ohmwork", first_day: "2026-12-25", last_day: "2026-12-25", days: 1, questions: 1 },
    ])
  })

  it("keeps the counts when the week's usage rows are dropped, and forgets a reader whose account goes", async () => {
    const h = harness()
    const ada = await h.user("ada")
    const token = await h.session(ada, "ohmwork")
    await h.ask(token)
    h.advance(10 * DAY)
    await h.ask(token)
    expect((await h.db.prepare("SELECT day FROM tutor_usage").all()).results).toEqual([{ day: "2027-01-04" }])
    expect((await daily(h.db)).map((r) => r.day)).toEqual(["2026-12-25", "2027-01-04"])
    await h.db.prepare("DELETE FROM users WHERE id = ?").bind(ada).run()
    expect(await readers(h.db)).toEqual([])
    expect(await daily(h.db)).toHaveLength(2)
  })

  it("counts a question the model didn't answer as failed, and as nobody's question", async () => {
    const h = harness()
    const token = await h.session(await h.user("ada"), "ohmwork")
    h.answerWith(() => new Response("down", { status: 500 }))
    expect((await h.ask(token)).status).toBe(502)
    expect(await daily(h.db)).toEqual([{ day: "2026-12-25", app: "ohmwork", event: "trial_failed", times: 1, people: 0 }])
    expect(await readers(h.db)).toEqual([])
  })

  it("answers the reader even when counting fails", async () => {
    const h = harness()
    const token = await h.session(await h.user("ada"), "ohmwork")
    await h.db.prepare("DROP TABLE tutor_daily").run()
    const quiet = console.error
    let logged = 0
    console.error = () => void logged++
    try {
      expect((await h.ask(token)).status).toBe(200)
      h.answerWith(() => new Response("down", { status: 500 }))
      expect((await h.ask(token)).status).toBe(502)
    } finally {
      console.error = quiet
    }
    expect(logged).toBe(2)
  })
})

describe("what a page reports", () => {
  it("counts without a sign-in, for the course whose page it is", async () => {
    const h = harness()
    expect((await h.report({ event: "open", first: true })).status).toBe(204)
    expect((await h.report({ event: "open", first: false })).status).toBe(204)
    expect((await h.report({ event: "own", first: true }, HEAD)).status).toBe(204)
    expect(await daily(h.db)).toEqual([
      { day: "2026-12-25", app: "headroom", event: "own", times: 1, people: 1 },
      { day: "2026-12-25", app: "ohmwork", event: "open", times: 2, people: 1 },
    ])
  })

  it("takes nothing else: no other site, no event of the service's own, no junk", async () => {
    const h = harness()
    expect((await h.report({ event: "open", first: true }, "https://elsewhere.example")).status).toBe(403)
    expect((await h.report({ event: "open", first: true }, null)).status).toBe(403)
    for (const body of [{ event: "trial", first: true }, { event: "trial_failed" }, { first: true }, "not json", "[]", ""]) expect((await h.report(body)).status).toBe(400)
    // extra fields are ignored and kept nowhere
    expect((await h.report({ event: "open", first: "yes", app: "headroom", times: 500, question: "为什么？" })).status).toBe(204)
    expect(await daily(h.db)).toEqual([{ day: "2026-12-25", app: "ohmwork", event: "open", times: 1, people: 0 }])
  })

  it("stops listening to an address that sends far too many", async () => {
    const h = harness()
    for (let i = 0; i < 120; i++) await h.report({ event: "open", first: false })
    expect((await h.report({ event: "open", first: false })).status).toBe(429)
    expect((await h.report({ event: "open", first: false }, OHM, "203.0.113.8")).status).toBe(204)
    expect(await daily(h.db)).toEqual([{ day: "2026-12-25", app: "ohmwork", event: "open", times: 121, people: 0 }])
  })
})

describe("the migration", () => {
  const sql = fs.readFileSync(new URL("../account/migrations/0003_tutor_stats.sql", import.meta.url), "utf8")
  /** Its two INSERTs, run again as a restarted local service (or the live migration, after 0002) would. */
  const inserts = sql.replace(/^\s*--.*$/gm, "").split(";").map((s) => s.trim()).filter((s) => s.startsWith("INSERT"))

  it("brings along the days still in tutor_usage, once", async () => {
    const h = harness()
    const ada = await h.user("ada")
    const bob = await h.user("bob")
    const use = (id: string, day: string, count: number) => h.db.prepare("INSERT INTO tutor_usage (user_id, day, count) VALUES (?, ?, ?)").bind(id, day, count).run()
    await use(ada, "2026-12-24", 2)
    await use(ada, "2026-12-25", 1)
    await use(bob, "2026-12-25", 4)
    // given back: the model never answered
    await use(bob, "2026-12-24", 0)
    expect(inserts).toHaveLength(2)
    for (let i = 0; i < 2; i++) for (const s of inserts) await h.db.prepare(s).run()
    expect(await daily(h.db)).toEqual([
      { day: "2026-12-24", app: "ohmwork", event: "trial", times: 2, people: 1 },
      { day: "2026-12-25", app: "ohmwork", event: "trial", times: 5, people: 2 },
    ])
    expect(await readers(h.db)).toEqual([
      { app: "ohmwork", first_day: "2026-12-25", last_day: "2026-12-25", days: 1, questions: 4 },
      { app: "ohmwork", first_day: "2026-12-24", last_day: "2026-12-25", days: 2, questions: 3 },
    ])
  })
})

describe("npm run stats", () => {
  it("reads the totals, and nothing that names a reader", async () => {
    const h = harness()
    const now = Date.now()
    const today = new Date(now + 8 * 3600_000).toISOString().slice(0, 10)
    const ids = [await h.user("ada"), await h.user("bob"), await h.user("cyd")]
    for (const id of ids) await h.db.prepare("INSERT INTO progress (user_id, app, item_key, completed_at) VALUES (?, 'ohmwork', 'basics/first', ?)").bind(id, now).run()
    await h.db.prepare("INSERT INTO tutor_readers VALUES (?, 'ohmwork', '2026-12-24', ?, 2, 5)").bind(ids[0], today).run()
    await h.db.prepare("INSERT INTO tutor_daily VALUES (?, 'ohmwork', 'open', 9, 4), (?, 'ohmwork', 'trial', 5, 1)").bind(today, today).run()
    const [users, courses, tutor, spread] = await Promise.all(TABLES.map(async (t) => (await h.db.prepare(t.sql).all()).results))
    expect(users[0]).toMatchObject({ 总数: 3 })
    expect(courses).toEqual([{ 课程: "ohmwork", 累计: 3, "近 7 天": 3 }])
    expect(tutor).toEqual([{ 日期: today, 课程: "ohmwork", 打开: "9 / 4", 试用提问: "5 / 1", "自己的 key 提问": "0 / 0", 试用失败: 0 }])
    expect(spread).toEqual([{ 课程: "ohmwork", 在学: 3, 其中问过助教: 1, 占比: "33.3%", 隔天又来问: 1 }])
    const shown = JSON.stringify([users, courses, tutor, spread])
    for (const word of ["ada", "bob", "cyd", ...ids]) expect(shown).not.toContain(word)
  })

  it("finds wrangler's answer behind what it prints first, and lines up Chinese columns", () => {
    expect(parseWrangler('Proxy environment variables detected [1]\n[\n  {"results": [{"a": 1}], "success": true},\n  {"results": []}\n]\n')).toEqual([[{ a: 1 }], []])
    expect(() => parseWrangler("no such database")).toThrow("no such database")
    expect(format("表", [{ 课程: "ohmwork", 累计: 3 }])).toBe("表\n  课程      累计\n  ohmwork   3")
    expect(format("表", [])).toBe("表\n  还没有数据")
  })
})
