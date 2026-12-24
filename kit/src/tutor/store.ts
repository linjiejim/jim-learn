import type { Usage } from "./provider.ts"
import type { Quote } from "./types.ts"

/*
 * What the tutor keeps in this browser: the model key (encrypted), which model the reader chose, and the
 * conversations. Its own IndexedDB database, one per course; nothing of it is sent to the account center.
 *
 * The key is encrypted with AES-GCM by a key the browser made and won't hand out (`extractable: false`), so
 * what lies on the disk, in a backup or in a copied profile's database dump is not the key itself. It is not a
 * safe against the page: a script running on this site could ask for the same decryption. Hence the advice
 * where a key is typed: one made for this, that can be deleted at the provider at any time.
 *
 * Without IndexedDB (a private window) or without crypto.subtle (a page over plain http), nothing is written:
 * the key and the conversations last as long as the page, and the settings say so.
 *
 * The same design as Turnery's web assistant (app/src/studio/web-host/assistant-store.ts).
 */

type Table = "settings" | "threads"

/** A database's tables as plain key → value, so tests (and a page that can't keep anything) use a Map. */
export interface Shelf {
  get(table: Table, key: string): Promise<unknown>
  all(table: Table): Promise<unknown[]>
  put(table: Table, key: string, value: unknown): Promise<void>
  remove(table: Table, key: string): Promise<void>
}

export function memoryShelf(): Shelf {
  const tables = { settings: new Map<string, unknown>(), threads: new Map<string, unknown>() }
  return {
    get: async (table, key) => tables[table].get(key),
    all: async (table) => [...tables[table].values()],
    put: async (table, key, value) => void tables[table].set(key, value),
    remove: async (table, key) => void tables[table].delete(key),
  }
}

const asked = <T,>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })

async function indexedDbShelf(name: string): Promise<Shelf> {
  const open = indexedDB.open(name, 1)
  open.onupgradeneeded = () => {
    open.result.createObjectStore("settings")
    open.result.createObjectStore("threads")
  }
  const db = await asked(open)
  const write = (table: Table, act: (s: IDBObjectStore) => void) =>
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(table, "readwrite")
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error ?? new Error("aborted"))
      act(tx.objectStore(table))
    })
  return {
    get: (table, key) => asked(db.transaction(table, "readonly").objectStore(table).get(key)),
    all: (table) => asked(db.transaction(table, "readonly").objectStore(table).getAll()),
    put: (table, key, value) => write(table, (s) => s.put(value, key)),
    remove: (table, key) => write(table, (s) => s.delete(key)),
  }
}

// ------------------------------------------------------------------ what is kept

/** Which model, at which address. Empty fields mean the preset's own. */
export interface ModelChoice {
  preset: string
  model?: string
  baseUrl?: string
}

type Sealed = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer }
type Entry = Omit<ModelChoice, "preset"> & { sealed?: Sealed; tail?: string }
type Models = { current: string | null; models: Record<string, Entry> }

/** The reader's setup without the key: `tail` is its last four characters, to tell keys apart. */
export interface ModelSetup extends ModelChoice {
  hasKey: boolean
  tail?: string
}

export interface TutorMessage {
  id: string
  role: "user" | "assistant"
  text: string
  at: number
  /** user: the passages asked about, and the page the question was asked on (when it went along). */
  quotes?: Quote[]
  page?: { path: string; title: string; section?: string }
  /** assistant: how it ended, and what it used. */
  usage?: Usage
  /** Yuan, estimated from the preset's prices when the turn was made. */
  cost?: number
  model?: string
  /** The reader stopped it. */
  stopped?: boolean
  /** It ran out of room before it finished. */
  cut?: boolean
  /** It failed: the words shown in its place (already without the key). */
  error?: string
  /** Why it failed, so the panel can offer the right way out. */
  errorKind?: string
}

export interface TutorThread {
  id: string
  /** The page the conversation belongs to: a lesson's path, or "" for one started elsewhere. */
  scope: string
  title: string
  createdAt: number
  updatedAt: number
  messages: TutorMessage[]
}

export type ThreadSummary = Pick<TutorThread, "id" | "scope" | "title" | "updatedAt"> & { count: number }

/** Conversations kept; past it the oldest go. */
export const MAX_THREADS = 100

const MODELS = "models"
const WRAP = "wrap"
const THREAD_ID = /^[a-z0-9]{6,32}$/

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

export class TutorStore {
  /** The key and conversations are kept (the key encrypted) between visits; false: they last as long as the page. */
  readonly keeps: boolean
  private readonly shelf: Shelf
  private readonly wrap: CryptoKey | null
  private readonly scope: string
  /** Keys typed where nothing can be kept. */
  private readonly held = new Map<string, string>()

  private constructor(shelf: Shelf, wrap: CryptoKey | null, scope: string) {
    this.shelf = shelf
    this.wrap = wrap
    this.scope = scope
    this.keeps = wrap !== null
  }

  /** `name`: the course's storage key ("ohmwork"). `shelf`: a stand-in for IndexedDB (tests). */
  static async open(name: string, shelf?: Shelf): Promise<TutorStore> {
    try {
      const s = shelf ?? (await indexedDbShelf(`${name}-tutor`))
      if (!globalThis.crypto?.subtle) return new TutorStore(memoryShelf(), null, name)
      return new TutorStore(s, await wrapKey(s), name)
    } catch {
      return new TutorStore(memoryShelf(), null, name)
    }
  }

  // ------------------------------------------------------------------ the model and its key

  private async read(): Promise<Models> {
    const m = (await this.shelf.get("settings", MODELS)) as Partial<Models> | undefined
    return { current: typeof m?.current === "string" ? m.current : null, models: m?.models && typeof m.models === "object" ? m.models : {} }
  }

  /** What is set up, without the key. Null: nothing yet. */
  async setup(): Promise<ModelSetup | null> {
    const { current, models } = await this.read()
    if (!current) return null
    const { sealed, tail, ...rest } = models[current] ?? {}
    const held = this.held.get(current)
    return { preset: current, ...rest, hasKey: Boolean(sealed) || held !== undefined, tail: held ? held.slice(-4) : tail }
  }

  /** Choose a model. `key`: left out, the kept one stays; empty, it is forgotten. */
  async choose(choice: ModelChoice, key?: string) {
    const s = await this.read()
    const { preset, ...rest } = choice
    const entry: Entry = { ...rest, sealed: s.models[preset]?.sealed, tail: s.models[preset]?.tail }
    if (key !== undefined) {
      const k = key.trim()
      delete entry.sealed
      delete entry.tail
      this.held.delete(preset)
      if (k && this.wrap) {
        entry.sealed = await seal(this.wrap, this.scope, preset, k)
        entry.tail = k.slice(-4)
      } else if (k) this.held.set(preset, k)
    }
    await this.shelf.put("settings", MODELS, { current: preset, models: { ...s.models, [preset]: entry } } satisfies Models)
  }

  /** Forget the key and the choice of model. Conversations stay. */
  async forget() {
    this.held.clear()
    await this.shelf.put("settings", MODELS, { current: null, models: {} } satisfies Models)
  }

  /** The chosen model and its key, for the request about to be made. */
  async current(): Promise<{ choice: ModelChoice; key: string | null } | null> {
    const { current, models } = await this.read()
    if (!current) return null
    const { sealed, tail: _tail, ...rest } = models[current] ?? {}
    let key = this.held.get(current) ?? null
    // Sealed under another key (the browser dropped part of its storage): as if there were none.
    if (!key && sealed && this.wrap) key = await unseal(this.wrap, this.scope, current, sealed).catch(() => null)
    return { choice: { preset: current, ...rest }, key }
  }

  // ------------------------------------------------------------------ small choices

  async flag(name: string): Promise<boolean> {
    return (await this.shelf.get("settings", `flag:${name}`)) === true
  }

  async setFlag(name: string, on: boolean) {
    await this.shelf.put("settings", `flag:${name}`, on)
  }

  // ------------------------------------------------------------------ conversations

  /** Newest first. `scope`: only that page's; left out: all. */
  async threads(scope?: string): Promise<ThreadSummary[]> {
    const all = ((await this.shelf.all("threads")) as TutorThread[])
      .map((t) => ({ id: t.id, scope: t.scope, title: t.title, updatedAt: t.updatedAt, count: t.messages.length }))
      .sort((a, b) => b.updatedAt - a.updatedAt)
    return scope === undefined ? all : all.filter((t) => t.scope === scope)
  }

  async thread(id: string): Promise<TutorThread | null> {
    return ((await this.shelf.get("threads", id)) as TutorThread | undefined) ?? null
  }

  /** The page's latest conversation: what the panel opens with. */
  async latest(scope: string): Promise<TutorThread | null> {
    const [first] = await this.threads(scope)
    return first ? this.thread(first.id) : null
  }

  async saveThread(thread: TutorThread) {
    if (!THREAD_ID.test(thread.id)) throw new Error("bad thread id")
    await this.shelf.put("threads", thread.id, thread)
    for (const old of (await this.threads()).slice(MAX_THREADS)) await this.shelf.remove("threads", old.id)
  }

  async deleteThread(id: string) {
    await this.shelf.remove("threads", id)
  }
}

/** The browser's own key for this site, made on the first visit. Kept as an object: its bytes can't be read. */
async function wrapKey(shelf: Shelf): Promise<CryptoKey> {
  const kept = await shelf.get("settings", WRAP)
  if (typeof CryptoKey !== "undefined" && kept instanceof CryptoKey) return kept
  const made = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
  await shelf.put("settings", WRAP, made)
  return made
}

/** Bound to its course and provider: a sealed key moved under another name doesn't open. */
const boundTo = (scope: string, preset: string) => new TextEncoder().encode(`tutor-key:${scope}:${preset}`)

async function seal(wrap: CryptoKey, scope: string, preset: string, text: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return { iv, data: await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: boundTo(scope, preset) }, wrap, new TextEncoder().encode(text)) }
}

async function unseal(wrap: CryptoKey, scope: string, preset: string, s: Sealed): Promise<string> {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: s.iv, additionalData: boundTo(scope, preset) }, wrap, s.data))
}
