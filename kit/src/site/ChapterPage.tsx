import { Check, ChevronRight } from "lucide-react"
import { Badge } from "../ui/badge.tsx"
import { Button } from "../ui/button.tsx"
import { Page, PageHeader } from "../ui/page.tsx"
import { StateView } from "../ui/state.tsx"
import { useCourse, useKitText, useLocale, useLocalePath } from "../course.tsx"
import { LEVEL_TONE } from "../curriculum.ts"
import { Link, useNavigate, useParams } from "../router.ts"

/** One chapter: its lessons in order, each with what it teaches. The page to skim when reviewing. Route: learn/:chapterId. */
export function ChapterPage() {
  const { chapterId } = useParams()
  const navigate = useNavigate()
  const course = useCourse()
  const progress = course.progress.useProgress()
  const locale = useLocale()
  const to = useLocalePath()
  const t = useKitText()
  const { chapterText, findChapter, lessonPath, lessonText, levelText, stageText } = course.curriculum
  const found = findChapter(chapterId)
  if (!found) {
    return (
      <Page width="narrow">
        <StateView kind="empty" title={t.chapter.missing} action={<Button onClick={() => navigate(to("/"))}>{t.notFound.backHome}</Button>} />
      </Page>
    )
  }
  const { chapter, stage } = found
  const done = progress.chapterCount(chapter)
  return (
    <Page width="narrow">
      <div className="mb-1 text-small text-muted-foreground">{stageText(stage, locale).title}</div>
      <PageHeader
        title={chapterText(chapter, locale).title}
        info={chapterText(chapter, locale).summary}
        actions={<span className="tabular text-small text-muted-foreground">{t.chapter.progress(done, chapter.lessons.length)}</span>}
      />
      <ol className="overflow-hidden rounded-lg border">
        {chapter.lessons.map((lesson, i) => {
          const key = `${chapter.id}/${lesson.slug}`
          const isDone = progress.isDone(key)
          const written = course.isWritten(key)
          const words = lessonText(key, lesson, locale)
          return (
            <li key={key} className="border-b last:border-b-0">
              <Link
                to={to(lessonPath(key))}
                onPointerEnter={() => course.preloadLesson(key, locale)}
                onFocus={() => course.preloadLesson(key, locale)}
                className="flex items-center gap-3 px-4 py-3 transition-colors duration-(--duration-fast) hover:bg-accent"
              >
                <span
                  className={
                    isDone
                      ? "grid size-6 shrink-0 place-items-center rounded-full bg-success-subtle text-success [&_svg]:size-3.5"
                      : "tabular grid size-6 shrink-0 place-items-center rounded-full bg-muted text-caption font-medium text-muted-foreground"
                  }
                >
                  {isDone ? <Check aria-label={t.lesson.done} /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={written ? "text-body font-medium" : "text-body font-medium text-muted-foreground"}>{words.title}</span>
                    <Badge tone={LEVEL_TONE[lesson.level]}>{levelText(lesson.level, locale)}</Badge>
                    {!written && <Badge>{t.lesson.draft}</Badge>}
                  </span>
                  <span className="mt-0.5 block text-small text-muted-foreground">{words.summary}</span>
                </span>
                <span className="tabular shrink-0 text-caption text-faint-foreground max-sm:hidden">{t.chapter.minutes(lesson.minutes)}</span>
                <ChevronRight className="size-4 shrink-0 text-faint-foreground" />
              </Link>
            </li>
          )
        })}
      </ol>
    </Page>
  )
}
