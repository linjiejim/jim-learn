/*
 * The account center's addresses and its /v1 site API (account/README.md has the protocol). No UI words here:
 * errors carry the status and the server's message, and each site decides what to tell the learner.
 */

export interface PublicUser {
  id: string
  username: string | null
  createdAt: number
}

/** What is done, by progress key: when it was done (ms). */
export type DoneMap = Record<string, number>

/** Per key: when it was done, or null to clear it. */
export type ProgressChanges = Record<string, number | null>

export interface ProgressPayload {
  done: DoneMap
  updatedAt: number
}

export interface SessionResponse {
  token: string
  user: PublicUser
  progress: ProgressPayload
}

export interface MeResponse {
  user: PublicUser
  app: string
  progress: ProgressPayload
}

/**
 * A failed call. `status` is the HTTP status, or 0 when there was no answer at all (the account center is
 * unreachable, or none is configured). `serverMessage` is the account center's own `error` text, when it sent one.
 */
export class AccountError extends Error {
  readonly status: number
  readonly serverMessage: string | null
  constructor(status: number, serverMessage: string | null, message?: string) {
    super(message ?? serverMessage ?? (status === 0 ? "account center unreachable" : `request failed (${status})`))
    this.name = "AccountError"
    this.status = status
    this.serverMessage = serverMessage
  }
}

/** Trims a configured base address and drops trailing slashes; "" when none is configured. */
export function normalizeBase(raw: string | null | undefined): string {
  return (raw ?? "").trim().replace(/\/+$/, "")
}

export interface AccountApiOptions {
  /** e.g. "https://account.jimlin.me" */
  base: string
  /** This site's app id in the account center's registry. */
  app: string
  /** Defaults to the global fetch, looked up on every call (so tests can stub it). */
  fetch?: typeof fetch
}

export type AccountApi = ReturnType<typeof createAccountApi>

export function createAccountApi(options: AccountApiOptions) {
  const base = normalizeBase(options.base)
  const { app } = options

  async function request<T>(path: string, opts: { method?: string; token?: string; body?: unknown } = {}): Promise<T> {
    if (!base) throw new AccountError(0, null, "no account center configured")
    const headers: Record<string, string> = {}
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`
    if (opts.body !== undefined) headers["Content-Type"] = "application/json"

    let res: Response
    try {
      const doFetch = options.fetch ?? globalThis.fetch
      res = await doFetch(`${base}${path}`, {
        method: opts.method ?? "GET",
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      })
    } catch {
      throw new AccountError(0, null)
    }

    let data: unknown = null
    try {
      data = await res.json()
    } catch {
      data = null
    }
    if (!res.ok) {
      const error = data && typeof data === "object" && "error" in data ? (data as { error: unknown }).error : null
      throw new AccountError(res.status, typeof error === "string" ? error : null)
    }
    return data as T
  }

  return {
    base,
    app,
    /** Where to send the visitor to sign in; it comes back to redirectUri with #acct_code and #acct_state. */
    authorizeUrl(params: { redirectUri: string; state: string; codeChallenge: string }): string {
      const q = new URLSearchParams({
        app,
        redirect_uri: params.redirectUri,
        state: params.state,
        code_challenge: params.codeChallenge,
        code_challenge_method: "S256",
      })
      return `${base}/authorize?${q.toString()}`
    },
    /** The account center's home page: username, password, signing out everywhere. */
    accountCenterUrl(): string {
      return `${base}/`
    },
    /** Signs the account center out too, then returns to returnTo. */
    logoutUrl(returnTo: string): string {
      return `${base}/logout?${new URLSearchParams({ app, return_to: returnTo }).toString()}`
    },
    exchangeCode(code: string, verifier: string, redirectUri: string): Promise<SessionResponse> {
      return request<SessionResponse>("/v1/token", {
        method: "POST",
        body: { app, code, code_verifier: verifier, redirect_uri: redirectUri },
      })
    },
    me(token: string): Promise<MeResponse> {
      return request<MeResponse>("/v1/me", { token })
    },
    logout(token: string): Promise<{ ok: boolean }> {
      return request<{ ok: boolean }>("/v1/logout", { method: "POST", token })
    },
    mergeProgress(token: string, done: DoneMap): Promise<ProgressPayload> {
      return request<ProgressPayload>("/v1/progress/merge", { method: "POST", token, body: { done } })
    },
    patchProgress(token: string, changes: ProgressChanges): Promise<ProgressPayload> {
      return request<ProgressPayload>("/v1/progress", { method: "PATCH", token, body: { changes } })
    },
  }
}
