/**
 * Account service (account/) against real SQLite: account center pages and forms, the sign-in code + PKCE
 * exchange, one sign-in shared across sites, per-site progress, sessions, rate limits.
 */
import { describe, expect, it } from "vitest"
import { createSqliteD1 } from "../account/dev/sqlite-d1.ts"
import { handleRequest } from "../account/src/app.ts"
import { pkceChallenge, randomToken } from "../account/src/crypto.ts"
import type { Env } from "../account/src/types.ts"

const ACCOUNT = "https://account.jimlin.me"
const OHM = "https://ohmwork.linjiejim.com"
const DEMO = "https://demo.example"
const DAY = 1000 * 60 * 60 * 24

type Init = {
  method?: string
  form?: Record<string, string>
  json?: unknown
  token?: string
  /** Origin header; defaults to the account center for form posts. null sends none. */
  origin?: string | null
  /** Send the account center cookie (default true). */
  cookie?: boolean
  ip?: string
  headers?: Record<string, string>
}

function createHarness() {
  let now = 1_760_000_000_000
  const { db, close } = createSqliteD1(":memory:")
  const env: Env = {
    DB: db,
    APPS: {
      ohmwork: { name: "Ohmwork", origins: [OHM, "http://localhost:5273"] },
      demo: { name: "Demo", origins: [DEMO] },
    },
  }
  // the browser's cookie jar for the account center
  const jar = new Map<string, string>()

  const call = async (path: string, init: Init = {}) => {
    const headers: Record<string, string> = { ...init.headers }
    let body: string | undefined
    if (init.form) {
      headers["Content-Type"] = "application/x-www-form-urlencoded"
      body = new URLSearchParams(init.form).toString()
    } else if (init.json !== undefined) {
      headers["Content-Type"] = "application/json"
      body = JSON.stringify(init.json)
    }
    const origin = init.origin === undefined ? (init.form ? ACCOUNT : undefined) : init.origin
    if (origin) headers.Origin = origin
    if (init.token) headers.Authorization = `Bearer ${init.token}`
    if (init.ip) headers["CF-Connecting-IP"] = init.ip
    if (init.cookie !== false && jar.size > 0) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ")
    const res = await handleRequest(
      new Request(`${ACCOUNT}${path}`, { method: init.method ?? (body !== undefined ? "POST" : "GET"), headers, body }),
      env,
      { now: () => now },
    )
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";")
      const [k, v] = pair.split("=")
      if (/Max-Age=0\b/.test(c)) jar.delete(k)
      else jar.set(k, v)
    }
    return res
  }

  return { db, close, call, jar, advanceMs: (ms: number) => (now += ms) }
}

type Harness = ReturnType<typeof createHarness>

async function pkce() {
  const verifier = randomToken(32)
  return { verifier, challenge: await pkceChallenge(verifier), state: randomToken(16) }
}

function authorizeFields(app: string, redirectUri: string, p: { challenge: string; state: string }) {
  return { app, redirect_uri: redirectUri, state: p.state, code_challenge: p.challenge, code_challenge_method: "S256" }
}

function codeFrom(res: Response) {
  const location = res.headers.get("Location")
  if (!location) return null
  const url = new URL(location)
  const hash = new URLSearchParams(url.hash.slice(1))
  return { target: `${url.origin}${url.pathname}${url.search}`, code: hash.get("acct_code"), state: hash.get("acct_state") }
}

/** A site's whole sign-in round trip; returns the site token. */
async function signIn(
  h: Harness,
  opts: { app?: string; redirectUri?: string; action: "register" | "login" | "continue"; username?: string; password?: string },
) {
  const app = opts.app ?? "ohmwork"
  const redirectUri = opts.redirectUri ?? `${OHM}/learn/basics/ohms-law`
  const p = await pkce()
  const form: Record<string, string> = { ...authorizeFields(app, redirectUri, p), action: opts.action }
  if (opts.username) form.username = opts.username
  if (opts.password) {
    form.password = opts.password
    form.confirm = opts.password
  }
  const res = await h.call("/authorize", { form })
  expect(res.status).toBe(303)
  const back = codeFrom(res)!
  expect(back.state).toBe(p.state)
  const origin = new URL(redirectUri).origin
  const ex = await h.call("/v1/token", {
    json: { app, code: back.code, code_verifier: p.verifier, redirect_uri: redirectUri },
    origin,
  })
  expect(ex.status).toBe(200)
  return (await ex.json()) as { token: string; user: { id: string; username: string } }
}

const progressOf = async (h: Harness, token: string) =>
  Object.keys(((await (await h.call("/v1/progress", { token })).json()) as { done: Record<string, number> }).done).sort()

describe("account service", () => {
  it("answers CORS only for registered site origins", async () => {
    const h = createHarness()
    try {
      expect((await h.call("/health", { origin: OHM })).headers.get("Access-Control-Allow-Origin")).toBe(OHM)
      expect((await h.call("/health", { origin: DEMO })).headers.get("Access-Control-Allow-Origin")).toBe(DEMO)
      expect((await h.call("/health", { origin: "https://evil.example" })).headers.get("Access-Control-Allow-Origin")).toBeNull()
    } finally {
      h.close()
    }
  })

  it("refuses malformed or foreign sign-in requests with a page, never a redirect", async () => {
    const h = createHarness()
    try {
      const p = await pkce()
      const ok = authorizeFields("ohmwork", `${OHM}/learn`, p)
      const get = (fields: Record<string, string>) => h.call(`/authorize?${new URLSearchParams(fields)}`)

      const bad: Record<string, string>[] = [
        { ...ok, app: "nope" },
        { ...ok, redirect_uri: "https://evil.example/learn" },
        { ...ok, redirect_uri: `${DEMO}/x` }, // another site's origin
        { ...ok, redirect_uri: `${OHM}/learn#x` },
        { ...ok, code_challenge: "short" },
        { ...ok, code_challenge_method: "plain" },
        { ...ok, state: "" },
      ]
      for (const fields of bad) {
        const res = await get(fields)
        expect(res.status).toBe(400)
        expect(res.headers.get("Location")).toBeNull()
      }

      const page = await get(ok)
      expect(page.status).toBe(200)
      expect(page.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'")
      expect(page.headers.get("X-Frame-Options")).toBe("DENY")
      const htmlText = await page.text()
      expect(htmlText).toContain("登录后，<strong>Ohmwork</strong> 的学习进度会保存在账号里")
      expect(htmlText).toContain('autocomplete="current-password"')
      expect(await (await get({ ...ok, mode: "register" })).text()).toContain("创建账号")

      // values echoed into the page are escaped
      const xss = await get({ ...ok, redirect_uri: `${OHM}/learn?"><script>alert(1)</script>` })
      expect(await xss.text()).not.toContain("<script>alert(1)")
    } finally {
      h.close()
    }
  })

  it("registers on the account center and lets the site exchange a single-use code only with its PKCE verifier", async () => {
    const h = createHarness()
    try {
      const redirectUri = `${OHM}/learn/basics/ohms-law`
      const p = await pkce()
      const reg = await h.call("/authorize", {
        form: {
          ...authorizeFields("ohmwork", redirectUri, p),
          action: "register",
          username: "Alice_01",
          password: "correct-horse",
          confirm: "correct-horse",
        },
      })
      expect(reg.status).toBe(303)
      const back = codeFrom(reg)!
      expect(back.target).toBe(redirectUri)
      expect(back.state).toBe(p.state)

      const cookie = reg.headers.getSetCookie()[0]
      expect(cookie).toMatch(/^__Host-account=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure$/)
      const row = await h.db
        .prepare("SELECT password_hash FROM users WHERE username_lower = 'alice_01'")
        .first<{ password_hash: string }>()
      expect(row?.password_hash).toMatch(/^pbkdf2_sha256\$100000\$/)

      const exchange = (code: string | null, overrides: Record<string, string> = {}, origin: string = OHM) =>
        h.call("/v1/token", {
          json: { app: "ohmwork", code, code_verifier: p.verifier, redirect_uri: redirectUri, ...overrides },
          origin,
        })

      // wrong verifier: refused, and the code is burnt
      expect((await exchange(back.code, { code_verifier: randomToken(32) })).status).toBe(400)
      expect((await exchange(back.code)).status).toBe(400)

      // the account center is signed in now: "continue" hands out fresh codes without a password
      const fresh = async () => {
        const res = await h.call("/authorize", { form: { ...authorizeFields("ohmwork", redirectUri, p), action: "continue" } })
        expect(res.status).toBe(303)
        return codeFrom(res)!.code
      }
      expect((await exchange(await fresh(), { redirect_uri: `${OHM}/elsewhere` })).status).toBe(400)
      expect((await exchange(await fresh(), { app: "demo" }, DEMO)).status).toBe(400)

      const code = await fresh()
      // a page on another site's origin cannot redeem Ohmwork's code (checked before the code is consumed)
      expect((await exchange(code, {}, DEMO)).status).toBe(403)
      const ok = await exchange(code)
      expect(ok.status).toBe(200)
      const data = (await ok.json()) as { token: string; user: { username: string }; progress: { done: object } }
      expect(data.user.username).toBe("Alice_01")
      expect(data.progress.done).toEqual({})
      expect((await exchange(code)).status).toBe(400)

      // codes expire after a minute
      const late = await fresh()
      h.advanceMs(61_000)
      expect((await exchange(late)).status).toBe(400)
    } finally {
      h.close()
    }
  })

  it("only accepts account center forms posted from its own pages", async () => {
    const h = createHarness()
    try {
      await signIn(h, { action: "register", username: "victim_1", password: "password-1234" })
      const p = await pkce()
      const fields = { ...authorizeFields("ohmwork", `${OHM}/`, p), action: "continue" }

      expect((await h.call("/authorize", { form: fields, origin: "https://evil.example" })).status).toBe(403)
      expect((await h.call("/authorize", { form: fields, origin: "null" })).status).toBe(403)
      expect((await h.call("/authorize", { form: fields, origin: null })).status).toBe(403)
      expect(
        (await h.call("/authorize", { form: fields, origin: null, headers: { "Sec-Fetch-Site": "same-origin" } })).status,
      ).toBe(303)

      const pw = { current: "password-1234", password: "hijacked-123", confirm: "hijacked-123" }
      expect((await h.call("/password", { form: pw, origin: "https://evil.example" })).status).toBe(403)
      expect(
        (await h.call("/login", { form: { username: "victim_1", password: "x" }, origin: "https://evil.example" })).status,
      ).toBe(403)
      expect((await h.call("/logout", { form: {}, origin: "https://evil.example" })).status).toBe(403)
    } finally {
      h.close()
    }
  })

  it("signs in once and continues on another site with one click, keeping each site's progress apart", async () => {
    const h = createHarness()
    try {
      const ohm = await signIn(h, { action: "register", username: "learner", password: "password-1234" })

      // on the second site the account center already knows the visitor
      const p = await pkce()
      const page = await h.call(`/authorize?${new URLSearchParams(authorizeFields("demo", `${DEMO}/start`, p))}`)
      const text = await page.text()
      expect(text).toContain("继续使用 Demo")
      expect(text).toContain("以 learner 继续")
      const demo = await signIn(h, { app: "demo", redirectUri: `${DEMO}/start`, action: "continue" })
      expect(demo.user.id).toBe(ohm.user.id)

      await h.call("/v1/progress", { method: "PATCH", token: ohm.token, json: { changes: { "basics/ohms-law": true } } })
      await h.call("/v1/progress", { method: "PATCH", token: demo.token, json: { changes: { "lesson-1": true } } })
      expect(await progressOf(h, ohm.token)).toEqual(["basics/ohms-law"])
      expect(await progressOf(h, demo.token)).toEqual(["lesson-1"])
      expect(((await (await h.call("/v1/me", { token: demo.token })).json()) as { app: string }).app).toBe("demo")

      // the account center's own cookie session is not a site token
      expect((await h.call("/v1/me", { token: h.jar.get("__Host-account") })).status).toBe(401)
    } finally {
      h.close()
    }
  })

  it("checks passwords uniformly, rate limits guessing, and cleans up old rate-limit buckets", async () => {
    const h = createHarness()
    try {
      await signIn(h, { action: "register", username: "victim", password: "real-password-1" })
      h.jar.clear()
      const p = await pkce()
      const login = (username: string, password: string, ip = "203.0.113.10") =>
        h.call("/authorize", { form: { ...authorizeFields("ohmwork", `${OHM}/`, p), action: "login", username, password }, ip })

      const wrong = await login("victim", "wrong-password")
      expect(wrong.status).toBe(401)
      expect(await wrong.text()).toContain("用户名或密码不正确")
      expect((await login("nobody", "wrong-password")).status).toBe(401)
      expect(h.jar.size).toBe(0)

      for (let i = 0; i < 9; i++) await login("victim", "wrong-password")
      expect((await login("victim", "real-password-1")).status).toBe(429)
      h.advanceMs(301_000)
      expect((await login("victim", "real-password-1")).status).toBe(303)

      h.advanceMs(601_000)
      await login("victim", "x", "198.51.100.7")
      const buckets = await h.db.prepare("SELECT bucket FROM rate_limits").all<{ bucket: string }>()
      expect(buckets.results.map((r) => r.bucket)).toEqual(["login:198.51.100.7:victim"])
    } finally {
      h.close()
    }
  })

  it("switches account and signs out of the account center, returning only to the site's own origins", async () => {
    const h = createHarness()
    try {
      await signIn(h, { action: "register", username: "shared_pc", password: "password-1234" })
      const accountSessions = async () =>
        (await h.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE app = 'account'").first<{ n: number }>())!.n
      expect(await accountSessions()).toBe(1)

      const p = await pkce()
      const sw = await h.call("/authorize", { form: { ...authorizeFields("ohmwork", `${OHM}/`, p), action: "switch" } })
      expect(sw.status).toBe(200)
      expect(await sw.text()).toContain('name="password"')
      expect(h.jar.size).toBe(0)
      expect(await accountSessions()).toBe(0)

      await signIn(h, { action: "login", username: "shared_pc", password: "password-1234" })
      const out = await h.call(`/logout?app=ohmwork&return_to=${encodeURIComponent(`${OHM}/learn`)}`)
      expect(out.status).toBe(303)
      expect(out.headers.get("Location")).toBe(`${OHM}/learn`)
      expect(h.jar.size).toBe(0)
      expect(await accountSessions()).toBe(0)

      const foreign = await h.call(`/logout?app=ohmwork&return_to=${encodeURIComponent("https://evil.example/")}`)
      expect(foreign.status).toBe(200)
      expect(foreign.headers.get("Location")).toBeNull()
    } finally {
      h.close()
    }
  })

  it("changes the password on the account center and ends every other session on every site", async () => {
    const h = createHarness()
    try {
      const ohm = await signIn(h, { action: "register", username: "careful", password: "old-password-1" })
      const demo = await signIn(h, { app: "demo", redirectUri: `${DEMO}/`, action: "continue" })
      const change = (form: Record<string, string>) => h.call("/password", { form })

      expect((await change({ current: "nope-nope", password: "new-password-1", confirm: "new-password-1" })).status).toBe(401)
      expect((await change({ current: "old-password-1", password: "new-password-1", confirm: "different-1" })).status).toBe(400)
      const ok = await change({ current: "old-password-1", password: "new-password-1", confirm: "new-password-1" })
      expect(ok.status).toBe(200)
      expect(await ok.text()).toContain("密码已更新")

      expect((await h.call("/v1/me", { token: ohm.token })).status).toBe(401)
      expect((await h.call("/v1/me", { token: demo.token })).status).toBe(401)
      expect(await (await h.call("/")).text()).toContain("当前账号：<strong>careful</strong>")

      h.jar.clear()
      expect((await h.call("/login", { form: { username: "careful", password: "old-password-1" } })).status).toBe(401)
      const relogin = await h.call("/login", { form: { username: "careful", password: "new-password-1" } })
      expect(relogin.status).toBe(303)
      expect(relogin.headers.get("Location")).toBe("/")
    } finally {
      h.close()
    }
  })

  it("merges guest progress, patches additions and removals, and ignores keys it cannot store", async () => {
    const h = createHarness()
    try {
      const { token } = await signIn(h, { action: "register", username: "merger", password: "password-1234" })
      const m = await h.call("/v1/progress/merge", {
        token,
        json: { done: { "basics/ohms-law": 1_750_000_000_000, "basics/power-energy": 1_750_000_010_000, "../evil": 1 } },
      })
      expect(Object.keys(((await m.json()) as { done: object }).done).sort()).toEqual(["basics/ohms-law", "basics/power-energy"])

      // an earlier completion time from another device wins
      await h.call("/v1/progress/merge", { token, json: { done: { "basics/ohms-law": 1_740_000_000_000 } } })
      const after = (await (await h.call("/v1/progress", { token })).json()) as { done: Record<string, number> }
      expect(after.done["basics/ohms-law"]).toBe(1_740_000_000_000)

      const p = await h.call("/v1/progress", {
        method: "PATCH",
        token,
        json: { changes: { "basics/ohms-law": null, "components/resistors": 1_755_000_000_000 } },
      })
      expect(Object.keys(((await p.json()) as { done: object }).done).sort()).toEqual(["basics/power-energy", "components/resistors"])
      expect((await h.call("/v1/progress", { method: "PATCH", token, json: { changes: "nope" } })).status).toBe(400)
    } finally {
      h.close()
    }
  })

  it("keeps an active site session alive, and signs a site out on request", async () => {
    const h = createHarness()
    try {
      const { token } = await signIn(h, { action: "register", username: "regular", password: "password-1234" })
      h.advanceMs(20 * DAY)
      expect((await h.call("/v1/me", { token })).status).toBe(200) // renewed: now expires at day 50
      h.advanceMs(20 * DAY)
      expect((await h.call("/v1/me", { token })).status).toBe(200) // day 40, renewed again
      h.advanceMs(31 * DAY)
      expect((await h.call("/v1/me", { token })).status).toBe(401) // a month without visits

      const again = await signIn(h, { action: "login", username: "regular", password: "password-1234" })
      expect((await h.call("/v1/logout", { method: "POST", token: again.token })).status).toBe(200)
      expect((await h.call("/v1/me", { token: again.token })).status).toBe(401)
    } finally {
      h.close()
    }
  })
})
