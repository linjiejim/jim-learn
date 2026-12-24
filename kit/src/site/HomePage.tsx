import * as React from "react"
import { ArrowRight } from "lucide-react"
import { COURSES } from "../../../courses.ts"
import { cn } from "../lib/utils.ts"
import { Button } from "../ui/button.tsx"
import { Skeleton } from "../ui/skeleton.tsx"
import { useCourse, useKitText, useLocale, useLocalePath } from "../course.tsx"
import { Link } from "../router.ts"
import { ChapterCards } from "./ChapterCard.tsx"
import { AppearanceToggle, BrandMark, LanguageSwitch, SidebarToggle } from "./Shell.tsx"

export interface HomePageProps {
  /** One line the page opens with: a question, or what the course does. */
  title: React.ReactNode
  /** One short line under it, leading into the demo. */
  lead: React.ReactNode
  /** Something to do at once, the course's own. Load it lazily: it must not hold up the first line. */
  demo: React.ReactNode
  /** Height of the space kept for the demo while it loads. */
  demoHeight?: number
  /** What the reader has just seen, in one line, and what the course does with it. The start button sits under it. */
  point: { title: React.ReactNode; text: React.ReactNode }
  /** The course's reference pages, at the right of the top bar. The glossary comes last by itself, when there is one. */
  links?: { to: string; label: string }[]
}

/**
 * The home page every course shares: one line, something to try, the point of it and one button; then a card per
 * chapter; then the series' other courses in a line. The course brings the words and the thing to try, and mounts it
 * as a wide page (`<Shell wide>` with `topBar: false` on "/"): the sidebar is folded behind the button at the top left.
 */
export function HomePage({ title, lead, demo, demoHeight = 380, point, links = [] }: HomePageProps) {
  const course = useCourse()
  const progress = course.progress.useProgress()
  const t = useKitText()
  const { LESSONS } = course.curriculum
  const hours = Math.round(LESSONS.reduce((sum, l) => sum + l.lesson.minutes, 0) / 60)
  return (
    <div className="min-h-full">
      <HomeHeader links={links} />
      <main className="mx-auto w-full max-w-5xl px-4 sm:px-8">
        <section data-home="opening" className="pt-8 text-center sm:pt-14">
          <h1 className="text-balance text-display font-semibold sm:text-hero">{title}</h1>
          <p className="mt-3 text-balance text-reading text-muted-foreground">{lead}</p>
          <div className="mt-8 sm:mt-12">
            <React.Suspense fallback={<div style={{ height: demoHeight }}><Skeleton className="size-full rounded-lg" /></div>}>{demo}</React.Suspense>
          </div>
        </section>

        <section className="mx-auto max-w-xl pt-20 pb-24 text-center sm:pt-28 sm:pb-32">
          <h2 className="text-balance text-title-lg font-semibold">{point.title}</h2>
          <p className="mt-3 text-balance text-reading text-muted-foreground">{point.text}</p>
          <div className="mt-8">
            <StartButton />
          </div>
          {progress.started && <p className="tabular mt-3 text-small text-muted-foreground">{t.home.progressCount(progress.count, progress.written)}</p>}
        </section>

        <section data-home="chapters" aria-labelledby="contents" className="pb-24">
          <h2 id="contents" className="text-title font-semibold">
            {t.home.contents}
            <span className="tabular ml-2 text-body font-normal text-muted-foreground">{t.home.size(LESSONS.length, progress.written, hours)}</span>
          </h2>
          <ChapterCards className="mt-5" />
        </section>
      </main>
      <SeriesLine className="mx-auto w-full max-w-5xl px-4 pb-10 sm:px-8" />
    </div>
  )
}

/** The home page's own top bar, since the shell's is off there: the folded sidebar, the brand, the reference pages. */
function HomeHeader({ links }: { links: { to: string; label: string }[] }) {
  const { site, glossary } = useCourse()
  const to = useLocalePath()
  const t = useKitText()
  return (
    <header data-home="bar" className="flex h-14 items-center gap-1 px-3 sm:px-5">
      <SidebarToggle />
      <span className="ml-1 flex items-center gap-2 text-body font-semibold">
        <BrandMark className="size-5" />
        {site.name}
      </span>
      <nav className="ml-auto flex items-center gap-1 max-sm:hidden">
        {[...links, ...(glossary.length ? [{ to: "/glossary", label: t.nav.glossary }] : [])].map((l) => (
          <Link key={l.to} to={to(l.to)} className="rounded-md px-2 py-1 text-body text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground">
            {l.label}
          </Link>
        ))}
      </nav>
      <span className="flex items-center gap-1 max-sm:ml-auto">
        <LanguageSwitch />
        <AppearanceToggle />
      </span>
    </header>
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

/** The series' other courses that are out, in one line. MoreCourses says the same with cards. */
function SeriesLine({ className }: { className?: string }) {
  const { site } = useCourse()
  const locale = useLocale()
  const t = useKitText()
  const others = COURSES.filter((c) => c.id !== site.accountApp && c.status === "live")
  if (!others.length) return null
  return (
    <footer className={cn("flex flex-wrap gap-x-5 gap-y-2 text-small text-muted-foreground", className)}>
      <span>{t.more.series}</span>
      {others.map((c) => (
        <a key={c.id} href={(locale === "en" && c.urlEn) || c.url} className="underline decoration-input underline-offset-4 transition-colors duration-(--duration-fast) hover:text-foreground hover:decoration-foreground">
          {c.name}
          {t.more.comma}
          {locale === "en" ? c.subtitleEn : c.subtitle}
        </a>
      ))}
    </footer>
  )
}
