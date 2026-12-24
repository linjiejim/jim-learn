import * as React from "react"
import { Check } from "lucide-react"
import { cn } from "../lib/utils.ts"
import { useCourse, useKitText, useLocale, useLocalePath } from "../course.tsx"
import type { Chapter, Stage } from "../curriculum.ts"
import { Link } from "../router.ts"
import { Badge } from "../ui/badge.tsx"
import { useCoverArt } from "./LessonCard.tsx"

/** The cards of a course's chapters. Wraps <ChapterCard>s: they lay themselves out by this grid's width. */
export function ChapterGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("@container", className)}>
      <ul className="grid gap-3 @xl:grid-cols-2 @xl:gap-4 @4xl:grid-cols-3 @6xl:grid-cols-4">{children}</ul>
    </div>
  )
}

export interface ChapterCardProps {
  /** Where it leads, as the router takes it. */
  to: string
  title: string
  /** What the chapter is about, in one sentence: two lines on the card. */
  line: string
  /** The stage it belongs to, small above the title. */
  kicker?: string
  /** Five or six words from the chapter. They drift over the drawing while the card is pointed at. */
  terms?: string[]
  /** SVG content for the 320 × 180 canvas. Null keeps the canvas empty while the drawing is on its way. */
  art?: React.ReactNode
  /** Lessons finished, of how many. Shown once there is a first one. */
  done?: number
  total?: number
  /** Nothing in the chapter is written yet. */
  draft?: boolean
  /** The pointer or the keyboard is on it: fetch what it opens. */
  onPreload?: () => void
  /** The card itself, for useCoverArt. */
  ref?: React.Ref<HTMLLIElement>
  /** The card's own id, for a page that is linked to at one stage. */
  id?: string
}

/**
 * One chapter on the home page: its drawing, its name and one sentence. Pointed at, or reached with the keyboard, the
 * drawing steps back and the chapter's words drift in front of it. A finger gets the card as it is, and the chapter.
 */
export function ChapterCard({ to, title, line, kicker, terms, art, done = 0, total = 0, draft, onPreload, ref, id }: ChapterCardProps) {
  const t = useKitText()
  const [adrift, setAdrift] = React.useState(false)
  const words = !!terms?.length
  return (
    <li ref={ref} id={id} className="flex scroll-mt-20">
      <Link
        to={to}
        onPointerEnter={(e) => {
          onPreload?.()
          if (words && e.pointerType !== "touch") setAdrift(true)
        }}
        onPointerLeave={() => setAdrift(false)}
        onFocus={(e) => {
          onPreload?.()
          if (words && e.currentTarget.matches(":focus-visible")) setAdrift(true)
        }}
        onBlur={() => setAdrift(false)}
        className="grid w-full grid-cols-[2fr_3fr] overflow-hidden rounded-lg border bg-card transition-colors duration-(--duration-fast) hover:border-input @xl:flex @xl:flex-col"
      >
        <span className="relative grid items-center overflow-hidden border-r bg-sunken @xl:border-r-0 @xl:border-b">
          <svg viewBox="0 0 320 180" aria-hidden data-art className={cn("block w-full transition-opacity duration-(--duration-slow) ease-out", adrift && "@xl:opacity-10")}>
            {art}
          </svg>
          {words && <Drift words={terms} on={adrift} />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col justify-center px-4 py-3 @xl:justify-start @xl:py-3.5">
          {kicker && <span className="mb-0.5 truncate text-caption text-faint-foreground @max-xl:hidden">{kicker}</span>}
          <span className="flex items-baseline gap-2">
            <span className="min-w-0 flex-1 text-body font-semibold">{title}</span>
            {draft && <Badge>{t.lesson.draft}</Badge>}
            {done > 0 &&
              (done >= total ? (
                <Check aria-label={t.lesson.done} className="size-3.5 shrink-0 self-center text-success" />
              ) : (
                <span className="tabular shrink-0 text-caption text-faint-foreground">
                  {done}/{total}
                </span>
              ))}
          </span>
          <span className="mt-1 text-small text-muted-foreground">{line}</span>
        </span>
      </Link>
    </li>
  )
}

const calm = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** How far a word wanders from its place, and the room kept between two of them. */
const ROAM = 5
const APART = 2 * ROAM + 4

/**
 * Words drifting in a box. Each time they come they take new places, as far from each other as the box allows; one
 * that finds no room stays out. Decoration: the chapter page says it all in order, so readers aren't told.
 */
function Drift({ words, on }: { words: string[]; on: boolean }) {
  const box = React.useRef<HTMLSpanElement>(null)
  // they stay in the page until they have faded out
  const [here, setHere] = React.useState(false)
  const moves = React.useRef<Animation[]>([])
  if (on && !here) setHere(true)

  React.useLayoutEffect(() => {
    const el = box.current
    if (!el || !here) return
    if (!on) {
      const out = el.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" })
      if (!out) return setHere(false)
      out.onfinish = () => setHere(false)
      return () => out.cancel()
    }
    // back before they were gone: what they were doing is held still, and would show again under the new fade
    moves.current.forEach((a) => a.cancel())
    const taken: { x: number; y: number; w: number; h: number }[] = []
    moves.current = ([...el.children] as HTMLElement[]).flatMap((word, i) => {
      const w = word.offsetWidth
      const h = word.offsetHeight
      const across = el.clientWidth - w - 2 * APART
      const down = el.clientHeight - h - 2 * APART
      let best: { x: number; y: number; gap: number } | undefined
      for (let n = 0; n < 40 && across > 0 && down > 0; n++) {
        const x = APART + Math.random() * across
        const y = APART + Math.random() * down
        // how clear of the others: the wider of the two gaps, to the nearest one
        const gap = Math.min(...taken.map((o) => Math.max(o.x - x - w, x - o.x - o.w, o.y - y - h, y - o.y - o.h)), 1000)
        if (gap >= APART && (!best || gap > best.gap)) best = { x, y, gap }
      }
      word.style.visibility = best ? "visible" : "hidden"
      if (!best) return []
      taken.push({ ...best, w, h })
      word.style.left = `${best.x}px`
      word.style.top = `${best.y}px`
      const fade = word.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 350, delay: 120 + i * 60, fill: "backwards" })
      const turn = Math.random() * 2 * Math.PI
      const roam = calm()
        ? undefined
        : word.animate?.([{ translate: "0 0" }, { translate: `${(Math.cos(turn) * ROAM).toFixed(1)}px ${(Math.sin(turn) * ROAM).toFixed(1)}px` }], { duration: 2400 + Math.random() * 1600, direction: "alternate", iterations: Infinity, easing: "ease-in-out" })
      return [fade, roam].filter((a) => a !== undefined)
    })
    return () => moves.current.forEach((a) => a.pause())
  }, [on, here])

  if (!here) return null
  return (
    <span ref={box} aria-hidden data-drift className="pointer-events-none absolute inset-0 hidden @xl:block">
      {words.map((word, i) => (
        <span key={word} className={cn("absolute top-0 left-0 whitespace-nowrap", i < 2 ? "text-body font-medium text-foreground" : "text-small text-muted-foreground")}>
          {word}
        </span>
      ))}
    </span>
  )
}

/**
 * Every chapter of the course as a card, in order, the stages running on in one grid. The part of the home page below
 * a course's own opening. Each chapter's drawing (its `cover`) is fetched as its card comes near the screen.
 */
export function ChapterCards({ className }: { className?: string }) {
  const { STAGES } = useCourse().curriculum
  return (
    <ChapterGrid className={className}>
      {STAGES.flatMap((stage) => stage.chapters.map((chapter) => <OneChapter key={chapter.id} chapter={chapter} stage={stage} />))}
    </ChapterGrid>
  )
}

function OneChapter({ chapter, stage }: { chapter: Chapter; stage: Stage }) {
  const course = useCourse()
  const progress = course.progress.useProgress()
  const locale = useLocale()
  const to = useLocalePath()
  const { chapterPath, chapterText, stageText } = course.curriculum
  const { title, summary, terms } = chapterText(chapter, locale)
  const [ref, art] = useCoverArt<HTMLLIElement>(chapter.id, chapter.icon, chapter.cover ?? chapter.lessons[0]?.slug ?? "")
  return (
    <ChapterCard
      ref={ref}
      to={to(chapterPath(chapter.id))}
      title={title}
      line={summary}
      kicker={stageText(stage, locale).title}
      terms={terms}
      art={art}
      done={progress.chapterCount(chapter)}
      total={chapter.lessons.length}
      draft={!chapter.lessons.some((l) => course.isWritten(`${chapter.id}/${l.slug}`))}
      onPreload={() => void course.art.load(chapter.id)}
    />
  )
}
