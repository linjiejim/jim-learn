import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { Check } from "lucide-react"
import { cn } from "../lib/utils.ts"
import { useCourse, useKitText } from "../course.tsx"
import type { ChapterArt } from "../drawings.ts"
import { Link } from "../router.ts"

/** The cards of a chapter, one to a row. Wraps <LessonCard>s: they lay themselves out by this list's width. */
export function LessonCards({ children }: { children: React.ReactNode }) {
  return (
    <div className="@container">
      <ol className="grid gap-4">{children}</ol>
    </div>
  )
}

export interface LessonCardProps {
  /** Where it leads, as the router takes it. */
  to: string
  /** What stands in the small disc before the title: the lesson's number, or an icon for its kind. Done: a tick. */
  mark: React.ReactNode
  title: string
  summary: string
  /** The line under the summary: level, length, kind. */
  meta?: React.ReactNode
  done?: boolean
  /** Listed but not written yet: the title steps back. Say so in `meta` too. */
  draft?: boolean
  /**
   * SVG content for the 320 × 180 canvas (useChapterArt). Null keeps the canvas empty while the drawing is on its
   * way; left out, the card is words only.
   */
  art?: React.ReactNode
  /** The pointer or the keyboard is on it: fetch what it opens. */
  onPreload?: () => void
  /** The row's own id and classes, for a page that is linked to at one lesson. */
  id?: string
  className?: string
}

/**
 * One lesson as a card the width of the page: the drawing of its idea on the left, what it teaches on the right, half
 * each. Where there is no room for both, the drawing goes on top.
 */
export function LessonCard({ to, mark, title, summary, meta, done, draft, art, onPreload, id, className }: LessonCardProps) {
  const t = useKitText()
  return (
    <li id={id} className={className}>
      <Link
        to={to}
        onPointerEnter={onPreload}
        onFocus={onPreload}
        className={cn("grid overflow-hidden rounded-lg border bg-card transition-colors duration-(--duration-fast) hover:bg-accent", art !== undefined && "@md:grid-cols-2")}
      >
        {art !== undefined && (
          <span className="grid items-center border-b bg-sunken @md:border-r @md:border-b-0">
            <svg viewBox="0 0 320 180" aria-hidden data-art className="block w-full">
              {art}
            </svg>
          </span>
        )}
        <span className="flex flex-col justify-center p-4 @md:p-5">
          <span className="flex items-start gap-2">
            <span
              className={cn(
                "tabular mt-px grid size-5 shrink-0 place-items-center rounded-full text-caption font-medium [&_svg]:size-3",
                done ? "bg-success-subtle text-success" : "bg-muted text-muted-foreground",
              )}
            >
              {done ? <Check aria-label={t.lesson.done} /> : mark}
            </span>
            <span className={cn("min-w-0 flex-1 text-body font-medium", draft && "text-muted-foreground")}>{title}</span>
          </span>
          <span className="mt-1.5 text-small text-muted-foreground">{summary}</span>
          {meta && <span className="flex flex-wrap items-center gap-2 pt-3 text-caption text-faint-foreground">{meta}</span>}
        </span>
      </Link>
    </li>
  )
}

/** Stands in for a drawing that doesn't exist yet: the outline of a sheet with the chapter's icon on it. */
function Undrawn({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <g className="text-foreground" opacity={0.3}>
      <rect x={104} y={42} width={112} height={96} rx={8} fill="none" stroke="currentColor" strokeWidth={1.25} strokeDasharray="3 4" />
      <Icon x={144} y={74} size={32} strokeWidth={1.5} />
    </g>
  )
}

/**
 * A chapter's drawings, as <LessonCard art> takes them: ask for each lesson by its slug. They are fetched when the
 * page opens, or once `wanted`; a lesson without one gets the chapter's icon on a blank sheet, a chapter without any
 * gets no canvases.
 */
export function useChapterArt(chapterId: string, icon: LucideIcon, wanted = true): (slug: string) => React.ReactNode {
  const { art } = useCourse()
  const [fetched, setFetched] = React.useState<{ chapterId: string; art: ChapterArt | undefined }>()
  React.useEffect(() => {
    if (!wanted) return
    let current = true
    void art.load(chapterId).then((drawings) => current && setFetched({ chapterId, art: drawings }))
    return () => {
      current = false
    }
  }, [art, chapterId, wanted])
  if (!art.has(chapterId)) return () => undefined
  const drawings = art.get(chapterId)
  if (!drawings && fetched?.chapterId !== chapterId) return () => null
  return (slug) => drawings?.[slug] ?? <Undrawn icon={icon} />
}

/**
 * The one drawing that stands for a chapter (`cover`), for a card among many: fetched when the card, which takes the
 * ref, comes near the screen. A chapter that has none yet gets its icon on a blank sheet.
 */
export function useCoverArt<T extends Element>(chapterId: string, icon: LucideIcon, cover: string): [React.RefObject<T | null>, React.ReactNode] {
  const ref = React.useRef<T>(null)
  const [near, setNear] = React.useState(false)
  React.useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === "undefined") return setNear(true)
    // a wide page scrolls inside the shell, which rootMargin alone does not reach past
    const io = new IntersectionObserver(([entry]) => entry!.isIntersecting && setNear(true), { rootMargin: "300px", scrollMargin: "300px" })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const drawing = useChapterArt(chapterId, icon, near)(cover)
  return [ref, drawing === undefined ? <Undrawn icon={icon} /> : drawing]
}
