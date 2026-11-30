import {
  AccountError,
  createAccountApi,
  normalizeBase,
  type DoneMap,
  type ProgressChanges,
  type ProgressPayload,
  type PublicUser,
} from "./api.ts"
import { pkceChallenge, randomUrlSafe } from "./pkce.ts"

/*
 * Optional sign-in through the shared account center, and progress sync for one site. Framework-free: a site
 * wraps it in its own store or hook, shows its own words for each notice, and maps its own progress model to
 * the account's `done: { key: when }` through a ProgressAdapter.
 *
 * Two promises every site relies on:
 * - No account center configured (`base` empty): nothing runs. No storage is read or written, no request is
 *   made, no listener is attached; the state stays "disabled" and the site is purely local.
 * - Account center unreachable: nothing fails. Progress stays and keeps working on this device; changes made
 *   while signed in wait in a queue and go up once the account center answers again.
 *
 * Signing in leaves the page for the account center and comes back with #acct_code (startLogin, init).
 */

export type AccountStatus = "disabled" | "loading" | "guest" | "authenticated"
export type SyncState = "idle" | "syncing" | "synced" | "offline"

export interface AccountState {
  status: AccountStatus
  user: PublicUser | null
  syncState: SyncState
}

/** The site's progress, as the account keeps it. */
export interface ProgressAdapter {
  /** What is done on this device, by account key. */
  read(): DoneMap
  /** Makes the account's copy what is done on this device. Must not report it back through onChange: it didn't happen here. */
  replace(done: DoneMap): void
  /** Calls back when the learner finishes (value: when) or un-finishes (null) something here. Returns an unsubscribe. */
  onChange(listener: (key: string, value: number | null) => void): () => void
}

/** Something the learner may want to hear about; the site picks the words (or stays quiet). */
export type AccountNotice =
  /** startLogin: the browser refuses sessionStorage, so the round trip can't be checked. */
  | { type: "storage-blocked" }
  /** Back from the account center and signed in; synced is false when this device's progress is still queued. */
  | { type: "signed-in"; synced: boolean }
  /** A return code this tab didn't ask for (or an old one) was dropped. */
  | { type: "link-expired" }
  /** The code exchange failed; error.status 0 means the account center couldn't be reached. */
  | { type: "sign-in-failed"; error: AccountError }
  /** The session ended on the server. during: "sync" for a background upload, "sync-now" for syncNow(). */
  | { type: "session-expired"; during: "sync" | "sync-now" }
  /** syncNow() finished. */
  | { type: "synced" }
  /** syncNow() couldn't reach the account center. */
  | { type: "sync-failed" }
  /** signOut() couldn't reach the account center: signed out here only. */
  | { type: "signed-out-offline" }

export interface AccountClientOptions {
  /** The account center, e.g. "https://account.jimlin.me". Empty or missing: sign-in is off and nothing runs. */
  base: string | null | undefined
  /** This site's app id in the account center's registry. */
  app: string
  /** Storage keys are `${storagePrefix}:token` and so on (see storageKeys), so sites on one origin never mix. */
  storagePrefix: string
  progress: ProgressAdapter
  onNotice?: (notice: AccountNotice) => void
  /** Full-page navigation to the account center. Default: location.assign. */
  navigate?: (url: string) => void
  /** Default: the global fetch, looked up on every call. */
  fetch?: typeof fetch
}

export interface AccountClient {
  /** False when no account center is configured. */
  readonly enabled: boolean
  getState(): AccountState
  /** Called after every state change. Returns an unsubscribe. */
  subscribe(listener: () => void): () => void
  /** Once per page: finish a sign-in coming back from the account center, or restore the session. */
  init(): Promise<void>
  /** Leaves for the account center; it sends the visitor back to this page with a one-time code. */
  startLogin(): Promise<void>
  /** Uploads what is queued, then takes the account's copy. */
  syncNow(): Promise<void>
  /**
   * Signs out here, then passes through the account center so it doesn't stay signed in behind us (on a shared
   * computer the next person would otherwise get "continue as …"). Offline, only this site signs out.
   */
  signOut(): Promise<void>
  /** The account center's home page (password, sign out everywhere). */
  accountCenterUrl(): string
  /** Detaches listeners and ignores late results. A page never needs it; tests that rebuild the client do. */
  dispose(): void
}

/** How long a sign-in started in this tab may take on the account center. */
export const PENDING_LOGIN_TTL_MS = 1000 * 60 * 15

/** Where the client keeps things. pendingLogin is in sessionStorage (this tab only), the rest in localStorage. */
export function storageKeys(prefix: string) {
  return {
    token: `${prefix}:token`,
    user: `${prefix}:user`,
    pendingLogin: `${prefix}:pending-login`,
    /** Whose progress this browser holds: an account id once synced; missing for a guest's. */
    progressOwner: `${prefix}:progress-owner`,
    /** Changes made while signed in that the account center hasn't confirmed yet. */
    progressPending: `${prefix}:progress-pending`,
  }
}

interface PendingLogin {
  state: string
  verifier: string
  redirectUri: string
  createdAt: number
}

type StorageName = "localStorage" | "sessionStorage"

/** Storage that may be missing or blocked (even reading the property can throw): every miss is null. */
function store(name: StorageName) {
  const get = (): Storage | null => {
    try {
      return globalThis[name] ?? null
    } catch {
      return null
    }
  }
  return {
    get(key: string): string | null {
      try {
        return get()?.getItem(key) ?? null
      } catch {
        return null
      }
    },
    /** False when the browser refused. */
    set(key: string, value: string | null): boolean {
      try {
        const s = get()
        if (!s) return false
        if (value === null) s.removeItem(key)
        else s.setItem(key, value)
        return true
      } catch {
        return false
      }
    },
  }
}

function parseObject<T>(raw: string | null): T | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as T) : null
  } catch {
    return null
  }
}

/** Only the account center's return hash; a page's own anchors (#section) stay untouched. */
export function parseReturnHash(hash: string): { code: string; state: string } | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash
  if (!raw.includes("acct_code=")) return null
  const params = new URLSearchParams(raw)
  const code = params.get("acct_code")
  const returnedState = params.get("acct_state")
  return code && returnedState ? { code, state: returnedState } : null
}

export function createAccountClient(options: AccountClientOptions): AccountClient {
  const base = normalizeBase(options.base)
  const enabled = base.length > 0
  const api = createAccountApi({ base, app: options.app, fetch: options.fetch })
  const keys = storageKeys(options.storagePrefix)
  const local = store("localStorage")
  const session = store("sessionStorage")
  const progress = options.progress

  let state: AccountState = { status: enabled ? "loading" : "disabled", user: null, syncState: "idle" }
  const listeners = new Set<() => void>()
  let initPromise: Promise<void> | null = null
  let flushPromise: Promise<boolean> | null = null
  /** The connection came back while a flush was running: run one more when it ends. */
  let flushAgain = false
  let teardown: (() => void) | null = null
  let disposed = false

  function emit(patch: Partial<AccountState>) {
    if (disposed) return
    state = { ...state, ...patch }
    listeners.forEach((l) => l())
  }

  function notify(notice: AccountNotice) {
    if (!disposed) options.onNotice?.(notice)
  }

  function navigate(url: string) {
    if (options.navigate) options.navigate(url)
    else window.location.assign(url)
  }

  // ---------------------------------------------------------------- what this browser holds

  const readToken = () => local.get(keys.token)

  function writeSession(token: string | null, user: PublicUser | null) {
    local.set(keys.token, token)
    local.set(keys.user, user ? JSON.stringify(user) : null)
  }

  const readCachedUser = () => parseObject<PublicUser>(local.get(keys.user))
  const readOwner = () => local.get(keys.progressOwner)
  const readPending = () => parseObject<ProgressChanges>(local.get(keys.progressPending)) ?? {}

  function writePending(changes: ProgressChanges) {
    local.set(keys.progressPending, Object.keys(changes).length === 0 ? null : JSON.stringify(changes))
  }

  /** The account's copy becomes what is done here, and this browser's progress becomes that account's. */
  function replaceLocal(done: DoneMap, owner: string) {
    local.set(keys.progressOwner, owner)
    progress.replace({ ...done })
  }

  function forgetSession() {
    writeSession(null, null)
    writePending({})
  }

  /** Reads and forgets the sign-in this tab started; a code is only ever exchanged once. */
  function takePendingLogin(): PendingLogin | null {
    const p = parseObject<PendingLogin>(session.get(keys.pendingLogin))
    session.set(keys.pendingLogin, null)
    return p && Date.now() - p.createdAt < PENDING_LOGIN_TTL_MS ? p : null
  }

  // ---------------------------------------------------------------- signing in and syncing

  /** Returns false when local progress could not be merged yet and is queued for the next flush. */
  async function applySignedIn(token: string, user: PublicUser, serverProgress: ProgressPayload): Promise<boolean> {
    const previous = readToken()
    if (previous && previous !== token) void api.logout(previous).catch(() => {})
    writeSession(token, user)
    const localDone = progress.read()
    const owner = readOwner()
    // Progress made as a guest, or by this same account, goes up; someone else's left on this browser doesn't.
    const shouldMergeLocal =
      Object.keys(localDone).length > 0 && (owner === null || owner === "guest" || owner === user.id)

    let finalProgress = serverProgress
    const unsynced: ProgressChanges = {}
    if (shouldMergeLocal) {
      try {
        finalProgress = await api.mergeProgress(token, localDone)
      } catch {
        // Keep the union locally and queue what the server lacks. Without the queue the next
        // /v1/me would replace local progress with the server's and the lessons would be gone.
        for (const [k, v] of Object.entries(localDone)) {
          if (!(k in serverProgress.done)) unsynced[k] = v
        }
        finalProgress = { done: { ...serverProgress.done, ...localDone }, updatedAt: Date.now() }
      }
    }
    writePending(unsynced)
    replaceLocal(finalProgress.done, user.id)
    const synced = Object.keys(unsynced).length === 0
    emit({ status: "authenticated", user, syncState: synced ? "synced" : "offline" })
    return synced
  }

  /** One flush at a time: callers during a flush share it, and its loop picks up changes made meanwhile. */
  function flushPending(): Promise<boolean> {
    flushPromise ??= runFlush().finally(() => {
      flushPromise = null
      if (flushAgain) {
        flushAgain = false
        void flushPending()
      }
    })
    return flushPromise
  }

  async function runFlush(): Promise<boolean> {
    const token = readToken()
    if (!token || state.status !== "authenticated") return false
    try {
      for (;;) {
        const pending = readPending()
        const keysSent = Object.keys(pending)
        if (keysSent.length === 0) return true

        emit({ syncState: "syncing" })
        const res = await api.patchProgress(token, pending)
        // Signed out or switched account while the request was in flight: its result is not ours to apply.
        if (readToken() !== token) return false

        // Remove only the keys whose values didn't change again while the request was in flight.
        const latest = readPending()
        for (const k of keysSent) {
          if (latest[k] === pending[k]) delete latest[k]
        }
        writePending(latest)
        if (Object.keys(latest).length === 0) {
          if (state.user) replaceLocal(res.done, state.user.id)
          emit({ syncState: "synced" })
          return true
        }
      }
    } catch (err) {
      if (readToken() !== token) return false
      if (err instanceof AccountError && err.status === 401) {
        forgetSession()
        emit({ status: "guest", user: null, syncState: "idle" })
        notify({ type: "session-expired", during: "sync" })
        return false
      }
      emit({ syncState: "offline" })
      return false
    }
  }

  function attachRuntimeListeners() {
    if (teardown) return
    const offLocal = progress.onChange((key, value) => {
      if (state.status !== "authenticated" || !readToken()) return
      const pending = readPending()
      pending[key] = value
      writePending(pending)
      void flushPending()
    })
    const onOnline = () => {
      if (state.status !== "authenticated") return
      // A flush still running was likely started offline and is about to fail: go again after it.
      if (flushPromise) flushAgain = true
      void flushPending()
    }
    window.addEventListener("online", onOnline)
    teardown = () => {
      offLocal()
      window.removeEventListener("online", onOnline)
    }
  }

  async function runInit() {
    if (!enabled) return
    attachRuntimeListeners()

    const returned = parseReturnHash(window.location.hash)
    if (returned) {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search)
      const pending = takePendingLogin()
      // A code this tab did not ask for (an old link, or someone else's code planted in a link) is dropped:
      // exchanging it would sign this browser into someone else's account.
      if (!pending || pending.state !== returned.state) {
        notify({ type: "link-expired" })
      } else {
        try {
          const res = await api.exchangeCode(returned.code, pending.verifier, pending.redirectUri)
          notify({ type: "signed-in", synced: await applySignedIn(res.token, res.user, res.progress) })
          return
        } catch (err) {
          notify({ type: "sign-in-failed", error: err instanceof AccountError ? err : new AccountError(0, null, String(err)) })
        }
      }
    }

    const token = readToken()
    if (!token) {
      emit({ status: "guest", user: null, syncState: "idle" })
      return
    }

    const cached = readCachedUser()
    if (cached) emit({ status: "authenticated", user: cached, syncState: "syncing" })

    try {
      const me = await api.me(token)
      writeSession(token, me.user)
      emit({ status: "authenticated", user: me.user, syncState: "syncing" })

      if (Object.keys(readPending()).length > 0 && readOwner() === me.user.id) {
        await flushPending()
      } else {
        replaceLocal(me.progress.done, me.user.id)
        emit({ syncState: "synced" })
      }
    } catch (err) {
      if (err instanceof AccountError && err.status === 401) {
        forgetSession()
        emit({ status: "guest", user: null, syncState: "idle" })
      } else if (cached) {
        emit({ status: "authenticated", user: cached, syncState: "offline" })
      } else {
        emit({ status: "guest", user: null, syncState: "offline" })
      }
    }
  }

  return {
    enabled,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    init() {
      initPromise ??= runInit()
      return initPromise
    },
    async startLogin() {
      if (!enabled) return
      const verifier = randomUrlSafe(32)
      const loginState = randomUrlSafe(24)
      const redirectUri = window.location.origin + window.location.pathname + window.location.search
      const pending: PendingLogin = { state: loginState, verifier, redirectUri, createdAt: Date.now() }
      if (!session.set(keys.pendingLogin, JSON.stringify(pending))) {
        notify({ type: "storage-blocked" })
        return
      }
      navigate(api.authorizeUrl({ redirectUri, state: loginState, codeChallenge: await pkceChallenge(verifier) }))
    },
    async syncNow() {
      if (!enabled) return
      const token = readToken()
      if (!token || state.status !== "authenticated") return
      emit({ syncState: "syncing" })
      try {
        if (Object.keys(readPending()).length > 0 && !(await flushPending())) return
        const me = await api.me(token)
        writeSession(token, me.user)
        replaceLocal(me.progress.done, me.user.id)
        emit({ user: me.user, syncState: "synced" })
        notify({ type: "synced" })
      } catch (err) {
        if (err instanceof AccountError && err.status === 401) {
          forgetSession()
          emit({ status: "guest", user: null, syncState: "idle" })
          notify({ type: "session-expired", during: "sync-now" })
        } else {
          emit({ syncState: "offline" })
          notify({ type: "sync-failed" })
        }
      }
    },
    async signOut() {
      if (!enabled) return
      const token = readToken()
      forgetSession()
      emit({ status: "guest", user: null, syncState: "idle" })
      let reachable = false
      if (token) {
        try {
          await api.logout(token)
          reachable = true
        } catch (err) {
          reachable = err instanceof AccountError && err.status !== 0
        }
      }
      if (reachable) navigate(api.logoutUrl(window.location.href))
      else notify({ type: "signed-out-offline" })
    },
    accountCenterUrl: () => api.accountCenterUrl(),
    dispose() {
      teardown?.()
      teardown = null
      disposed = true
      listeners.clear()
    },
  }
}
