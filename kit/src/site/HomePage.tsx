import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { ArrowRight } from "lucide-react"
import { Button } from "../ui/button.tsx"
import { Page, Section } from "../ui/page.tsx"
import { Progress } from "../ui/progress.tsx"
import { Skeleton } from "../ui/skeleton.tsx"
import { useCourse, useKitText, useLocale, useLocalePath } from "../course.tsx"
import { Link } from "../router.ts"
import { ChapterCards } from "./ChapterCard.tsx"
import { MoreCourses } from "./MoreCourses.tsx"

/** A card under 随手查: one of the course's reference pages. */
export interface Shortcut {
  to: string
  icon: LucideIcon
  title: string
  text: string
}

export interface HomePageProps {
  /** The pitch: one line, then a short paragraph. In the current language (useCopy). */
  title: React.ReactNode
  lead: React.ReactNode
  /** A live widget beside the pitch. Load it lazily: it brings the lab kit and KaTeX with it. */
  demo?: React.ReactNode
  /** Height of the space kept for the demo while it loads. */
  demoHeight?: number
  /** The course's reference pages, as cards at the end. */
  shortcuts?: Shortcut[]
}

/**
 * The home page: the pitch with "start" or "continue", progress or the course's size, a demo widget beside it;
 * then a card per chapter (ChapterCards); then the reference pages; then the series' other courses (MoreCourses).
 * The course brings the words and the demo. One with an opening of its own puts the same parts under it.
 */
export function HomePage({ title, lead, demo, demoHeight = 380, shortcuts = [] }: HomePageProps) {
  const course = useCourse()
  const progress = course.progress.useProgress()
  const t = useKitText()
  const { LESSONS, STAGES } = course.curriculum
  const minutes = LESSONS.reduce((sum, l) => sum + l.lesson.minutes, 0)
  return (
    <Page width="wide">
      <div className="grid items-start gap-x-12 gap-y-8 pb-4 pt-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pt-10">
        <div>
          <h1 className="text-display font-semibold sm:text-hero">{title}</h1>
          <p className="mt-4 max-w-md text-reading text-muted-foreground">{lead}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <StartButton />
          </div>
          {progress.started ? (
            <div className="mt-8 max-w-sm">
              <div className="mb-1.5 flex justify-between text-small text-muted-foreground">
                <span id="home-progress">{t.home.progress}</span>
                <span className="tabular">{t.home.progressCount(progress.count, progress.written)}</span>
              </div>
              <Progress value={progress.count} max={progress.written} aria-labelledby="home-progress" />
            </div>
          ) : (
            <dl className="mt-8 flex gap-8 text-small text-muted-foreground">
              {t.home.stats(STAGES.length, LESSONS.length, progress.written, Math.round(minutes / 60)).map(([n, label]) => (
                <div key={label}>
                  <dt className="tabular text-title-lg font-semibold text-foreground">{n}</dt>
                  <dd>{label}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {demo && <React.Suspense fallback={<div style={{ height: demoHeight }}><Skeleton className="size-full rounded-lg" /></div>}>{demo}</React.Suspense>}
      </div>

      <ChapterCards className="mt-10" />

      <Shortcuts items={shortcuts} />

      <MoreCourses />
    </Page>
  )
}

/** The one thing to press on a home page: start the first lesson, or go on with the next one. */
export function StartButton() {
  const { curriculum, progress } = useCourse()
  const { next, started } = progress.useProgress()
  const locale = useLocale()
  const to = useLocalePath()
  const t = useKitText()
  return (
    <Button asChild variant="primary" size="lg">
      <Link to={to(curriculum.lessonPath(next.key))}>
        {started ? t.home.resume(curriculum.lessonText(next.key, next.lesson, locale).title) : t.home.start}
        <ArrowRight />
      </Link>
    </Button>
  )
}

/** 随手查: the course's reference pages. */
export function Shortcuts({ items }: { items: Shortcut[] }) {
  const to = useLocalePath()
  const t = useKitText()
  if (!items.length) return null
  return (
    <Section title={t.home.reference}>
      {/* three reference pages sit in one row (Ohmwork), two in two (Headroom) */}
      <div className={items.length >= 3 ? "grid gap-3 sm:grid-cols-3" : "grid gap-3 sm:grid-cols-2"}>
        {items.map((s) => (
          <Link key={s.to} to={to(s.to)} className="rounded-lg border p-4 transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent">
            <div className="flex items-center gap-2">
              <s.icon className="size-5 text-muted-foreground" />
              <h3 className="text-heading font-semibold">{s.title}</h3>
            </div>
            <p className="mt-1.5 text-small text-muted-foreground">{s.text}</p>
          </Link>
        ))}
      </div>
    </Section>
  )
}
