import { Badge } from "../ui/badge.tsx"
import { Button } from "../ui/button.tsx"
import { Page, PageHeader } from "../ui/page.tsx"
import { StateView } from "../ui/state.tsx"
import { useCourse, useKitText, useLocale, useLocalePath } from "../course.tsx"
import { LEVEL_TONE, type Chapter, type Stage } from "../curriculum.ts"
import { useNavigate, useParams } from "../router.ts"
import { LessonCard, LessonCards, useChapterArt } from "./LessonCard.tsx"

/** One chapter: its lessons in order, a card to a row, each with its drawing and what it teaches. The page to skim when reviewing. Route: learn/:chapterId. */
export function ChapterPage() {
  const { chapterId } = useParams()
  const navigate = useNavigate()
  const course = useCourse()
  const to = useLocalePath()
  const t = useKitText()
  const found = course.curriculum.findChapter(chapterId)
  if (!found) {
    return (
      <Page width="narrow">
        <StateView kind="empty" title={t.chapter.missing} action={<Button onClick={() => navigate(to("/"))}>{t.notFound.backHome}</Button>} />
      </Page>
    )
  }
  return <ChapterLessons {...found} />
}

function ChapterLessons({ chapter, stage }: { chapter: Chapter; stage: Stage }) {
  const course = useCourse()
  const progress = course.progress.useProgress()
  const locale = useLocale()
  const to = useLocalePath()
  const t = useKitText()
  const art = useChapterArt(chapter.id, chapter.icon)
  const { chapterText, lessonPath, lessonText, levelText, stageText } = course.curriculum
  return (
    <Page width="narrow">
      <div className="mb-1 text-small text-muted-foreground">{stageText(stage, locale).title}</div>
      <PageHeader
        title={chapterText(chapter, locale).title}
        info={chapterText(chapter, locale).summary}
        actions={<span className="tabular text-small text-muted-foreground">{t.chapter.progress(progress.chapterCount(chapter), chapter.lessons.length)}</span>}
      />
      <LessonCards>
        {chapter.lessons.map((lesson, i) => {
          const key = `${chapter.id}/${lesson.slug}`
          const written = course.isWritten(key)
          const { title, summary } = lessonText(key, lesson, locale)
          return (
            <LessonCard
              key={key}
              to={to(lessonPath(key))}
              mark={i + 1}
              title={title}
              summary={summary}
              done={progress.isDone(key)}
              draft={!written}
              art={art(lesson.slug)}
              onPreload={() => course.preloadLesson(key, locale)}
              meta={
                <>
                  <Badge tone={LEVEL_TONE[lesson.level]}>{levelText(lesson.level, locale)}</Badge>
                  {!written && <Badge>{t.lesson.draft}</Badge>}
                  <span className="tabular">{t.chapter.minutes(lesson.minutes)}</span>
                </>
              }
            />
          )
        })}
      </LessonCards>
    </Page>
  )
}
