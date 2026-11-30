/*
 * Test tools for courses: the real account service (the same handleRequest the Worker runs) on in-memory
 * SQLite, behind a fetch you can stub in, plus what a visitor does on the account center pages. Node 22.13+
 * (node:sqlite); works under Vitest's node and jsdom environments.
 *
 *   const svc = createTestAccountService({ apps: { ohmwork: { name: "Ohmwork", origins: [location.origin] } } })
 *   vi.stubGlobal("fetch", svc.fetch)
 *   // the site sends the visitor to svc.base + "/authorize?…"; then:
 *   const back = await svc.register(authorizeUrl, "alice")   // where the account center sends them back
 */
import { createSqliteD1 } from "../account/dev/sqlite-d1.ts"
import { handleRequest } from "../account/src/app.ts"
import { pkceChallenge, randomToken } from "../account/src/crypto.ts"
import type { AppEntry, D1DatabaseLike, Env, PublicUser } from "../account/src/types.ts"

export type { AppEntry, PublicUser }

export interface TestAccountServiceOptions {
  /** The site registry, keyed by app id (what [vars.APPS] in account/wrangler.toml holds). */
  apps: Record<string, AppEntry>
  /** The account center's address. Default "https://account.test". */
  base?: string
  /**
   * The Origin header fetch() adds, as a browser does on a cross-origin request.
   * Default: the page's origin (globalThis.location), if there is one.
   */
  origin?: string
  /** The server's clock (sessions, one-time codes, rate limits). Default Date.now. */
  now?: () => number
}

export interface TestAccountService {
  /** The account center's address; give it to the client as its base. */
  readonly base: string
  readonly env: Env
  readonly db: D1DatabaseLike
  /** Drop-in for the global fetch: requests reach the account service unless their path is offline. */
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
  /** Paths that fail like a dropped connection (e.g. "/v1/progress/merge"), or "*" for everything. */
  readonly offline: Set<string>
  /** fetch() calls still running. Wait for 0 before tearing down, or a late answer lands in the next test. */
  readonly inFlight: number
  /** Every fetch() call so far, in order. */
  readonly requests: { method: string; path: string }[]
  /** A request straight to the service: no Origin added, never offline. */
  handle(request: Request): Promise<Response>
  /**
   * What the visitor submits on the account center for this sign-in request (an authorize URL the site built).
   * Returns where the account center sends them: the site's redirect_uri with #acct_code and #acct_state.
   */
  submitAuthorize(authorizeUrl: string, form: Record<string, string>): Promise<URL>
  /** Registers a new account on the account center for this sign-in request; returns where it sends them back. */
  register(authorizeUrl: string, username: string, password?: string): Promise<URL>
  /** Signs in with an existing account for this sign-in request; returns where it sends them back. */
  signIn(authorizeUrl: string, username: string, password?: string): Promise<URL>
  /**
   * A new account and a session for this site without going through a page, for tests about what happens after
   * sign-in. `back` is the return URL the account center sent (its code already exchanged): someone else's
   * return link, for tests that the site refuses it before asking the server.
   */
  issueToken(app: string, username: string, redirectUri?: string): Promise<{ token: string; user: PublicUser; back: URL }>
  /** The keys of what the server holds as done for this person on this site, sorted. */
  serverDone(app: string, username: string): Promise<string[]>
  close(): void
}

const DEFAULT_PASSWORD = "pass123456"

export function createTestAccountService(options: TestAccountServiceOptions): TestAccountService {
  const base = (options.base ?? "https://account.test").replace(/\/+$/, "")
  const { db, close } = createSqliteD1(":memory:")
  const env: Env = { DB: db, APPS: options.apps }
  const now = options.now
  const offline = new Set<string>()
  const requests: { method: string; path: string }[] = []
  let inFlight = 0

  const handle = (request: Request) => handleRequest(request, env, now ? { now } : {})

  async function submitAuthorize(authorizeUrl: string, form: Record<string, string>): Promise<URL> {
    const q = new URL(authorizeUrl).searchParams
    const fields = Object.fromEntries(
      ["app", "redirect_uri", "state", "code_challenge", "code_challenge_method"].map((k) => [k, q.get(k) ?? ""]),
    )
    const res = await handle(
      new Request(`${base}/authorize`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: base },
        body: new URLSearchParams({ ...fields, ...form }).toString(),
      }),
    )
    const location = res.headers.get("Location")
    if (res.status !== 303 || !location) {
      throw new Error(`the account center did not send the visitor back (${res.status}): ${(await res.text()).slice(0, 200)}`)
    }
    return new URL(location)
  }

  const service: TestAccountService = {
    base,
    env,
    db,
    offline,
    requests,
    get inFlight() {
      return inFlight
    },
    async fetch(input, init) {
      inFlight++
      try {
        const req = new Request(input, init)
        const origin = options.origin ?? (globalThis as { location?: { origin?: string } }).location?.origin
        if (origin && !req.headers.has("Origin")) req.headers.set("Origin", origin)
        const path = new URL(req.url).pathname
        requests.push({ method: req.method, path })
        if (offline.has("*") || offline.has(path)) throw new TypeError("Failed to fetch")
        return await handle(req)
      } finally {
        inFlight--
      }
    },
    handle,
    submitAuthorize,
    register(authorizeUrl, username, password = DEFAULT_PASSWORD) {
      return submitAuthorize(authorizeUrl, { action: "register", username, password, confirm: password })
    },
    signIn(authorizeUrl, username, password = DEFAULT_PASSWORD) {
      return submitAuthorize(authorizeUrl, { action: "login", username, password })
    },
    async issueToken(app, username, redirectUri) {
      const appOrigin = new URL(redirectUri ?? appEntry(options.apps, app).origins[0]!).origin
      const target = redirectUri ?? `${appOrigin}/`
      const verifier = randomToken(32)
      const authorize = `${base}/authorize?${new URLSearchParams({
        app,
        redirect_uri: target,
        state: randomToken(16),
        code_challenge: await pkceChallenge(verifier),
        code_challenge_method: "S256",
      })}`
      const back = await service.register(authorize, username)
      const code = new URLSearchParams(back.hash.slice(1)).get("acct_code")!
      const res = await handle(
        new Request(`${base}/v1/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: appOrigin },
          body: JSON.stringify({ app, code, code_verifier: verifier, redirect_uri: target }),
        }),
      )
      if (!res.ok) throw new Error(`token exchange failed (${res.status})`)
      const session = (await res.json()) as { token: string; user: PublicUser }
      return { token: session.token, user: session.user, back }
    },
    async serverDone(app, username) {
      const r = await db
        .prepare(
          `SELECT p.item_key FROM progress p JOIN users u ON u.id = p.user_id
           WHERE u.username_lower = ? AND p.app = ? ORDER BY p.item_key`,
        )
        .bind(username.toLowerCase(), app)
        .all<{ item_key: string }>()
      return r.results.map((x) => x.item_key)
    },
    close,
  }
  return service
}

function appEntry(apps: Record<string, AppEntry>, app: string): AppEntry {
  const entry = apps[app]
  if (!entry || entry.origins.length === 0) throw new Error(`app "${app}" is not registered in this test service`)
  return entry
}

/** An in-memory Storage, for tests outside a browser environment (or to start each test empty). */
export function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
  }
}
