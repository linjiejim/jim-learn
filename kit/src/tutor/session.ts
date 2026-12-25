import * as React from "react"
import type { Course } from "../course.tsx"
import type { Locale } from "../locale.ts"
import { countTutor } from "./counts.ts"
import { pageText } from "./page.ts"
import { buildMessages, questionText, systemPrompt, titleOf, type PageMaterial } from "./prompt.ts"
import { costOf, ModelError, PRESETS, streamChat, type Preset, type Usage } from "./provider.ts"
import { newId, TutorStore, type ModelSetup, type Shelf, type ThreadSummary, type TutorMessage, type TutorThread } from "./store.ts"
import type { PageContext, Quote, TutorBlock, TutorOptions } from "./types.ts"
import type { TutorText } from "./words.ts"

/*
 * One reader's conversations with the tutor: which one is open, sending a question, the answer as it arrives,
 * stopping and retrying, and keeping it all in the browser. The panel draws what this returns.
 *
 * A conversation belongs to the page it was started on (its `scope`, the site path): open the tutor on a
 * lesson and that lesson's latest conversation is there.
 */

const stores = new Map<string, Promise<TutorStore>>()

/** The course's tutor store, opened once. Tests pass a shelf of their own (and get a store of their own). */
export function openStore(name: string, shelf?: Shelf): Promise<TutorStore> {
  if (shelf) return TutorStore.open(name, shelf)
  let store = stores.get(name)
  if (!store) {
    store = TutorStore.open(name)
    stores.set(name, store)
  }
  return store
}

export interface SendOptions {
  page: PageContext
  /** Send the page along (its text in the brief, the section on screen with the question). */
  attach: boolean
  think: boolean
}

/** The account center and the reader's session there: what the trial is asked with. */
export interface TrialAccess {
  base: string
  token: string
}

/** The trial as the account center reports it for this reader today. */
export interface TrialState {
  /** The account center has the trial switched on. */
  available: boolean
  limit: number
  remaining: number
}

async function readTrial(access: TrialAccess, fetcher: typeof fetch): Promise<TrialState | null> {
  try {
    const res = await fetcher(`${access.base}/v1/tutor`, { headers: { Authorization: `Bearer ${access.token}` } })
    if (!res.ok) return null
    const body = (await res.json()) as { available?: unknown; limit?: unknown; remaining?: unknown }
    return { available: body.available === true, limit: Number(body.limit) || 0, remaining: Number(body.remaining) || 0 }
  } catch {
    return null
  }
}

export interface Streaming {
  /** The answer so far. */
  text: string
  /** The model is thinking and hasn't started the answer. */
  thinking: boolean
  /** It was asked to think hard: that takes a while. */
  hard: boolean
}

export interface Session {
  /** The store has opened: `setup` and the conversation are what is kept. */
  ready: boolean
  /** Whether the key and conversations outlive the page. */
  keeps: boolean
  setup: ModelSetup | null
  preset: Preset
  /**
   * The trial for a signed-in reader, as the account center reports it; null when the course offers none, the
   * reader isn't signed in, or the account center couldn't be asked. A reader with a key of their own never
   * uses it.
   */
  trial: TrialState | null
  /** The account center is being asked about the trial: until it answers, nobody knows whether this reader needs a key. */
  trialPending: boolean
  messages: TutorMessage[]
  streaming: Streaming | null
  threadId: string | null
  send(text: string, quotes: Quote[], opts: SendOptions): void
  stop(): void
  /** Ask the last question again (after a failure, a stop, or for another answer). */
  retry(opts: SendOptions): void
  newChat(): void
  openThread(id: string): Promise<void>
  deleteThread(id: string): Promise<void>
  history(): Promise<ThreadSummary[]>
  /** Read the setup again (the settings dialog changed it). */
  refresh(): Promise<void>
  store: TutorStore | null
}

export interface SessionInput {
  course: Course
  options: TutorOptions
  blocks: Record<string, TutorBlock>
  locale: Locale
  words: TutorText
  /** The page the panel is open on: its conversations show first. */
  scope: string
  /** Set while the course offers the trial and the reader is signed in. */
  trial?: TrialAccess | null
  /** Tests: a stand-in for IndexedDB and for the network. */
  shelf?: Shelf
  fetch?: typeof fetch
}

/** Where the page's text is read from when the course gives no source for it. */
function pageRoot(): Element | null {
  return document.querySelector("[data-tutor-page]") ?? document.querySelector("main")
}

const sources = new Map<string, Promise<string | null>>()

/** A lesson's source from the site (the build's lessonSources plugin wrote it); null when it can't be had. */
function lessonSource(url: string, fetcher: typeof fetch): Promise<string | null> {
  let text = sources.get(url)
  if (!text) {
    text = (async () => {
      try {
        const res = await fetcher(url)
        // a static host's fallback page for an unknown address is HTML, whatever its status
        if (!res.ok || !(res.headers.get("Content-Type") ?? "").startsWith("text/plain")) return null
        return (await res.text()).trim() || null
      } catch {
        return null
      }
    })()
    sources.set(url, text)
    // a miss may be the network: ask again next time
    void text.then((got) => got === null && sources.delete(url))
  }
  return text
}

async function materialOf(input: SessionInput, page: PageContext): Promise<PageMaterial | null> {
  const { options, locale, course } = input
  if (page.lesson && options.sources) {
    // the lesson's own language where it is written, else the Chinese the page is showing
    const own = locale !== "zh" && course.lessonComponent(page.lesson, locale)?.translated
    const text = await lessonSource(`${options.sources.replace(/\/+$/, "")}/${page.lesson}${own ? `.${locale}` : ""}.txt`, input.fetch ?? fetch)
    if (text) return { title: page.title, path: page.path, text, source: true }
  }
  const root = pageRoot()
  const text = root ? pageText(root) : ""
  return text ? { title: page.title, path: page.path, text, source: false } : null
}

function errorWords(error: unknown, words: TutorText, provider: string): { text: string; kind: string } {
  if (!(error instanceof ModelError)) return { text: words.errorOther, kind: "other" }
  const detail = error.detail ? `（${error.detail}）` : ""
  switch (error.kind) {
    case "key":
      return { text: words.errorKey, kind: "key" }
    case "balance":
      return { text: words.errorBalance(provider), kind: "balance" }
    case "busy":
      return { text: words.errorBusy, kind: "busy" }
    case "network":
      return { text: words.errorNetwork, kind: "network" }
    case "empty":
      return { text: words.emptyAnswer, kind: "empty" }
    case "quota":
      return { text: words.errorQuota, kind: "quota" }
    case "trial":
      return { text: words.errorTrialUsed, kind: "trial" }
    case "signin":
      return { text: words.errorSignIn, kind: "signin" }
    default:
      return { text: `${words.errorOther}${detail}`, kind: "other" }
  }
}

export function useSession(input: SessionInput): Session {
  const latest = React.useRef(input)
  latest.current = input
  const { course, scope } = input
  const [store, setStore] = React.useState<TutorStore | null>(null)
  const [setup, setSetup] = React.useState<ModelSetup | null>(null)
  const [thread, setThread] = React.useState<TutorThread | null>(null)
  const [streaming, setStreaming] = React.useState<Streaming | null>(null)
  const [trial, setTrial] = React.useState<TrialState | null>(null)
  const trialBase = input.trial?.base
  const trialToken = input.trial?.token
  // which reader's trial `trial` is about ("" for none): while it lags behind the reader at hand, the answer is pending
  const trialOf = trialBase && trialToken ? `${trialBase} ${trialToken}` : ""
  const [trialKnownFor, setTrialKnownFor] = React.useState("")
  const refreshTrial = React.useCallback(async () => {
    setTrial(trialBase && trialToken ? await readTrial({ base: trialBase, token: trialToken }, latest.current.fetch ?? fetch) : null)
    setTrialKnownFor(trialBase && trialToken ? `${trialBase} ${trialToken}` : "")
  }, [trialBase, trialToken])
  React.useEffect(() => void refreshTrial(), [refreshTrial])
  const threadRef = React.useRef<TutorThread | null>(null)
  const running = React.useRef<AbortController | null>(null)

  const show = React.useCallback((next: TutorThread | null) => {
    threadRef.current = next
    setThread(next)
  }, [])

  React.useEffect(() => {
    let gone = false
    void openStore(course.site.storageKey, latest.current.shelf).then(async (s) => {
      const kept = await s.setup()
      if (gone) return
      setSetup(kept)
      setStore(s)
    })
    return () => {
      gone = true
    }
  }, [course])

  // each page has its conversations: moving to another page shows that page's latest (never mid-answer)
  const [looked, setLooked] = React.useState(false)
  React.useEffect(() => {
    if (!store) return
    if (running.current) return setLooked(true)
    let gone = false
    void store.latest(scope).then((t) => {
      if (gone) return
      if (!running.current) show(t)
      setLooked(true)
    })
    return () => {
      gone = true
    }
  }, [store, scope, show])

  React.useEffect(() => () => running.current?.abort(), [])

  const save = React.useCallback(
    (next: TutorThread) => {
      show(next)
      void store?.saveThread(next).catch(() => {})
    },
    [store, show],
  )

  const answer = React.useCallback(
    async (base: TutorThread, question: TutorMessage, opts: SendOptions) => {
      const now = latest.current
      const { words, locale } = now
      const stop = new AbortController()
      running.current = stop
      setStreaming({ text: "", thinking: true, hard: opts.think })
      const reply: TutorMessage = { id: newId(), role: "assistant", text: "", at: Date.now() }
      let text = ""
      let usage: Usage | undefined
      let finish: string | undefined
      let frame = 0
      const paint = () => {
        frame = 0
        setStreaming({ text, thinking: !text, hard: opts.think })
      }
      const schedule = () => {
        if (frame) return
        frame = typeof requestAnimationFrame === "function" ? requestAnimationFrame(paint) : (setTimeout(paint, 50) as unknown as number)
      }
      const current = (await store?.current()) ?? null
      const preset = PRESETS[current?.choice.preset ?? ""] ?? Object.values(PRESETS)[0]
      // a key of the reader's own always wins; without one, the trial where there is one
      const own = current?.key ? { key: current.key, choice: current.choice } : null
      const access = own ? null : (now.trial ?? null)
      const model = access ? "trial" : own?.choice.model?.trim() || preset.model
      try {
        if (!own && !access) throw new ModelError("key", 0, "")
        const material = opts.attach ? await materialOf(now, opts.page) : null
        const system = systemPrompt({ siteName: course.site.name, curriculum: course.curriculum, isWritten: course.isWritten, options: now.options, blocks: now.blocks, locale }, material)
        const ask = questionText(question.text, question.quotes ?? [], { section: opts.attach ? opts.page.section?.text : undefined, currentPath: opts.page.path, locale })
        // everything before the question; a retry asks the same question again, so it isn't part of the history
        const history = base.messages.filter((m) => m.id !== question.id)
        const stream = streamChat({
          // the trial speaks the same protocol from the account center, with the reader's session as the key
          baseUrl: access ? `${access.base}/v1/tutor` : own?.choice.baseUrl?.trim() || preset.baseUrl,
          apiKey: access ? access.token : (own?.key ?? ""),
          model,
          messages: buildMessages(system, history, ask, locale),
          think: opts.think,
          extra: preset.extra(opts.think),
          signal: stop.signal,
          fetch: now.fetch,
        })
        for await (const delta of stream) {
          if (delta.text) text += delta.text
          if (delta.usage) usage = delta.usage
          if (delta.finish) finish = delta.finish
          if (delta.text || delta.thinking) schedule()
        }
        if (!text.trim()) throw new ModelError("empty", 0, "")
        reply.text = text
        if (finish === "length") reply.cut = true
      } catch (error) {
        reply.text = text
        if (stop.signal.aborted) reply.stopped = true
        else {
          // on the trial a refused "key" is the reader's session
          const refused = access && error instanceof ModelError && error.kind === "key" ? new ModelError("signin", error.status, "") : error
          const said = errorWords(refused, words, preset.name)
          reply.error = said.text
          reply.errorKind = said.kind
        }
      } finally {
        if (frame) (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : clearTimeout)(frame)
      }
      reply.model = model
      if (usage) {
        reply.usage = usage
        // a cost is the reader's own bill: the trial has none
        const price = access ? undefined : preset.price?.(new Date())
        if (price) reply.cost = costOf(usage, price)
      }
      if (access) void refreshTrial()
      // answered on the reader's own key, if only in part: the account center can't see it, so it is told there was one
      else if (own && text.trim() && !reply.error) void countTutor(course, "own", now.fetch)
      if (running.current === stop) running.current = null
      setStreaming(null)
      // the reader may have started another conversation while this one was answering: it is still kept
      const next = { ...base, updatedAt: Date.now(), messages: [...base.messages, reply] }
      if (threadRef.current?.id === base.id) save(next)
      else void store?.saveThread(next).catch(() => {})
    },
    [course, store, save, refreshTrial],
  )

  const send = React.useCallback(
    (text: string, quotes: Quote[], opts: SendOptions) => {
      if (running.current || (!text.trim() && quotes.length === 0)) return
      const question: TutorMessage = {
        id: newId(),
        role: "user",
        text: text.trim(),
        at: Date.now(),
        quotes: quotes.length ? quotes : undefined,
        page: opts.attach ? { path: opts.page.path, title: opts.page.title, section: opts.page.section?.text } : undefined,
      }
      const open = threadRef.current
      const base: TutorThread = open
        ? { ...open, updatedAt: Date.now(), messages: [...open.messages, question] }
        : { id: newId(), scope: latest.current.scope, title: titleOf(text, quotes), createdAt: Date.now(), updatedAt: Date.now(), messages: [question] }
      save(base)
      void answer(base, question, opts)
    },
    [answer, save],
  )

  const retry = React.useCallback(
    (opts: SendOptions) => {
      const open = threadRef.current
      if (running.current || !open) return
      const messages = [...open.messages]
      while (messages.length && messages[messages.length - 1].role === "assistant") messages.pop()
      const question = messages[messages.length - 1]
      if (!question) return
      const base = { ...open, updatedAt: Date.now(), messages }
      save(base)
      void answer(base, question, opts)
    },
    [answer, save],
  )

  return {
    // the page's conversation has been looked up too: an empty panel is then really a new conversation
    ready: store !== null && looked,
    keeps: store?.keeps ?? true,
    setup,
    preset: PRESETS[setup?.preset ?? ""] ?? Object.values(PRESETS)[0],
    trial,
    trialPending: trialOf !== trialKnownFor,
    messages: thread?.messages ?? [],
    streaming,
    threadId: thread?.id ?? null,
    send,
    stop: React.useCallback(() => running.current?.abort(), []),
    retry,
    newChat: React.useCallback(() => {
      if (!running.current) show(null)
    }, [show]),
    openThread: React.useCallback(
      async (id: string) => {
        if (running.current || !store) return
        show(await store.thread(id))
      },
      [store, show],
    ),
    deleteThread: React.useCallback(
      async (id: string) => {
        await store?.deleteThread(id)
        if (threadRef.current?.id === id) show(null)
      },
      [store, show],
    ),
    history: React.useCallback(async () => (await store?.threads()) ?? [], [store]),
    refresh: React.useCallback(async () => {
      if (store) setSetup(await store.setup())
    }, [store]),
    store,
  }
}
