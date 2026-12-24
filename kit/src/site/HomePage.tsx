import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { ArrowRight } from "lucide-react"
import { Button } from "../ui/button.tsx"
import { Page, Section } from "../ui/page.tsx"
import { Progress } from "../ui/progress.tsx"
import { Skeleton } from "../ui/skeleton.tsx"
import { useCourse, useKitText, useLocale, useLocalePath } from "../course.tsx"
import { Link } from "../router.ts"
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
 * then every stage with its chapter cards; then the reference pages; then the series' other courses (MoreCourses).
 * The course brings the words and the demo.
 */
export function HomePage({ title, lead, demo, demoHeight = 380, shortcuts = [] }: HomePageProps) {
  const course = useCourse()
  const progress = course.progress.useProgress()
  const locale = useLocale()
  const to = useLocalePath()
  const t = useKitText()
  const { LESSONS, STAGES, chapterPath, chapterText, lessonPath, lessonText, stageText } = course.curriculum
  const next = progress.next
  const minutes = LESSONS.reduce((sum, l) => sum + l.lesson.minutes, 0)
  return (
    <Page width="wide">
      <div className="grid items-start gap-x-12 gap-y-8 pb-4 pt-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pt-10">
        <div>
          <h1 className="text-display font-semibold sm:text-hero">{title}</h1>
          <p className="mt-4 max-w-md text-reading text-muted-foreground">{lead}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button asChild variant="primary" size="lg">
              <Link to={to(lessonPath(next.key))}>
                {progress.started ? t.home.resume(lessonText(next.key, next.lesson, locale).title) : t.home.start}
                <ArrowRight />
              </Link>
            </Button>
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

      {STAGES.map((stage) => {
        const words = stageText(stage, locale)
        return (
          <Section key={stage.id} title={words.title}>
            <p className="-mt-2 mb-3 max-w-2xl text-body text-muted-foreground">{words.summary}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stage.chapters.map((chapter) => {
                const done = progress.chapterCount(chapter)
                const chapterWords = chapterText(chapter, locale)
                return (
                  <Link key={chapter.id} to={to(chapterPath(chapter.id))} onPointerEnter={() => void course.art.load(chapter.id)} onFocus={() => void course.art.load(chapter.id)} className="flex flex-col rounded-lg border p-4 transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent">
                    <div className="flex items-center gap-2">
                      <chapter.icon className="size-5 text-muted-foreground" />
                      <h3 className="flex-1 text-heading font-semibold">{chapterWords.title}</h3>
                      <span className="tabular text-caption text-faint-foreground">
                        {done}/{chapter.lessons.length}
                      </span>
                    </div>
                    <p className="mt-1.5 text-small text-muted-foreground">{chapterWords.summary}</p>
                    <ul className="mt-3 flex flex-col gap-0.5 text-small text-muted-foreground">
                      {chapter.lessons.map((lesson) => {
                        const key = `${chapter.id}/${lesson.slug}`
                        return (
                          <li key={lesson.slug} className={course.isWritten(key) ? "flex items-center gap-2" : "flex items-center gap-2 text-faint-foreground"}>
                            <span aria-hidden className={progress.isDone(key) ? "size-1.5 rounded-full bg-success" : "size-1.5 rounded-full bg-input"} />
                            <span className="truncate">{lessonText(key, lesson, locale).title}</span>
                          </li>
                        )
                      })}
                    </ul>
                  </Link>
                )
              })}
            </div>
          </Section>
        )
      })}

      {shortcuts.length > 0 && (
        <Section title={t.home.reference}>
          {/* three reference pages sit in one row (Ohmwork), two in two (Headroom) */}
          <div className={shortcuts.length >= 3 ? "grid gap-3 sm:grid-cols-3" : "grid gap-3 sm:grid-cols-2"}>
            {shortcuts.map((s) => (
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
      )}

      <MoreCourses />
    </Page>
  )
}
