import * as React from "react"
import type { AccountClient, AccountNotice, AccountState, PublicUser } from "../../../client/src/index.ts"
import { notify } from "../ui/toast.tsx"
import type { ProgressStore } from "../progress.ts"
import type { KitText } from "../text.ts"

/*
 * Optional sign-in through Jim's shared account center, and progress sync for one course. The sign-in round trip,
 * the session, merging and the upload queue are jim-learn's client core; this gives it the course's progress and
 * words, and keeps the account dialog's open state. Storage keys are `<storageKey>:token` and so on.
 *
 * Without an account center address (VITE_ACCOUNT_BASE unset) nothing runs and no sign-in shows: the site is
 * local-only, in development too. `npm run dev:account` starts a local account center and sets it.
 *
 * The client core is imported only when it is first needed, and never without an account center: a course's
 * bundler gives it a chunk of its own, so it isn't part of the code every page needs before it can show. Without
 * an address every method below returns at once, as the client core itself would.
 */

const loadClientCore = () => import("../../../client/src/index.ts")

export type { PublicUser }
export type AuthStatus = AccountState["status"]
export type SyncState = AccountState["syncState"]

export interface AuthState extends AccountState {
  dialog: "none" | "account"
}

export interface AccountStoreOptions {
  /** The account center, e.g. import.meta.env.VITE_ACCOUNT_BASE. Empty: sign-in is off. */
  base?: string
  /** This site's id in the account center's registry (jim-learn's courses.ts). */
  app: string
  storagePrefix: string
  progress: ProgressStore
  /** The account's words in the language of the page that is open (for toasts from outside React). */
  words: () => KitText["account"]
}

export interface AccountStore {
  useAuth(): AuthState
  /** Once per page: finish a sign-in coming back from the account center (#acct_code), or restore the session. */
  initAuth(): Promise<void>
  /** Leaves for the account center; it sends the visitor back to this page with a one-time code. */
  startLogin(): Promise<void>
  syncNow(): Promise<void>
  /** Signs out here and on the account center (offline: here only). */
  signOut(): Promise<void>
  openAccountDialog(): void
  closeAccountDialog(): void
  displayName(user: PublicUser): string
  accountCenterUrl(): string
  isSyncEnabled(): boolean
  /** The account center's address without a trailing slash, "" when there is none: for the kit's own calls to /v1 (the tutor's trial). */
  base(): string
  /** This site's session token while signed in, else null. Sent to the account center only. */
  token(): string | null
  /** Tests point the client at an in-memory account service (pass "" to disable, null to go back). */
  setAccountBaseForTest(url: string | null): void
  /** Tests observe full-page navigations without jsdom trying to perform them. */
  setExternalNavigatorForTest(fn: ((url: string) => void) | null): void
  resetAuthForTest(): void
}

export function createAccountStore(opts: AccountStoreOptions): AccountStore {
  let baseOverride: string | null = null
  const base = () => (baseOverride ?? opts.base ?? "").trim().replace(/\/+$/, "")
  const isSyncEnabled = () => base().length > 0

  const initialState = (): AuthState => ({ status: isSyncEnabled() ? "loading" : "disabled", user: null, syncState: "idle", dialog: "none" })
  let state = initialState()
  let dialog: AuthState["dialog"] = "none"
  let client: AccountClient | null = null
  let clientPromise: Promise<AccountClient> | null = null
  /** Bumped by resetAuthForTest, so a client still loading for an earlier test isn't kept. */
  let generation = 0
  const listeners = new Set<() => void>()

  function publish() {
    if (client) {
      const s = client.getState()
      // the dialog is about a signed-in account: it closes when there is none
      if (s.status !== "authenticated") dialog = "none"
      state = { ...s, dialog }
    } else {
      state = { ...state, dialog }
    }
    listeners.forEach((l) => l())
  }

  function tell(notice: AccountNotice) {
    const t = opts.words()
    switch (notice.type) {
      case "storage-blocked":
        return notify.error(t.storageBlocked)
      case "signed-in":
        return notify.success(notice.synced ? t.signedInSynced : t.signedInPending)
      case "link-expired":
        return notify.error(t.linkExpired)
      case "sign-in-failed":
        // the account center's own error text is Chinese only: say it in this page's language instead
        return notify.error(notice.error.status === 0 ? t.unreachable : t.signInFailed)
      case "session-expired":
        return notify.warning(notice.during === "sync" ? t.expiredSaved : t.expired)
      case "synced":
        return notify.success(t.progressSynced)
      case "sync-failed":
        return notify.error(t.syncFailed)
      case "signed-out-offline":
        return notify.info(t.signedOut)
    }
  }

  let navigateExternal: (url: string) => void = (url) => window.location.assign(url)

  /** Made on first use, so a test can point it at its account service first. Only called with an account center. */
  function account(): Promise<AccountClient> {
    if (!clientPromise) {
      const made = generation
      clientPromise = loadClientCore().then(({ createAccountClient }) => {
        const { progress } = opts
        const c = createAccountClient({
          base: base(),
          app: opts.app,
          storagePrefix: opts.storagePrefix,
          progress: { read: progress.readDoneSnapshot, replace: progress.replaceProgress, onChange: progress.onLocalProgressChange },
          onNotice: tell,
          navigate: (url) => navigateExternal(url),
        })
        if (made !== generation) {
          c.dispose()
          throw new Error("account store was reset while its client loaded")
        }
        c.subscribe(publish)
        client = c
        return c
      })
    }
    return clientPromise
  }

  /** Runs a client method, or nothing without an account center (the client core would do nothing either). */
  const withClient = (run: (c: AccountClient) => Promise<void>) => async () => {
    if (!isSyncEnabled()) return
    await run(await account())
  }

  function subscribe(cb: () => void) {
    listeners.add(cb)
    return () => {
      listeners.delete(cb)
    }
  }
  const getSnapshot = () => state

  return {
    useAuth: () => React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
    initAuth: withClient((c) => c.init()),
    startLogin: withClient((c) => c.startLogin()),
    syncNow: withClient((c) => c.syncNow()),
    signOut: withClient((c) => c.signOut()),
    openAccountDialog() {
      dialog = "account"
      publish()
    },
    closeAccountDialog() {
      dialog = "none"
      publish()
    },
    displayName: (user) => user.username || opts.words().learner,
    accountCenterUrl: () => `${base()}/`,
    isSyncEnabled,
    base,
    token() {
      if (!isSyncEnabled()) return null
      try {
        // where the client core keeps it (client/src/client.ts storageKeys)
        return localStorage.getItem(`${opts.storagePrefix}:token`)
      } catch {
        return null
      }
    },
    setAccountBaseForTest(url) {
      baseOverride = url
    },
    setExternalNavigatorForTest(fn) {
      navigateExternal = fn ?? ((url) => window.location.assign(url))
    },
    resetAuthForTest() {
      generation++
      client?.dispose()
      client = null
      clientPromise = null
      dialog = "none"
      state = initialState()
      listeners.forEach((l) => l())
    },
  }
}
