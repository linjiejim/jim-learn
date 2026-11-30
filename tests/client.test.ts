// @vitest-environment jsdom
/**
 * The client core (client/) against the real account service (testing/, in-memory SQLite): the two promises
 * every site relies on (no account center configured: nothing runs; account center unreachable: the site keeps
 * working locally), the sign-in round trip, merging a guest's progress, the upload queue, signing out.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  createAccountClient,
  storageKeys,
  type AccountClient,
  type AccountNotice,
  type DoneMap,
  type ProgressAdapter,
} from "../client/src/index.ts"
import { createTestAccountService, type TestAccountService } from "../testing/index.ts"

const APP = "demo"
const KEYS = storageKeys(APP)

/** A site's progress: a map on this device, and the learner's clicks reported through onChange. */
function memoryProgress(initial: DoneMap = {}) {
  let done: DoneMap = { ...initial }
  const listeners = new Set<(key: string, value: number | null) => void>()
  const adapter: ProgressAdapter & { set(key: string, isDone: boolean): void; keys(): string[]; subscribed(): number } = {
    read: () => ({ ...done }),
    replace(next) {
      done = { ...next }
    },
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(key, isDone) {
      const value = isDone ? Date.now() : null
      if (value === null) delete done[key]
      else done[key] = value
      listeners.forEach((l) => l(key, value))
    },
    keys: () => Object.keys(done).sort(),
    subscribed: () => listeners.size,
  }
  return adapter
}

let svc: TestAccountService
let progress: ReturnType<typeof memoryProgress>
let client: AccountClient | null = null
let notices: AccountNotice[]
let navigations: string[]

function makeClient(...args: [base?: string | null]) {
  const base = args.length > 0 ? args[0] : svc.base
  client?.dispose()
  client = createAccountClient({
    base,
    app: APP,
    storagePrefix: APP,
    progress,
    onNotice: (n) => notices.push(n),
    navigate: (url) => navigations.push(url),
  })
  return client
}

/** The browser coming back to a URL: same storage and progress, a fresh page (and client). */
async function loadPage(url: URL | string = "/lesson") {
  const u = new URL(url, window.location.origin)
  window.history.replaceState(null, "", `${u.pathname}${u.search}${u.hash}`)
  const c = makeClient()
  await c.init()
  return c
}

const lastNotice = () => notices.at(-1)

async function signInFresh(username: string) {
  const c = makeClient()
  await c.init()
  await c.startLogin()
  const back = await svc.register(navigations.at(-1)!, username)
  return loadPage(back)
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  window.history.replaceState(null, "", "/lesson")
  svc = createTestAccountService({ apps: { [APP]: { name: "Demo", origins: [window.location.origin] } } })
  vi.stubGlobal("fetch", vi.fn(svc.fetch))
  progress = memoryProgress()
  notices = []
  navigations = []
})

afterEach(async () => {
  await vi.waitFor(() => expect(svc.inFlight).toBe(0))
  client?.dispose()
  client = null
  vi.unstubAllGlobals()
  svc.close()
})

describe("no account center configured", () => {
  it("runs nothing: no request, no storage, no listener, and the site's progress is left alone", async () => {
    const touched: string[] = []
    const spy = (name: string) =>
      new Proxy(
        {},
        {
          get(_t, prop) {
            touched.push(`${name}.${String(prop)}`)
            throw new Error(`${name} must not be touched`)
          },
        },
      )
    vi.stubGlobal("localStorage", spy("localStorage"))
    vi.stubGlobal("sessionStorage", spy("sessionStorage"))
    const addListener = vi.spyOn(window, "addEventListener")
    progress = memoryProgress({ "basics/ohms-law": 1 })
    const read = vi.spyOn(progress, "read")
    const onChange = vi.spyOn(progress, "onChange")
    window.history.replaceState(null, "", "/lesson#acct_code=abc&acct_state=def")

    for (const base of [null, undefined, "", "   "]) {
      const c = makeClient(base as string | null)
      expect(c.enabled).toBe(false)
      const states: string[] = []
      c.subscribe(() => states.push(c.getState().status))
      await c.init()
      await c.startLogin()
      await c.syncNow()
      await c.signOut()
      progress.set("basics/power", true)
      expect(c.getState()).toEqual({ status: "disabled", user: null, syncState: "idle" })
      expect(states).toEqual([])
    }

    expect(fetch).not.toHaveBeenCalled()
    expect(touched).toEqual([])
    expect(addListener).not.toHaveBeenCalled()
    expect(read).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(navigations).toEqual([])
    expect(notices).toEqual([])
    // even a return hash is none of its business
    expect(window.location.hash).toBe("#acct_code=abc&acct_state=def")
    expect(progress.keys()).toEqual(["basics/ohms-law", "basics/power"])
  })
})

describe("account center unreachable", () => {
  it("restores a signed-in visit as offline, keeps progress, queues changes and sends them once it answers", async () => {
    const { token, user } = await svc.issueToken(APP, "commuter")
    localStorage.setItem(KEYS.token, token)
    localStorage.setItem(KEYS.user, JSON.stringify(user))
    localStorage.setItem(KEYS.progressOwner, user.id)
    progress = memoryProgress({ "a/one": 1000 })

    svc.offline.add("*")
    const c = await loadPage()
    expect(c.getState()).toMatchObject({ status: "authenticated", syncState: "offline", user: { username: "commuter" } })
    expect(progress.keys()).toEqual(["a/one"])

    // still works here; the change waits in the queue
    progress.set("a/two", true)
    await vi.waitFor(() => expect(c.getState().syncState).toBe("offline"))
    expect(progress.keys()).toEqual(["a/one", "a/two"])
    expect(Object.keys(JSON.parse(localStorage.getItem(KEYS.progressPending)!))).toEqual(["a/two"])

    // back online
    svc.offline.clear()
    window.dispatchEvent(new Event("online"))
    await vi.waitFor(() => expect(c.getState().syncState).toBe("synced"))
    expect(await svc.serverDone(APP, "commuter")).toEqual(["a/two"])
    expect(localStorage.getItem(KEYS.progressPending)).toBeNull()
  })

  it("sends the queue when the connection comes back while the failed upload is still settling", async () => {
    const c = await signInFresh("flapping")
    svc.offline.add("*")
    progress.set("a/one", true)
    // the request has failed but the flush hasn't finished; the connection is already back
    svc.offline.clear()
    window.dispatchEvent(new Event("online"))
    await vi.waitFor(() => expect(c.getState().syncState).toBe("synced"))
    expect(await svc.serverDone(APP, "flapping")).toEqual(["a/one"])
    expect(localStorage.getItem(KEYS.progressPending)).toBeNull()
  })

  it("stays a guest, offline, when a stored session can't be checked and no user is cached", async () => {
    localStorage.setItem(KEYS.token, "some-token")
    svc.offline.add("*")
    const c = await loadPage()
    expect(c.getState()).toEqual({ status: "guest", user: null, syncState: "offline" })
    // the session isn't thrown away for a dropped connection
    expect(localStorage.getItem(KEYS.token)).toBe("some-token")
  })

  it("fails a sign-in quietly when the code can't be exchanged, with progress intact", async () => {
    progress = memoryProgress({ "a/one": 1000 })
    const c = makeClient()
    await c.init()
    await c.startLogin()
    const back = await svc.register(navigations[0]!, "unlucky")

    svc.offline.add("/v1/token")
    const after = await loadPage(back)
    expect(after.getState()).toEqual({ status: "guest", user: null, syncState: "idle" })
    const notice = lastNotice()
    expect(notice?.type).toBe("sign-in-failed")
    expect(notice?.type === "sign-in-failed" && notice.error.status).toBe(0)
    expect(window.location.hash).toBe("")
    expect(progress.keys()).toEqual(["a/one"])
  })

  it("keeps guest progress when the first merge fails, and uploads it on the next load", async () => {
    progress = memoryProgress({ "a/one": 1000, "a/two": 2000 })
    const c = makeClient()
    await c.init()
    await c.startLogin()
    const back = await svc.register(navigations[0]!, "flaky_net")

    svc.offline.add("/v1/progress/merge")
    const signedIn = await loadPage(back)
    expect(lastNotice()).toEqual({ type: "signed-in", synced: false })
    expect(signedIn.getState()).toMatchObject({ status: "authenticated", syncState: "offline" })
    expect(await svc.serverDone(APP, "flaky_net")).toEqual([])
    expect(progress.keys()).toEqual(["a/one", "a/two"])

    // next visit: the queued lessons go up instead of being overwritten by the empty server copy
    svc.offline.clear()
    const next = await loadPage("/lesson")
    await vi.waitFor(() => expect(next.getState().syncState).toBe("synced"))
    expect(await svc.serverDone(APP, "flaky_net")).toEqual(["a/one", "a/two"])
    expect(progress.keys()).toEqual(["a/one", "a/two"])
    expect(localStorage.getItem(KEYS.progressPending)).toBeNull()
  })

  it("signs out here only, without leaving the page, when the account center can't be reached", async () => {
    const c = await signInFresh("leaving_offline")
    svc.offline.add("*")
    navigations.length = 0
    await c.signOut()
    expect(c.getState()).toEqual({ status: "guest", user: null, syncState: "idle" })
    expect(navigations).toEqual([])
    expect(lastNotice()).toEqual({ type: "signed-out-offline" })
    expect(localStorage.getItem(KEYS.token)).toBeNull()
  })

  it("reports a failed syncNow and stays signed in", async () => {
    const c = await signInFresh("manual_sync")
    svc.offline.add("*")
    await c.syncNow()
    expect(lastNotice()).toEqual({ type: "sync-failed" })
    expect(c.getState()).toMatchObject({ status: "authenticated", syncState: "offline" })
  })
})

describe("signing in and syncing", () => {
  it("goes to the account center with PKCE, comes back, merges this device's guest progress", async () => {
    progress = memoryProgress({ "a/guest": 1000 })
    window.history.replaceState(null, "", "/lesson?tab=2")
    const c = makeClient()
    await c.init()
    expect(c.getState().status).toBe("guest")
    await c.startLogin()

    const authorize = new URL(navigations[0]!)
    expect(`${authorize.origin}${authorize.pathname}`).toBe(`${svc.base}/authorize`)
    expect(authorize.searchParams.get("app")).toBe(APP)
    expect(authorize.searchParams.get("redirect_uri")).toBe(`${window.location.origin}/lesson?tab=2`)
    expect(authorize.searchParams.get("code_challenge_method")).toBe("S256")
    expect(authorize.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/)

    const back = await svc.register(navigations[0]!, "alice")
    const signedIn = await loadPage(back)
    expect(lastNotice()).toEqual({ type: "signed-in", synced: true })
    expect(signedIn.getState()).toMatchObject({ status: "authenticated", syncState: "synced", user: { username: "alice" } })
    expect(window.location.hash).toBe("")
    expect(window.location.search).toBe("?tab=2")
    expect(await svc.serverDone(APP, "alice")).toEqual(["a/guest"])
    expect(localStorage.getItem(KEYS.progressOwner)).toBe(signedIn.getState().user!.id)
    // the code is used up
    expect(sessionStorage.getItem(KEYS.pendingLogin)).toBeNull()
  })

  it("drops a return code this tab did not ask for", async () => {
    const { back } = await svc.issueToken(APP, "attacker")
    const exchanges = () => svc.requests.filter((r) => r.path === "/v1/token").length

    const c = await loadPage(back)
    expect(lastNotice()).toEqual({ type: "link-expired" })
    expect(c.getState().status).toBe("guest")
    expect(window.location.hash).toBe("")

    // the same with a sign-in pending in this tab but a different state
    await c.startLogin()
    await loadPage(back)
    expect(lastNotice()).toEqual({ type: "link-expired" })
    expect(exchanges()).toBe(0)
    expect(localStorage.getItem(KEYS.token)).toBeNull()
  })

  it("leaves a page's own anchors alone", async () => {
    window.history.replaceState(null, "", "/lesson#section-ohm")
    const c = makeClient()
    await c.init()
    expect(c.getState().status).toBe("guest")
    expect(window.location.hash).toBe("#section-ohm")
  })

  it("does not upload someone else's progress left on this browser", async () => {
    progress = memoryProgress({ "a/theirs": 1000 })
    localStorage.setItem(KEYS.progressOwner, "someone-else")
    const c = await signInFresh("newcomer")
    expect(c.getState().status).toBe("authenticated")
    expect(await svc.serverDone(APP, "newcomer")).toEqual([])
    // the account's (empty) copy replaces it
    expect(progress.keys()).toEqual([])
  })

  it("sends one update at a time and ends with the server matching the last click", async () => {
    let patches = 0
    let maxPatches = 0
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method !== "PATCH") return svc.fetch(input, init)
        maxPatches = Math.max(maxPatches, ++patches)
        try {
          await new Promise((r) => setTimeout(r, 30))
          return await svc.fetch(input, init)
        } finally {
          patches--
        }
      }),
    )
    const c = await signInFresh("fast_clicker")
    for (let i = 0; i < 5; i++) {
      progress.set("a/one", i % 2 === 0)
      await new Promise((r) => setTimeout(r, 10))
    }
    await vi.waitFor(() => expect(localStorage.getItem(KEYS.progressPending)).toBeNull(), { timeout: 2000 })
    await vi.waitFor(() => expect(c.getState().syncState).toBe("synced"))
    expect(maxPatches).toBe(1)
    expect(await svc.serverDone(APP, "fast_clicker")).toEqual(["a/one"])
    expect(progress.keys()).toEqual(["a/one"])
  })

  it("syncNow takes the account's copy, with what another device added", async () => {
    const c = await signInFresh("two_devices")
    // the same account finishes something on another device
    const r = await svc.handle(
      new Request(`${svc.base}/v1/progress`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${localStorage.getItem(KEYS.token)}`,
          "Content-Type": "application/json",
          Origin: window.location.origin,
        },
        body: JSON.stringify({ changes: { "a/elsewhere": 5000 } }),
      }),
    )
    expect(r.status).toBe(200)
    await c.syncNow()
    expect(lastNotice()).toEqual({ type: "synced" })
    expect(progress.keys()).toEqual(["a/elsewhere"])
    expect(c.getState().syncState).toBe("synced")
  })

  it("ends a session the server no longer knows, keeping progress here", async () => {
    const c = await signInFresh("expiring")
    // signed out everywhere, e.g. after a password change on another device
    await svc.handle(
      new Request(`${svc.base}/v1/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${localStorage.getItem(KEYS.token)}`, Origin: window.location.origin },
      }),
    )
    progress.set("a/late", true)
    await vi.waitFor(() => expect(c.getState().status).toBe("guest"))
    expect(lastNotice()).toEqual({ type: "session-expired", during: "sync" })
    expect(progress.keys()).toEqual(["a/late"])
    expect(localStorage.getItem(KEYS.token)).toBeNull()
    expect(localStorage.getItem(KEYS.progressPending)).toBeNull()
  })

  it("signs out here and passes through the account center to sign out there too", async () => {
    const c = await signInFresh("leaving")
    const token = localStorage.getItem(KEYS.token)!
    navigations.length = 0
    await c.signOut()
    const out = new URL(navigations[0]!)
    expect(`${out.origin}${out.pathname}`).toBe(`${svc.base}/logout`)
    expect(out.searchParams.get("app")).toBe(APP)
    expect(out.searchParams.get("return_to")).toBe(window.location.href)
    expect(localStorage.getItem(KEYS.token)).toBeNull()
    const me = await svc.handle(new Request(`${svc.base}/v1/me`, { headers: { Authorization: `Bearer ${token}` } }))
    expect(me.status).toBe(401)
  })

  it("tells the site when sessionStorage is blocked instead of leaving", async () => {
    const c = makeClient()
    await c.init()
    vi.stubGlobal("sessionStorage", {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("blocked", "SecurityError")
      },
      removeItem: () => {},
    })
    await c.startLogin()
    expect(navigations).toEqual([])
    expect(lastNotice()).toEqual({ type: "storage-blocked" })
  })
})
