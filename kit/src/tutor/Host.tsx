import * as React from "react"
import { MessageCircleQuestionMark } from "lucide-react"
import { NavItem } from "../ui/app-shell.tsx"
import { IconButton } from "../ui/button.tsx"
import { Kbd } from "../ui/kbd.tsx"
import { useCourse } from "../course.tsx"
import type { Locale } from "../locale.ts"
import type { TutorDesk } from "./desk.ts"

/*
 * The tutor's place in the shell, the part every page carries. It is kept small on purpose: a reader who never
 * opens the tutor pays for an entry in the sidebar and a shortcut, nothing more.
 *
 * - its entry in the sidebar (助教, ⌘J) and, on phones, an icon in the top bar;
 * - the layout around the panel: from 1280 it is a column docked to the right of the page; below that a sheet
 *   over the page;
 * - everything else (the column itself, the sheet, the bar over a selected passage, the highlights of the
 *   reader's notes) is Stage.tsx, a chunk fetched when the browser is idle or the tutor is opened. The panel
 *   inside is one more chunk, jim-learn/kit/tutor, fetched when first shown.
 *
 * Docked, the page keeps its full reading width: from 1280 to 1440 the course's sidebar folds to its icon rail
 * to make room (`rail`), and the lesson's contents column gives way to its button form (toc.tsx). jim-uiux
 * floats an inspector over the page below 1440; a tutor is read side by side with the text, so it never covers
 * it where both fit.
 */

export const DOCK_FROM = 1280
export const RAIL_BELOW = 1440
export const DOCK_WIDTH = { min: 360, default: 400, max: 520 } as const

function useMedia(query: string): boolean {
  const get = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches
  const [matches, setMatches] = React.useState(get)
  React.useEffect(() => {
    if (typeof window.matchMedia !== "function") return
    const mq = window.matchMedia(query)
    const on = () => setMatches(mq.matches)
    on()
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [query])
  return matches
}

/** The shortcut as this keyboard writes it. */
const TUTOR_KEY = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘J" : "Ctrl J"

const Stage = React.lazy(() => import("./Stage.tsx"))

/** The stage's chunk failing to load must not take the page down with it: the tutor is then simply not there. */
class StageBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export interface TutorHost {
  /** The panel is open as a column beside the page. */
  docked: boolean
  /** Fold the course's sidebar to its rail: the panel is docked and the window is too narrow for all three. */
  rail: boolean
  /** The reader unfolded the sidebar while it was held folded: their call, for this visit. */
  onRailExpand: () => void
  /** The sidebar's entry. */
  nav: React.ReactNode
  /** The phone top bar's entry. */
  action: React.ReactNode
  /** Attributes for the element that holds the page: what the tutor reads and where passages are picked. */
  pageProps: Record<string, string>
  /** Puts the shell beside the dock (or under the sheet). */
  frame(shell: React.ReactNode): React.ReactNode
}

const OFF: TutorHost = { docked: false, rail: false, onRailExpand: () => {}, nav: null, action: null, pageProps: {}, frame: (shell) => shell }

/**
 * The tutor's part of the shell. `desk` is the course's (null: the course has no tutor, and the shell is
 * exactly as it was); `path` the page's site path, without language. `locale` is passed in: the shell is what
 * provides the page's language to everything inside it, so a hook of the shell's own can't read it from context.
 */
export function useTutorHost(desk: TutorDesk | null, path: string, locale: Locale): TutorHost {
  const course = useCourse()
  const name = course.text(locale).nav.tutor
  const state = React.useSyncExternalStore(
    React.useCallback((l: () => void) => (desk ? desk.subscribe(l) : () => {}), [desk]),
    () => (desk ? desk.getState() : null),
    () => null,
  )
  const open = Boolean(state?.open)
  const wide = useMedia(`(min-width: ${DOCK_FROM}px)`)
  const roomy = useMedia(`(min-width: ${RAIL_BELOW}px)`)

  const widthKey = `${course.site.storageKey}:tutor-width`
  const [width, setWidth] = React.useState(() => {
    try {
      const kept = Number(localStorage.getItem(widthKey))
      return kept >= DOCK_WIDTH.min && kept <= DOCK_WIDTH.max ? kept : DOCK_WIDTH.default
    } catch {
      return DOCK_WIDTH.default
    }
  })
  const keepWidth = React.useCallback(
    (w: number) => {
      try {
        localStorage.setItem(widthKey, String(w))
      } catch {
        /* private mode: for this visit */
      }
    },
    [widthKey],
  )
  const [navPinned, setNavPinned] = React.useState(false)
  React.useEffect(() => {
    if (!open) setNavPinned(false)
  }, [open])

  // a docked panel that was open stays open across visits; a sheet never opens by itself
  React.useEffect(() => {
    if (desk && wide && desk.wasOpen() && !desk.getState().open) desk.open()
  }, [desk, wide])

  // the stage comes when the browser has nothing better to do, or at once when the tutor opens
  const [staged, setStaged] = React.useState(false)
  React.useEffect(() => {
    if (!desk || staged) return
    if (open) return setStaged(true)
    const go = () => setStaged(true)
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(go, { timeout: 3000 })
      return () => window.cancelIdleCallback(id)
    }
    const timer = setTimeout(go, 800)
    return () => clearTimeout(timer)
  }, [desk, open, staged])

  // ⌘J: open or close. Once the stage is up it gets to take a selected passage along instead.
  const shortcut = React.useRef<(() => boolean) | null>(null)
  React.useEffect(() => {
    if (!desk) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "j" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
      e.preventDefault()
      if (!shortcut.current?.()) desk.toggle()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [desk])

  if (!desk) return OFF
  const docked = open && wide
  return {
    docked,
    rail: docked && !roomy && !navPinned,
    onRailExpand: () => setNavPinned(true),
    nav: <NavItem icon={<MessageCircleQuestionMark />} label={name} active={open} onClick={() => desk.toggle()} trailing={<Kbd className="pointer-coarse:hidden">{TUTOR_KEY}</Kbd>} />,
    action: (
      <IconButton label={name} size="icon-sm" className="text-muted-foreground md:hidden" onClick={() => desk.toggle()}>
        <MessageCircleQuestionMark />
      </IconButton>
    ),
    pageProps: { "data-tutor-page": "", "data-tutor-pick": "page" },
    frame: (shell) => (
      <div className="group/tutor flex" data-tutor={docked ? "docked" : undefined}>
        <div className="min-w-0 flex-1">{shell}</div>
        {staged && (
          <StageBoundary>
            {/* while the stage arrives, a docked panel's column is already there: the page doesn't jump when it fills */}
            <React.Suspense fallback={docked ? <aside style={{ width }} className="sticky top-0 h-dvh shrink-0 self-start border-l bg-background" /> : null}>
              <Stage desk={desk} path={path} locale={locale} docked={docked} wide={wide} width={width} onWidth={setWidth} onWidthCommit={keepWidth} shortcut={shortcut} />
            </React.Suspense>
          </StageBoundary>
        )}
      </div>
    ),
  }
}
