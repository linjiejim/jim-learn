import * as React from "react"
import { ArrowUp, Brain, FileText, FileX, History, RotateCcw, Settings, Square, SquarePen, Trash2, X } from "lucide-react"
import { Button, IconButton } from "../ui/button.tsx"
import { Callout } from "../ui/callout.tsx"
import { CopyButton } from "../ui/copy-button.tsx"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx"
import { Segmented } from "../ui/segmented.tsx"
import { Spinner } from "../ui/spinner.tsx"
import { Switch } from "../ui/switch.tsx"
import { cn } from "../lib/utils.ts"
import { s as strings } from "../lib/strings.ts"
import { useCourse, useLocale } from "../course.tsx"
import { pick } from "../locale.ts"
import { useTutorText } from "./words.ts"
import { mermaidBlock, quizBlock } from "./blocks.tsx"
import { countTutor } from "./counts.ts"
import { MAX_QUOTES, type TutorTab } from "./desk.ts"
import { Markdown, TutorEnvContext, type TutorEnv } from "./Markdown.tsx"
import { BATCH_MAX, noteLocale, type Note } from "./notes.ts"
import { inReadingOrder, NotesView } from "./NotesView.tsx"
import { Passage } from "./Passage.tsx"
import { useSession, type SendOptions, type Session } from "./session.ts"
import { TutorSettings } from "./Settings.tsx"
import type { Shelf, ThreadSummary, TutorMessage } from "./store.ts"
import type { Quote, TutorBlock, TutorPanelProps } from "./types.ts"

/*
 * The tutor's panel: a title bar (对话 / 笔记, past chats, settings, close), the conversation, and the input with
 * what goes along with a question above it (the page being read, the passages picked). 笔记 lists the passages
 * marked on this page (NotesView.tsx). The shell puts the panel in a column beside the page, or in a sheet over it
 * where there is no room (Host.tsx).
 *
 * Until the reader has put a key in, the panel says what it is and offers one button. Nothing is fetched from
 * a model before that.
 */

/** A picked passage: a rule down its left, two lines of it. */
function QuoteLine({ quote, onRemove, className }: { quote: Quote; onRemove?: () => void; className?: string }) {
  const t = useTutorText()
  return (
    <div className={cn("flex items-start gap-1 border-l-2 border-input pl-2", className)}>
      <p className="line-clamp-2 min-w-0 flex-1 text-small text-muted-foreground">
        {quote.from === "answer" && <span className="mr-1 text-faint-foreground">{t.fromAnswer}</span>}
        <Passage text={quote.text} />
      </p>
      {onRemove && (
        <IconButton label={t.removeQuote} size="icon-sm" tooltip={false} className="-my-1 shrink-0 text-faint-foreground" onClick={onRemove}>
          <X />
        </IconButton>
      )}
    </div>
  )
}

function Question({ message }: { message: TutorMessage }) {
  return (
    <div className="ml-auto flex max-w-[88%] flex-col gap-1.5 rounded-lg bg-muted px-3 py-2">
      {message.quotes?.map((q) => <QuoteLine key={q.id} quote={q} />)}
      {message.text && <p className="whitespace-pre-wrap break-words text-body">{message.text}</p>}
    </div>
  )
}

function Answer({ message, last, session, onRetry, onSettings, onSignIn }: { message: TutorMessage; last: boolean; session: Session; onRetry: () => void; onSettings: () => void; onSignIn: () => void }) {
  const t = useTutorText()
  const idle = !session.streaming
  return (
    <div className="flex flex-col gap-2">
      {message.text && <Markdown text={message.text} />}
      {message.stopped && <p className="text-caption text-faint-foreground">{t.stopped}</p>}
      {message.cut && <p className="text-caption text-faint-foreground">{t.cutOff}</p>}
      {message.error && (
        <Callout
          tone="danger"
          action={
            last && idle ? (
              message.errorKind === "key" ? (
                <Button size="sm" onClick={onSettings}>
                  {t.checkKey}
                </Button>
              ) : message.errorKind === "quota" || message.errorKind === "trial" ? (
                // the trial has run out: a key of the reader's own carries on
                <Button size="sm" onClick={onSettings}>
                  {t.setupAction}
                </Button>
              ) : message.errorKind === "signin" ? (
                <Button size="sm" onClick={onSignIn}>
                  {t.signIn}
                </Button>
              ) : (
                <Button size="sm" onClick={onRetry}>
                  {t.retry}
                </Button>
              )
            ) : undefined
          }
        >
          {message.error}
        </Callout>
      )}
      {/* what a turn used and cost stays in its record (message.usage, message.cost); the conversation doesn't show it */}
      {!message.error && (
        <div className="-ml-1.5 flex items-center gap-0.5 text-faint-foreground">
          {message.text && <CopyButton iconOnly value={message.text} className="text-faint-foreground" />}
          {last && idle && (
            <IconButton label={t.retry} size="icon-sm" className="text-faint-foreground" onClick={onRetry}>
              <RotateCcw />
            </IconButton>
          )}
        </div>
      )}
    </div>
  )
}

/** Past chats behind one button, newest first, with 新对话 on top. */
function HistoryButton({ session }: { session: Session }) {
  const t = useTutorText()
  const [open, setOpen] = React.useState(false)
  const [threads, setThreads] = React.useState<ThreadSummary[] | null>(null)
  const load = React.useCallback(() => void session.history().then(setThreads), [session])
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) load()
      }}
    >
      <PopoverTrigger asChild>
        <IconButton label={t.history} size="icon-sm" className="text-muted-foreground">
          <History />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex max-h-[60dvh] w-72 flex-col p-1.5">
        <Button
          variant="ghost"
          className="shrink-0 justify-start"
          disabled={!!session.streaming}
          onClick={() => {
            session.newChat()
            setOpen(false)
          }}
        >
          <SquarePen />
          {t.newChat}
        </Button>
        <div className="my-1 shrink-0 border-t" />
        {threads?.length === 0 && <p className="px-3 py-2 text-small text-faint-foreground">{t.historyEmpty}</p>}
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {threads?.map((thread) => (
            <li key={thread.id} className="group/row flex items-center gap-0.5">
              <button
                type="button"
                aria-current={thread.id === session.threadId ? "true" : undefined}
                disabled={!!session.streaming}
                onClick={() => {
                  void session.openThread(thread.id)
                  setOpen(false)
                }}
                className={cn(
                  "flex h-(--control-md) min-w-0 flex-1 items-center rounded-md px-3 text-left text-body transition-colors duration-(--duration-fast) hover:bg-accent",
                  thread.id === session.threadId && "bg-pressed font-medium hover:bg-pressed",
                )}
              >
                <span className="truncate">{thread.title || t.newChat}</span>
              </button>
              <IconButton
                label={t.deleteChat(thread.title)}
                size="icon-sm"
                tooltip={false}
                className="shrink-0 text-faint-foreground opacity-0 focus-visible:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100"
                onClick={() => void session.deleteThread(thread.id).then(load)}
              >
                <Trash2 />
              </IconButton>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

function Composer({
  session,
  quotes,
  onRemoveQuote,
  page,
  attach,
  onAttach,
  think,
  onThink,
  worthIt,
  draft,
  onDraft,
  onSend,
  focus,
  waiting,
  onAskWaiting,
}: {
  session: Session
  quotes: Quote[]
  onRemoveQuote: (id: string) => void
  page: TutorPanelProps["page"]
  attach: boolean
  onAttach: (on: boolean) => void
  think: boolean
  onThink: (on: boolean) => void
  /** The course's word on why this question is worth thinking hard about: the switch then shows in full, with it. */
  worthIt?: string
  draft: string
  onDraft: (text: string) => void
  onSend: () => void
  focus: number
  /** Notes of this page not asked yet: one button puts them all to the tutor. */
  waiting: number
  onAskWaiting: () => void
}) {
  const t = useTutorText()
  const input = React.useRef<HTMLTextAreaElement>(null)
  const thinkId = React.useId()
  // the cursor goes to the input when the panel opens or a passage arrives; not on touch, where that raises the keyboard over the page
  React.useEffect(() => {
    if (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) return
    input.current?.focus({ preventScroll: true })
  }, [focus])
  const where = page.section ? `${page.title} · ${page.section.text}` : page.title
  const busy = !!session.streaming
  return (
    <div className="shrink-0 px-3 pb-3 pt-1 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="rounded-lg border border-input bg-background transition-[border-color,box-shadow] duration-(--duration-fast) focus-within:border-ring focus-within:ring-3 focus-within:ring-(color:--focus-halo)">
        {quotes.length > 0 && (
          <div className="flex flex-col gap-1.5 px-3 pt-2.5">
            {quotes.map((q) => (
              <QuoteLine key={q.id} quote={q} onRemove={() => onRemoveQuote(q.id)} />
            ))}
          </div>
        )}
        <textarea
          ref={input}
          rows={1}
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends, Shift+Enter breaks the line; an Enter that picks a word in an input method does neither
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return
            e.preventDefault()
            onSend()
          }}
          placeholder={t.placeholder}
          aria-label={t.placeholder}
          className="field-sizing-content block max-h-40 min-h-10 w-full resize-none bg-transparent px-3 py-2.5 text-body text-foreground outline-none placeholder:text-faint-foreground"
        />
        <div className="flex items-center gap-1 px-1.5 pb-1.5">
          <button
            type="button"
            aria-pressed={attach}
            title={attach ? t.pageOff : t.pageOn}
            onClick={() => onAttach(!attach)}
            className={cn(
              "flex h-(--control-sm) min-w-0 items-center gap-1.5 rounded-md px-2 text-caption transition-colors duration-(--duration-fast) hover:bg-accent [&_svg]:size-3.5 [&_svg]:shrink-0",
              attach ? "text-muted-foreground" : "text-faint-foreground line-through",
            )}
          >
            {attach ? <FileText /> : <FileX />}
            <span className="truncate">{where}</span>
          </button>
          {waiting > 0 && (
            <Button variant="ghost" size="sm" className="shrink-0 px-2 text-caption text-muted-foreground" disabled={busy} onClick={onAskWaiting}>
              {t.askAll(waiting)}
            </Button>
          )}
          <span className="flex-1" />
          {!worthIt && (
            <IconButton label={t.think} size="icon-sm" aria-pressed={think} className={think ? "bg-pressed text-foreground" : "text-faint-foreground"} onClick={() => onThink(!think)}>
              <Brain />
            </IconButton>
          )}
          {busy ? (
            <IconButton label={t.stop} size="icon-sm" variant="secondary" onClick={session.stop}>
              <Square />
            </IconButton>
          ) : (
            <IconButton label={t.send} size="icon-sm" variant="primary" disabled={!draft.trim() && quotes.length === 0} onClick={onSend}>
              <ArrowUp />
            </IconButton>
          )}
        </div>
      </div>
      {worthIt && (
        <div className="flex items-center gap-2 px-1 pt-2 text-caption">
          <Switch id={thinkId} checked={think} onCheckedChange={onThink} aria-describedby={`${thinkId}-note`} />
          <label htmlFor={thinkId} className="shrink-0 cursor-pointer text-foreground">
            {t.think}
          </label>
          <span id={`${thinkId}-note`} className="min-w-0 text-muted-foreground">
            {worthIt}
          </span>
        </div>
      )}
    </div>
  )
}

export function TutorPanel({ page, onClose, covering, shelf, fetcher }: TutorPanelProps & { /** Tests: stand-ins for IndexedDB and the network. */ shelf?: Shelf; fetcher?: typeof fetch }) {
  const course = useCourse()
  const desk = course.tutor
  if (!desk) throw new Error("jim-learn/kit: the tutor panel needs defineCourse({ tutor })")
  const { options } = desk
  const t = useTutorText()
  const locale = useLocale()
  const d = desk.useDesk()
  const blocks = React.useMemo<Record<string, TutorBlock>>(() => ({ quiz: quizBlock, ...(options.mermaid ? { mermaid: mermaidBlock(options.mermaid) } : {}), ...options.blocks }), [options])
  // the trial: offered by the course, and asked with the reader's sign-in at the account center
  const auth = course.account.useAuth()
  const trialOffered = Boolean(options.trial) && course.account.isSyncEnabled()
  const token = trialOffered && auth.status === "authenticated" ? course.account.token() : null
  const access = React.useMemo(() => (token ? { base: course.account.base(), token } : null), [token, course])
  const session = useSession({ course, options, blocks, locale, words: t, scope: page.path, trial: access, shelf, fetch: fetcher })
  const signIn = () => void course.account.startLogin()
  const [attach, setAttach] = React.useState(true)
  const [think, setThink] = React.useState(false)
  const [draft, setDraft] = React.useState("")
  const [settings, setSettings] = React.useState(false)
  // for the questions the course says are worth it, 深入思考 is on until the reader turns it off, and remembered apart
  const [hard, setHard] = React.useState(true)
  const previous = session.messages.findLast((m) => m.role === "assistant" && m.text)?.text
  const worthIt = React.useCallback((text: string) => Boolean(options.think?.when({ text, path: page.path, lesson: page.lesson, previous })), [options, page.path, page.lesson, previous])
  /** How a question goes out. `said`: whoever asks has settled 深入思考 for it. */
  const optsFor = React.useCallback((text: string, said?: boolean): SendOptions => ({ page, attach, think: said ?? (worthIt(text) ? hard : think) }), [page, attach, worthIt, hard, think])
  const hasKey = Boolean(session.setup?.hasKey)
  // without a key of their own, a signed-in reader asks on the trial where the account center has it on
  const onTrial = !hasKey && Boolean(session.trial?.available)
  const canAsk = hasKey || onTrial
  // what to offer is known once the store has opened and, for a signed-in reader without a key, the trial has answered
  const settled = session.ready && (hasKey || !session.trialPending)

  // every way of opening bumps `focus`, so this also sees a panel that stayed mounted
  React.useEffect(() => {
    if (desk.takeOpened()) void countTutor(course, "open", fetcher)
  }, [desk, course, fetcher, d.focus])

  // 深入思考 is remembered; whether the page goes along is not (a reader who turned it off once would get vaguer answers ever after)
  React.useEffect(() => {
    void session.store?.flag("think").then(setThink)
    void session.store?.flag("think-hard-off").then((off) => setHard(!off))
  }, [session.store])
  const chooseThink = (on: boolean) => {
    setThink(on)
    void session.store?.setFlag("think", on)
  }
  const chooseHard = (on: boolean) => {
    setHard(on)
    void session.store?.setFlag("think-hard-off", !on)
  }

  // a question sent from the page (解释, 举例, a widget's "ask about this")
  React.useEffect(() => {
    if (!settled || !d.ask) return
    const ask = desk.takeAsk()
    if (!ask) return
    if (canAsk) return session.send(ask.text, ask.quotes, optsFor(ask.text, ask.think))
    // nothing to ask with yet: keep what was asked where the reader will find it after putting a key in
    ask.quotes.forEach((q) => desk.quote(q))
    setDraft((now) => now || ask.text)
  }, [session, settled, desk, d.ask, canAsk, optsFor])

  // this page's notes, in the order the page found them
  const allNotes = desk.notes.useNotes()
  const notes = React.useMemo(() => inReadingOrder(allNotes.filter((n) => n.path === page.path && noteLocale(n) === locale), d.marks), [allNotes, page.path, locale, d.marks])
  const waiting = notes.filter((n) => n.asked === undefined)
  /** Put notes to the tutor: one as its own question, several as one question answered point by point. */
  const askNotes = (asked: Note[]) => {
    if (session.streaming || asked.length === 0) return
    if (!canAsk) return setSettings(true)
    const batch = asked.slice(0, BATCH_MAX)
    const quotes = batch.map<Quote>((n) => ({ id: n.id, text: n.text, prefix: n.prefix, suffix: n.suffix, from: "page", path: n.path, title: n.title, section: n.section }))
    const text = batch.length === 1 ? batch[0].remark?.trim() || t.explainPrompt : [t.batchIntro, ...batch.map((n, i) => t.batchItem(i + 1, n.remark?.trim() || t.batchDefault))].join("\n")
    desk.setTab("chat")
    session.send(text, quotes, optsFor(text))
    const now = Date.now()
    batch.forEach((n) => desk.notes.update(n.id, { asked: now }))
  }

  const sendDraft = () => {
    if (session.streaming || (!draft.trim() && d.quotes.length === 0)) return
    if (!canAsk) return setSettings(true)
    session.send(draft, d.quotes, optsFor(draft))
    setDraft("")
    desk.clearQuotes()
  }

  /*
   * The conversation follows its end while it grows, unless the reader has scrolled up to read. Only something
   * the reader does (the wheel, a drag, a key) lets go of the end: what a scroll event alone shows can't tell
   * them from the answer growing under it (a diagram or a formula's font arriving after the text was placed).
   * Reaching the end again takes hold of it again.
   */
  const scroller = React.useRef<HTMLDivElement>(null)
  const grown = React.useRef<HTMLDivElement>(null)
  const stuck = React.useRef(true)
  const toEnd = React.useCallback(() => {
    const el = scroller.current
    if (el && stuck.current) el.scrollTop = el.scrollHeight
  }, [])
  React.useLayoutEffect(toEnd, [toEnd, session.messages, session.streaming, d.tab])
  React.useEffect(() => {
    stuck.current = true
    toEnd()
  }, [session.threadId, toEnd])
  React.useEffect(() => {
    const el = grown.current
    if (!el || typeof ResizeObserver !== "function") return
    const sized = new ResizeObserver(toEnd)
    sized.observe(el)
    return () => sized.disconnect()
  }, [toEnd, d.tab])
  const letGo = () => {
    stuck.current = false
  }

  // nothing to ask with yet: what the tutor is, and the ways in (the trial needs a sign-in, a key of one's own doesn't)
  const setup = (
    <div className="flex flex-col items-start gap-3">
      <h3 className="text-heading font-semibold">{t.setupTitle}</h3>
      {trialOffered && !token ? (
        <>
          <p className="text-body text-muted-foreground">{t.trialBody(session.preset.name)}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={signIn}>
              {t.trialSignIn}
            </Button>
            <Button onClick={() => setSettings(true)}>{t.setupAction}</Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-body text-muted-foreground">{t.setupBody(session.preset.name)}</p>
          <Button variant="primary" onClick={() => setSettings(true)}>
            {t.setupAction}
          </Button>
        </>
      )}
    </div>
  )

  const env = React.useMemo<TutorEnv>(() => ({ blocks, onNavigate: covering ? onClose : undefined }), [blocks, covering, onClose])
  const suggestions = options.suggest?.(page, locale) ?? t.suggestions(Boolean(page.lesson), attach ? page.section?.text : undefined)
  const lastQuestion = session.messages.findLast((m) => m.role === "user")?.text ?? ""
  const drafting = worthIt(draft)
  const lastId = session.messages[session.messages.length - 1]?.id

  return (
    <TutorEnvContext.Provider value={env}>
      <section aria-label={t.name} className="flex h-full min-h-0 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-0.5 border-b pl-4 pr-2">
          <h2 className="sr-only">{t.name}</h2>
          <Segmented<TutorTab>
            size="sm"
            aria-label={t.name}
            value={d.tab}
            onValueChange={desk.setTab}
            options={[
              { value: "chat", label: t.chat },
              { value: "notes", label: notes.length ? `${t.notes} ${notes.length}` : t.notes },
            ]}
          />
          <span className="flex-1" />
          {session.ready && canAsk && <HistoryButton session={session} />}
          {session.ready && (
            <IconButton label={t.settings} size="icon-sm" className="text-muted-foreground" onClick={() => setSettings(true)}>
              <Settings />
            </IconButton>
          )}
          <IconButton label={strings().close} size="icon-sm" className="text-muted-foreground" onClick={onClose}>
            <X />
          </IconButton>
        </header>

        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget
            if (el.scrollHeight - el.scrollTop - el.clientHeight < 40) stuck.current = true
          }}
          onWheel={(e) => {
            if (e.deltaY < 0) letGo()
          }}
          onTouchMove={letGo}
          onKeyDown={(e) => {
            if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "Home") letGo()
          }}
          // a press on the scroller itself is on its scrollbar
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) letGo()
          }}
          className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
          aria-busy={!settled || undefined}
        >
          {d.tab === "notes" && <NotesView desk={desk} page={page} notes={notes} busy={!!session.streaming} onAsk={askNotes} />}
          {d.tab === "chat" && settled && !canAsk && session.messages.length === 0 && <div className="flex h-full flex-col justify-center">{setup}</div>}
          {d.tab === "chat" && settled && canAsk && session.messages.length === 0 && !session.streaming && (
            <div className="flex h-full flex-col items-start justify-end gap-2">
              <h3 className="mb-1 text-body text-muted-foreground">{t.emptyTitle}</h3>
              {suggestions.map((sug) => (
                <Button key={sug.label} size="sm" onClick={() => session.send(sug.prompt, [], optsFor(sug.prompt))}>
                  {sug.label}
                </Button>
              ))}
            </div>
          )}
          {d.tab === "chat" && (session.messages.length > 0 || session.streaming) && (
            // data-tutor-pick: a passage of an answer can be picked and asked about, like one on the page
            <div ref={grown} data-tutor-pick="answer" className="flex flex-col gap-4">
              {session.messages.map((m) =>
                m.role === "user" ? <Question key={m.id} message={m} /> : <Answer key={m.id} message={m} last={m.id === lastId} session={session} onRetry={() => session.retry(optsFor(lastQuestion))} onSettings={() => setSettings(true)} onSignIn={signIn} />,
              )}
              {session.streaming &&
                (session.streaming.text ? (
                  <Markdown text={session.streaming.text} streaming />
                ) : (
                  <p className="flex items-center gap-2 text-small text-muted-foreground" role="status">
                    <Spinner />
                    {session.streaming.hard ? t.thinkingHard : t.thinking}
                  </p>
                ))}
            </div>
          )}
          {d.tab === "chat" && settled && !canAsk && session.messages.length > 0 && <div className="mt-6 border-t pt-4">{setup}</div>}
        </div>

        {d.tab === "chat" && (
        <Composer
          session={session}
          quotes={d.quotes}
          onRemoveQuote={desk.removeQuote}
          page={page}
          attach={attach}
          onAttach={setAttach}
          think={drafting ? hard : think}
          onThink={drafting ? chooseHard : chooseThink}
          worthIt={drafting && options.think ? pick(options.think.note, locale) : undefined}
          draft={draft}
          onDraft={setDraft}
          onSend={sendDraft}
          focus={d.focus}
          waiting={waiting.length}
          onAskWaiting={() => askNotes(waiting)}
        />
        )}
        {d.tab === "chat" && onTrial && session.trial && (
          <p className="-mt-1.5 flex items-center gap-2 px-4 pb-2 text-caption text-faint-foreground">
            <span className="tabular min-w-0 flex-1 truncate">{t.trialLeft(session.trial.remaining)}</span>
            <button type="button" className="shrink-0 underline decoration-border underline-offset-4 hover:text-foreground" onClick={() => setSettings(true)}>
              {t.setupAction}
            </button>
          </p>
        )}
        {d.tab === "chat" && d.quotes.length >= MAX_QUOTES && <p className="-mt-1.5 px-4 pb-2 text-caption text-faint-foreground">{t.tooManyQuotes(MAX_QUOTES)}</p>}
      </section>
      {session.store && (
        <TutorSettings open={settings} onOpenChange={setSettings} store={session.store} setup={session.setup} preset={session.preset} customEndpoint={options.customEndpoint} onSaved={() => void session.refresh()} fetcher={fetcher} />
      )}
    </TutorEnvContext.Provider>
  )
}
