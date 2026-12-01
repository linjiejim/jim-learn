import * as React from "react"
import { MDXProvider } from "@mdx-js/react"
import type { MDXComponents } from "mdx/types"
import { ArrowLeft, ArrowRight, Check, Clock, User } from "lucide-react"
import { Badge } from "../ui/badge.tsx"
import { Button } from "../ui/button.tsx"
import { Page } from "../ui/page.tsx"
import { Skeleton } from "../ui/skeleton.tsx"
import { StateView } from "../ui/state.tsx"
import { useDelayedFlag } from "../lib/use-delayed-flag.ts"
import { watchEdgeFades } from "../lib/edge-fade.ts"
import { useCourse, useKitText, useLocale, useLocalePath } from "../course.tsx"
import { LEVEL_TONE } from "../curriculum.ts"
import { TocContext, mdxComponents } from "../mdx.tsx"
import { Link, useNavigate, useParams } from "../router.ts"
import { ShareButton } from "./ShareButton.tsx"
import { TocAside, TocButton, useToc } from "./toc.tsx"

/** What the lesson body looks like while its chunk loads: paragraphs, then a widget card. Appears after 300ms. */
function LessonSkeleton() {
  const shown = useDelayedFlag(true)
  const t = useKitText()
  if (!shown) return <div className="min-h-64" aria-busy="true" />
  return (
    <div aria-busy="true" aria-label={t.lesson.loading} className="flex flex-col gap-3">
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="mt-6 h-6 w-40" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="mt-6 h-72 w-full rounded-lg" />
    </div>
  )
}

class LessonBoundary extends React.Component<{ children: React.ReactNode; resetKey: string; title: string; description: string }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false })
  }
  render() {
    if (this.state.failed) {
      return <StateView kind="error" title={this.props.title} description={this.props.description} onRetry={() => window.location.reload()} />
    }
    return this.props.children
  }
}

/** The kit's MDX components with the course's own on top. */
export function useMdxComponents(): MDXComponents {
  const { extraMdx } = useCourse()
  return React.useMemo(() => ({ ...mdxComponents, ...extraMdx }), [extraMdx])
}

/**
 * One lesson: where it sits, its title and meta, the film, the text, and the two-row footer (sign in, share,
 * done; previous, next). Route it at learn/:chapterId/:lessonSlug.
 */
export function LessonPage() {
  const { chapterId, lessonSlug } = useParams()
  const navigate = useNavigate()
  const course = useCourse()
  const progress = course.progress.useProgress()
  const auth = course.account.useAuth()
  const locale = useLocale()
  const to = useLocalePath()
  const t = useKitText()
  const components = useMdxComponents()
  const { LESSONS, chapterPath, chapterText, findLesson, lessonPath, lessonText, levelText } = course.curriculum
  const ref = findLesson(chapterId, lessonSlug)
  const { toc, api: tocApi } = useToc()

  // tables, formulas and wide pictures scroll sideways on a phone: fade the edge that hides more
  const body = React.useRef<HTMLDivElement>(null)
  const found = ref != null
  React.useEffect(() => (found && body.current ? watchEdgeFades(body.current) : undefined), [found])

  // the lessons either side are the likely next clicks: fetch them while the reader reads
  const at = ref?.index
  React.useEffect(() => {
    if (at == null) return
    return course.preloadWhenIdle([LESSONS[at + 1]?.key, LESSONS[at - 1]?.key].filter((k): k is string => !!k), locale)
  }, [at, locale, course, LESSONS])

  if (!ref) {
    return (
      <Page width="narrow">
        <StateView kind="empty" title={t.lesson.missingTitle} description={t.lesson.missingBody} action={<Button onClick={() => navigate(to("/"))}>{t.lesson.backHome}</Button>} />
      </Page>
    )
  }

  const { lesson, chapter, key, index } = ref
  const words = lessonText(key, lesson, locale)
  const text = course.lessonComponent(key, locale)
  const Content = text?.Content
  const Film = course.lessonFilm(key, locale)
  const prev = LESSONS[index - 1]
  const next = LESSONS[index + 1]
  const done = progress.isDone(key)

  return (
    // the article and its contents column centre as one group, so the column stays beside the text
    // data-lesson: which lesson is on screen (the layout audit waits for it after each navigation)
    <div data-lesson={key} className="flex justify-center">
      <Page width="narrow" className="mx-0 min-w-0">
        <nav aria-label={t.lesson.where} className="mb-3 text-small text-muted-foreground">
          <Link to={to(chapterPath(chapter.id))} className="hover:text-foreground">
            {chapterText(chapter, locale).title}
          </Link>
          <span className="mx-1.5 text-faint-foreground">/</span>
          <span className="tabular">{t.lesson.position(chapter.lessons.indexOf(lesson) + 1, chapter.lessons.length)}</span>
        </nav>
        <h1 className="text-display font-semibold">{words.title}</h1>
        <div className="mb-8 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-small text-muted-foreground">
          <Badge tone={LEVEL_TONE[lesson.level]}>{levelText(lesson.level, locale)}</Badge>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" />
            {t.lesson.minutes(lesson.minutes)}
          </span>
          {done && (
            <span className="inline-flex items-center gap-1 text-success">
              <Check className="size-3.5" />
              {t.lesson.done}
            </span>
          )}
          <TocButton toc={toc} />
        </div>

        <div ref={body}>
          {Film && (
            <div className="mb-10">
              <LessonBoundary resetKey={key} title={t.lesson.filmLoadFailed} description={t.lesson.checkNetwork}>
                <React.Suspense fallback={<div aria-busy="true" aria-label={t.lesson.filmLoading} className="aspect-video rounded-lg border bg-sunken" />}>
                  <Film key={key} />
                </React.Suspense>
              </LessonBoundary>
            </div>
          )}

          {text && !text.translated && t.lesson.untranslated && <p className="mb-8 rounded-lg bg-sunken px-4 py-3 text-small text-muted-foreground">{t.lesson.untranslated}</p>}
          {Content ? (
            <LessonBoundary resetKey={key} title={t.lesson.loadFailed} description={t.lesson.checkNetwork}>
              <React.Suspense fallback={<LessonSkeleton />}>
                <TocContext.Provider value={tocApi}>
                  <MDXProvider components={components}>
                    <article key={key} className="lesson">
                      <Content />
                    </article>
                  </MDXProvider>
                </TocContext.Provider>
              </React.Suspense>
            </LessonBoundary>
          ) : (
            // data-draft: the layout audit skips a lesson that isn't written yet
            <div data-draft>
              <StateView kind="empty" title={t.lesson.draftTitle} description={t.lesson.draftBody(words.summary)} />
            </div>
          )}
        </div>

        {/*
          Two rows on every width, each pushed to both edges:
            登录  分享 ……………… 完成本课
            ← 上一课 ……………… 下一课 →
          At the end of the lesson, never in the way while reading. Sign-in is for guests only: one quiet
          button, nothing pops up; signing in is the reader's call. A lesson still being written has nothing
          to finish.
        */}
        <footer className="mt-12 flex max-w-[680px] flex-col gap-3 border-t pt-6">
          <div className="flex items-center gap-1">
            {/* -ml-2.5: a borderless button's text lines up with the edge, not its padding */}
            {auth.status === "guest" && (
              <Button variant="ghost" size="sm" className="-ml-2.5 text-muted-foreground" onClick={() => void course.account.startLogin()}>
                <User />
                {t.lesson.signIn}
              </Button>
            )}
            <ShareButton path={to(lessonPath(key))} title={`${words.title} · ${course.site.name}`} text={words.summary} className={auth.status === "guest" ? undefined : "-ml-2.5"} />
            {/* one toggle: 已学完 says where you are, and a click takes it back */}
            {!Content ? null : done ? (
              <Button variant="ghost" aria-pressed className="-mr-3 ml-auto" onClick={() => course.progress.setLessonDone(key, false)}>
                <Check className="text-success" />
                {t.lesson.done}
              </Button>
            ) : (
              <Button variant="primary" aria-pressed={false} className="ml-auto" onClick={() => course.progress.setLessonDone(key, true)}>
                <Check />
                {t.lesson.markDone}
              </Button>
            )}
          </div>
          {(prev || next) && (
            <div className="flex items-center gap-2">
              {prev && (
                <Button asChild variant="ghost" className="-ml-3">
                  <Link to={to(lessonPath(prev.key))}>
                    <ArrowLeft />
                    {t.lesson.prev}
                  </Link>
                </Button>
              )}
              {next && (
                <Button asChild variant={done ? "primary" : "secondary"} className="ml-auto">
                  <Link to={to(lessonPath(next.key))}>
                    {t.lesson.next}
                    <ArrowRight />
                  </Link>
                </Button>
              )}
            </div>
          )}
        </footer>
      </Page>

      <TocAside toc={toc} />
    </div>
  )
}
