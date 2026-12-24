import * as React from "react"
import { createPortal } from "react-dom"
import { Highlighter, MessageCircleQuestionMark } from "lucide-react"
import { Button } from "../ui/button.tsx"
import { ResizeHandle } from "../ui/resize-handle.tsx"
import { SideSheet } from "../ui/side-sheet.tsx"
import { Skeleton } from "../ui/skeleton.tsx"
import { StateView } from "../ui/state.tsx"
import { notify } from "../ui/toast.tsx"
import { useCourse, useKitText } from "../course.tsx"
import { useTutorText } from "./words.ts"
import type { Locale } from "../locale.ts"
import { useLocation } from "../router.ts"
import { MAX_QUOTES, type TutorDesk } from "./desk.ts"
import { DOCK_WIDTH } from "./Host.tsx"
import { currentSection, indexPage, pickedPassage, quoteOf, sectionBefore, type Picked } from "./page.ts"
import type { PageContext, Quote, Section, TutorModule, TutorPanelProps } from "./types.ts"

/*
 * The tutor on the page, beyond its entry in the sidebar (Host.tsx): fetched when the browser is idle, or at
 * once when the tutor opens, so a reader who never uses the tutor doesn't wait for it.
 *
 * - the panel's frame: a column docked to the right of the page, 360–520 wide (dragged, remembered), or a
 *   sheet over the page where there is no room (the panel itself is one more chunk, jim-learn/kit/tutor, fetched
 *   when first shown);
 * - the bar over a selected passage: 问 puts it above the input, 解释 and 举例 ask at once, 记 keeps it as a
 *   note (with a remark, if the reader types one) for later;
 * - the notes of the page, painted on it as highlights (the CSS Custom Highlight API: nothing is added to the
 *   DOM, which React owns), found again by their words on every visit;
 * - what the reader is looking at (the page, the section on screen), handed to the panel.
 */

// ------------------------------------------------------------------ the page being read

const PAGE = "[data-tutor-page]"

function usePage(path: string, watch: boolean, locale: Locale): PageContext {
  const course = useCourse()
  const { pathname } = useLocation()
  const [section, setSection] = React.useState<Section | undefined>(undefined)
  // which section is on screen: looked up while the panel is open, on scroll and whenever the page's height changes (a lesson arriving)
  React.useEffect(() => {
    if (!watch) return
    let frame = 0
    const look = () => {
      frame = 0
      const root = document.querySelector(PAGE) ?? document
      const now = currentSection(root)
      setSection((was) => (was?.id === now?.id && was?.text === now?.text ? was : now))
    }
    const later = () => {
      if (!frame) frame = requestAnimationFrame(look)
    }
    look()
    window.addEventListener("scroll", later, { passive: true, capture: true })
    const root = document.querySelector(PAGE)
    const sized = root && typeof ResizeObserver === "function" ? new ResizeObserver(later) : null
    if (root && sized) sized.observe(root)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener("scroll", later, { capture: true })
      sized?.disconnect()
    }
  }, [watch, path])
  return React.useMemo(() => {
    const [, learn, chapterId, slug] = path.split("/")
    const ref = learn === "learn" ? course.curriculum.findLesson(chapterId, slug) : undefined
    const named = course.seo?.pageMeta(pathname)?.title ?? (typeof document === "undefined" ? "" : document.title)
    // "工具箱 · Ohmwork" is 工具箱; the home page's own title starts with the course's name, and is 首页 here
    const plain = named.replace(new RegExp(`\\s*[·|-]\\s*${course.site.name}\\s*$`), "")
    const title = ref ? course.curriculum.lessonText(ref.key, ref.lesson, locale).title : path === "/" || !plain || plain.startsWith(course.site.name) ? course.text(locale).nav.home : plain
    return { path, title, lesson: ref?.key, section }
  }, [path, pathname, course, locale, section])
}

// ------------------------------------------------------------------ the panel, fetched when first shown

const panels = new WeakMap<TutorDesk, React.LazyExoticComponent<React.ComponentType<TutorPanelProps>>>()

function panelOf(desk: TutorDesk) {
  let Panel = panels.get(desk)
  if (!Panel) {
    Panel = React.lazy(() => desk.options.load().then((m: TutorModule) => ({ default: m.TutorPanel })))
    panels.set(desk, Panel)
  }
  return Panel
}

class PanelBoundary extends React.Component<{ children: React.ReactNode; onRetry: () => void; title: string; description: string }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="grid h-full place-items-center p-6">
        <StateView
          kind="error"
          size="sm"
          title={this.props.title}
          description={this.props.description}
          onRetry={() => {
            this.props.onRetry()
            this.setState({ failed: false })
          }}
        />
      </div>
    )
  }
}

function PanelSkeleton() {
  return (
    <div aria-busy="true" className="flex h-full flex-col gap-3 p-4">
      <Skeleton className="h-5 w-16" />
      <Skeleton className="mt-6 h-4 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  )
}

function LoadedPanel({ desk, page, covering }: { desk: TutorDesk; page: PageContext; covering?: boolean }) {
  const t = useTutorText()
  const lesson = useKitText().lesson
  const [, retry] = React.useReducer((n: number) => n + 1, 0)
  const Panel = panelOf(desk)
  return (
    <PanelBoundary
      title={t.loadFailed}
      description={lesson.checkNetwork}
      onRetry={() => {
        // a chunk that failed to load stays failed inside React.lazy: make a new one
        panels.delete(desk)
        retry()
      }}
    >
      <React.Suspense fallback={<PanelSkeleton />}>
        <Panel page={page} onClose={desk.close} covering={covering} />
      </React.Suspense>
    </PanelBoundary>
  )
}

// ------------------------------------------------------------------ the page's notes, painted as highlights

const CAN_HIGHLIGHT = typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined"
const NOTE = "tutor-note"
const NOTE_ACTIVE = "tutor-note-active"

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => Range | null }
  const position = doc.caretPositionFromPoint?.(x, y)
  if (position) return { node: position.offsetNode, offset: position.offset }
  const range = doc.caretRangeFromPoint?.(x, y)
  return range ? { node: range.startContainer, offset: range.startOffset } : null
}

/**
 * Finds the page's notes in its text and paints them. Runs again when the notes change and when the page's
 * height does (a lesson arriving, a widget unfolding). Tells the desk where each note is (their order on the
 * page, and which are no longer there), shows the one the panel asks for, and tells the panel which one was
 * clicked.
 */
function useHighlights(desk: TutorDesk | null, path: string, locale: Locale) {
  React.useEffect(() => {
    if (!desk) return
    const root = document.querySelector(PAGE)
    if (!root) return
    let ranges = new Map<string, Range>()
    let active: string | null = null
    let timer = 0
    let found = 0
    const draw = () => {
      if (!CAN_HIGHLIGHT) return
      const rest = [...ranges].filter(([id]) => id !== active).map(([, range]) => range)
      const lit = active ? ranges.get(active) : undefined
      if (rest.length) CSS.highlights.set(NOTE, new Highlight(...rest))
      else CSS.highlights.delete(NOTE)
      if (lit) CSS.highlights.set(NOTE_ACTIVE, new Highlight(lit))
      else CSS.highlights.delete(NOTE_ACTIVE)
    }
    const find = () => {
      window.clearTimeout(timer)
      timer = 0
      found = performance.now()
      const notes = desk.notes.on(path, locale)
      const placed: { id: string; range: Range }[] = []
      const marks: Record<string, number | null> = {}
      if (notes.length) {
        const index = indexPage(root)
        // while part of the page is still arriving, a note not found yet isn't called gone
        const loading = root.querySelector('[aria-busy="true"]') !== null
        for (const note of notes) {
          const range = index.locate(note)
          if (range) placed.push({ id: note.id, range })
          else if (!loading) marks[note.id] = null
        }
        placed.sort((a, b) => a.range.compareBoundaryPoints(Range.START_TO_START, b.range))
        placed.forEach((f, i) => (marks[f.id] = i))
      }
      ranges = new Map(placed.map((f) => [f.id, f.range]))
      if (active && !ranges.has(active)) active = null
      desk.setMarks(marks)
      draw()
    }
    // while the page keeps changing height (a lesson's widgets arriving one by one), look again a few times a
    // second, not once it has all settled: the highlights show with the text, not after it
    const soon = () => {
      if (timer) return
      timer = window.setTimeout(find, Math.max(0, 250 - (performance.now() - found)))
    }
    find()
    const stopNotes = desk.notes.subscribe(find)
    const sized = typeof ResizeObserver === "function" ? new ResizeObserver(soon) : null
    sized?.observe(root)

    // the panel asks for a note: bring it into view and light it
    let revealed = desk.getState().reveal?.n
    const stopDesk = desk.subscribe(() => {
      const ask = desk.getState().reveal
      if (!ask || ask.n === revealed) return
      revealed = ask.n
      const range = ranges.get(ask.id)
      if (!range) return
      active = ask.id
      draw()
      const el = range.startContainer.nodeType === 1 ? (range.startContainer as Element) : range.startContainer.parentElement
      el?.scrollIntoView({ behavior: "smooth", block: "center" })
    })

    // a click on a highlight shows its note; a click elsewhere on the page puts the lit one out
    const onClick = (e: MouseEvent) => {
      if (!ranges.size || !document.getSelection()?.isCollapsed) return
      const target = e.target as Element | null
      if (!target?.closest?.(PAGE) || target.closest("a, button, input, textarea, select, label, summary, [data-lab]")) return
      const caret = caretAt(e.clientX, e.clientY)
      const inRect = (range: Range) => [...range.getClientRects()].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)
      const hit = caret ? [...ranges].find(([, range]) => range.isPointInRange(caret.node, caret.offset) && inRect(range)) : undefined
      if (hit) {
        active = hit[0]
        draw()
        desk.showNote(hit[0])
      } else if (active) {
        active = null
        draw()
      }
    }
    document.addEventListener("click", onClick)
    return () => {
      window.clearTimeout(timer)
      stopNotes()
      stopDesk()
      sized?.disconnect()
      document.removeEventListener("click", onClick)
      if (CAN_HIGHLIGHT) {
        CSS.highlights.delete(NOTE)
        CSS.highlights.delete(NOTE_ACTIVE)
      }
      desk.setMarks({})
    }
  }, [desk, path, locale])
}

// ------------------------------------------------------------------ the bar over a selected passage

interface Bar {
  picked: Picked
  from: Quote["from"]
  /** Where in the page the passage sits (its `## section`), for a passage of the page. */
  section?: Section
  x: number
  y: number
  below: boolean
}

function SelectionBar({ desk, page, locale }: { desk: TutorDesk; page: PageContext; locale: Locale }) {
  const t = useTutorText()
  const [bar, setBar] = React.useState<Bar | null>(null)
  // after 记: the same spot holds one line for a remark on the note just made
  const [remark, setRemark] = React.useState<{ id: string; x: number; y: number; below: boolean; text: string } | null>(null)
  const latestPage = React.useRef(page)
  latestPage.current = page
  const remarkRef = React.useRef(remark)
  remarkRef.current = remark
  const keepRemark = React.useCallback(() => {
    const r = remarkRef.current
    if (!r) return
    if (r.text.trim()) desk.notes.update(r.id, { remark: r.text.trim() })
    setRemark(null)
  }, [desk])

  React.useEffect(() => {
    let timer = 0
    let pressing = false
    const hide = () => setBar(null)
    const look = () => {
      const selection = document.getSelection()
      const anchor = selection?.anchorNode
      const el = anchor?.nodeType === 1 ? (anchor as Element) : anchor?.parentElement
      const root = el?.closest("[data-tutor-pick]")
      // a sheet is modal: a bar outside it couldn't be reached
      if (!root || el?.closest('[data-slot="side-sheet"]')) return hide()
      const picked = pickedPassage(selection ?? null, root)
      if (!picked) return hide()
      const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches
      // above the passage; under it on touch (the system's own menu sits above) and when there is no room above
      const below = coarse || picked.first.top < 56
      const rect = below ? picked.last : picked.first
      const from = root.getAttribute("data-tutor-pick") === "answer" ? "answer" : "page"
      setBar({
        picked,
        from,
        section: from === "page" ? sectionBefore(root, picked.range) : undefined,
        x: Math.min(Math.max(rect.left + rect.width / 2, 112), window.innerWidth - 112),
        y: below ? rect.bottom + 8 : rect.top - 8,
        below,
      })
    }
    const onDown = (e: PointerEvent) => {
      // pressing the bar itself keeps it (and the selection)
      if ((e.target as Element | null)?.closest?.("[data-tutor-bar]")) return
      pressing = true
      hide()
      keepRemark()
    }
    const onUp = () => {
      pressing = false
      window.clearTimeout(timer)
      timer = window.setTimeout(look, 0)
    }
    // touch has no pointerup at the end of a selection drag, and the keyboard none at all: wait for the selection to settle
    const onChange = () => {
      if (pressing) return
      window.clearTimeout(timer)
      timer = window.setTimeout(look, 400)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide()
    }
    const onScroll = () => {
      hide()
      keepRemark()
    }
    document.addEventListener("pointerdown", onDown, true)
    document.addEventListener("pointerup", onUp, true)
    document.addEventListener("selectionchange", onChange)
    document.addEventListener("keydown", onKey)
    window.addEventListener("scroll", onScroll, { passive: true, capture: true })
    window.addEventListener("resize", onScroll)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener("pointerdown", onDown, true)
      document.removeEventListener("pointerup", onUp, true)
      document.removeEventListener("selectionchange", onChange)
      document.removeEventListener("keydown", onKey)
      window.removeEventListener("scroll", onScroll, { capture: true })
      window.removeEventListener("resize", onScroll)
    }
  }, [keepRemark])

  const place = (at: { x: number; y: number; below: boolean }) => ({
    style: { left: at.x, top: at.y },
    className: `fixed z-(--z-float) flex -translate-x-1/2 animate-fade-in gap-0.5 rounded-lg bg-popover p-1 shadow-popover ${at.below ? "" : "-translate-y-full"}`,
  })

  if (remark) {
    return createPortal(
      <div data-tutor-bar {...place(remark)}>
        <input
          autoFocus
          value={remark.text}
          onChange={(e) => setRemark({ ...remark, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return
            if (e.key === "Enter") keepRemark()
            else if (e.key === "Escape") setRemark(null)
          }}
          onBlur={keepRemark}
          placeholder={t.remarkPlaceholder}
          aria-label={t.remark}
          maxLength={500}
          className="h-(--control-sm) w-56 rounded-md bg-transparent px-2 text-small text-foreground outline-none placeholder:text-faint-foreground"
        />
      </div>,
      document.body,
    )
  }
  if (!bar) return null
  const where = () => {
    const p = latestPage.current
    return { path: p.path, title: p.title, section: bar.section ?? p.section }
  }
  const take = (prompt?: string) => {
    const quote = quoteOf(bar.picked, bar.from, bar.from === "page" ? where() : undefined)
    if (prompt) desk.ask(prompt, [quote])
    else if (!desk.quote(quote)) notify.info(t.tooManyQuotes(MAX_QUOTES))
    document.getSelection()?.removeAllRanges()
    setBar(null)
  }
  const mark = () => {
    const { path, title, section } = where()
    const note = desk.notes.add({ path, title, locale, text: bar.picked.text, prefix: bar.picked.prefix, suffix: bar.picked.suffix, section })
    document.getSelection()?.removeAllRanges()
    setBar(null)
    setRemark({ id: note.id, x: bar.x, y: bar.y, below: bar.below, text: "" })
  }
  return createPortal(
    <div
      data-tutor-bar
      role="toolbar"
      aria-label={t.name}
      // pressing a button must not clear the selection it acts on
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      {...place(bar)}
    >
      <Button variant="ghost" size="sm" onClick={() => take()}>
        <MessageCircleQuestionMark />
        {t.ask}
      </Button>
      {bar.from === "page" && (
        <Button variant="ghost" size="sm" onClick={mark}>
          <Highlighter />
          {t.mark}
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={() => take(t.explainPrompt)}>
        {t.explain}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => take(t.examplePrompt)}>
        {t.example}
      </Button>
    </div>,
    document.body,
  )
}

// ------------------------------------------------------------------ the stage

export interface StageProps {
  desk: TutorDesk
  /** The page's site path, without language. */
  path: string
  locale: Locale
  /** The panel is open as a column beside the page. */
  docked: boolean
  /** The window has room for that column. */
  wide: boolean
  width: number
  onWidth(width: number): void
  onWidthCommit(width: number): void
  /** The shell's ⌘J handler asks here first: true when a selected passage was taken along (so it doesn't toggle). */
  shortcut: React.RefObject<(() => boolean) | null>
}

export default function TutorStage({ desk, path, locale, docked, wide, width, onWidth, onWidthCommit, shortcut }: StageProps) {
  const t = useTutorText()
  const open = desk.useDesk().open
  const page = usePage(path, open, locale)
  useHighlights(desk, path, locale)

  // ⌘J with a passage selected takes it to the input instead of opening and closing
  React.useEffect(() => {
    shortcut.current = () => {
      const selection = document.getSelection()
      const anchor = selection?.anchorNode
      const root = (anchor?.nodeType === 1 ? (anchor as Element) : anchor?.parentElement)?.closest("[data-tutor-pick]")
      const picked = root ? pickedPassage(selection ?? null, root) : null
      if (!picked || !root) return false
      const from = root.getAttribute("data-tutor-pick") === "answer" ? "answer" : "page"
      desk.quote(quoteOf(picked, from, from === "page" ? { path: page.path, title: page.title, section: sectionBefore(root, picked.range) ?? page.section } : undefined))
      selection?.removeAllRanges()
      return true
    }
    return () => {
      shortcut.current = null
    }
  }, [desk, page, shortcut])

  return (
    <>
      {docked && (
        // overflow-anchor: the browser must not pick something inside the panel to hold still while the page scrolls;
        // it would then move the page whenever the panel's contents change (a tab, an answer arriving)
        <aside data-tutor-dock style={{ width }} className="sticky top-0 h-dvh shrink-0 self-start border-l bg-background [overflow-anchor:none]">
          <ResizeHandle side="left" value={width} min={DOCK_WIDTH.min} max={DOCK_WIDTH.max} defaultValue={DOCK_WIDTH.default} onValueChange={onWidth} onValueCommit={onWidthCommit} />
          <LoadedPanel desk={desk} page={page} />
        </aside>
      )}
      {!wide && (
        <SideSheet open={open} onOpenChange={(next) => (next ? desk.open() : desk.close())} label={t.name}>
          {open && <LoadedPanel desk={desk} page={page} covering />}
        </SideSheet>
      )}
      <SelectionBar desk={desk} page={page} locale={locale} />
      {/* says the stage is up (tests wait for it before selecting text) */}
      <span hidden data-tutor-stage />
    </>
  )
}
