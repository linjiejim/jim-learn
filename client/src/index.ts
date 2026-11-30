/*
 * jim-learn: the client side of Jim's shared account center (account.jimlin.me), for every course in the series.
 * No framework, no UI words, no i18n: each course keeps its own UI, copy and progress model, and plugs them in.
 * See README.md → 接入一个新站点.
 */
export {
  createAccountClient,
  parseReturnHash,
  storageKeys,
  PENDING_LOGIN_TTL_MS,
  type AccountClient,
  type AccountClientOptions,
  type AccountNotice,
  type AccountState,
  type AccountStatus,
  type ProgressAdapter,
  type SyncState,
} from "./client.ts"
export {
  AccountError,
  createAccountApi,
  normalizeBase,
  type AccountApi,
  type AccountApiOptions,
  type DoneMap,
  type MeResponse,
  type ProgressChanges,
  type ProgressPayload,
  type PublicUser,
  type SessionResponse,
} from "./api.ts"
export { pkceChallenge, randomUrlSafe } from "./pkce.ts"
