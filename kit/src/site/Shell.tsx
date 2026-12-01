import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { BookA, Circle, CircleCheck, CircleDashed, CloudOff, Home, Moon, Search, Sun, User } from "lucide-react"
import { AppShell, NavGroup, NavItem } from "../ui/app-shell.tsx"
import { CommandGroup, CommandItem, CommandPalette, useCommandPalette } from "../ui/command-palette.tsx"
import { IconButton } from "../ui/button.tsx"
import { Kbd } from "../ui/kbd.tsx"
import { notify } from "../ui/toast.tsx"
import { resolveAppearance, useAppearance } from "../lib/appearance.ts"
import { configureStrings, en as stringsEn, zh as stringsZh } from "../lib/strings.ts"
import { AccountDialog } from "../account/AccountDialog.tsx"
import { LocaleContext, useCourse, useKitText, useLocale, useLocalePath } from "../course.tsx"
import { glossaryText } from "../glossary.ts"
import { LANG_TAG, LOCALE_NAME, localeOf, stripLocale, withLocale, type Locale } from "../locale.ts"
import { Outlet, useLocation, useNavigate } from "../router.ts"

/** A page of the course's own, at the top of the sidebar and in ⌘K (工具箱, 速查…), in the current language. */
export interface NavPage {
  path: string
  label: string
  icon: LucideIcon
  keywords?: string[]
}

/** A group of ⌘K results after the lessons and pages (a course's tools, its reference sections). */
export interface SearchGroup {
  heading: string
  items: { value: string; label: string; to: string; icon: React.ReactNode; hint?: string; keywords?: string[] }[]
}

export interface ShellProps {
  /** The course's own pages after 首页, in the language asked for. 术语表 follows them when the course has a glossary. */
  pages?: (locale: Locale) => NavPage[]
  /** ⌘K groups between 页面 and 术语. Its placeholder is the kit's `search.placeholder` (defineCourse `text`). */
  search?: (locale: Locale) => SearchGroup[]
  /**
   * Replace the curriculum in the sidebar: a course whose catalogue has another shape (Turnery's main line and
   * electives) keeps its own list and still gets the rest of the shell.
   */
  sidebar?: React.ReactNode
}

/** The course's mark: its stroke (site.mark) on a filled rounded square. */
export function BrandMark({ className }: { className?: string }) {
  const { site } = useCourse()
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <rect width="24" height="24" rx="6" fill="currentColor" />
      <path d={site.mark} fill="none" stroke="var(--background)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Brand() {
  const navigate = useNavigate()
  const to = useLocalePath()
  const { site } = useCourse()
  return (
    <button type="button" onClick={() => navigate(to("/"))} className="flex items-center gap-2 rounded-md px-1 text-body font-semibold">
      <BrandMark className="size-5 shrink-0" />
      {site.name}
    </button>
  )
}

/** 首页, the course's pages, 术语表: the top of the sidebar and ⌘K's 页面. */
function usePages(props: ShellProps): NavPage[] {
  const locale = useLocale()
  const { nav } = useKitText()
  const { glossary } = useCourse()
  return [
    { path: "/", label: nav.home, icon: Home, keywords: nav.homeKeywords },
    ...(props.pages?.(locale) ?? []),
    ...(glossary.length ? [{ path: "/glossary", label: nav.glossary, icon: BookA, keywords: nav.glossaryKeywords }] : []),
  ]
}

/** An open chapter's lessons are the next clicks in the sidebar: fetch them while idle so switching shows no blank. */
function PreloadChapter({ keys }: { keys: string[] }) {
  const id = keys.join()
  const locale = useLocale()
  const course = useCourse()
  React.useEffect(() => course.preloadWhenIdle(id.split(","), locale), [id, locale, course])
  return null
}

/** The curriculum: stages, their chapters with progress, and the open chapter's lessons. */
function CurriculumNav() {
  const path = stripLocale(useLocation().pathname)
  const navigate = useNavigate()
  const course = useCourse()
  const progress = course.progress.useProgress()
  const locale = useLocale()
  const to = useLocalePath()
  const t = useKitText()
  const { STAGES, stageText, chapterText, lessonText, chapterPath, lessonPath } = course.curriculum
  const [, , activeChapter, activeLesson] = path.split("/")
  const inLearn = path.startsWith("/learn/")
  return (
    <>
      {STAGES.map((stage) => (
        <NavGroup key={stage.id} label={stageText(stage, locale).title}>
          {stage.chapters.map((chapter) => {
            const open = inLearn && activeChapter === chapter.id
            return (
              <React.Fragment key={chapter.id}>
                <NavItem
                  icon={<chapter.icon />}
                  label={chapterText(chapter, locale).title}
                  active={open && !activeLesson}
                  onClick={() => navigate(to(chapterPath(chapter.id)))}
                  trailing={
                    <span className="tabular text-caption text-faint-foreground">
                      {progress.chapterCount(chapter)}/{chapter.lessons.length}
                    </span>
                  }
                />
                {open && <PreloadChapter keys={chapter.lessons.map((l) => `${chapter.id}/${l.slug}`)} />}
                {open && (
                  <li>
                    <ul className="my-0.5 ml-4 flex flex-col gap-px border-l pl-1.5">
                      {chapter.lessons.map((lesson) => {
                        const key = `${chapter.id}/${lesson.slug}`
                        const written = course.isWritten(key)
                        return (
                          <NavItem
                            key={key}
                            icon={progress.isDone(key) ? <CircleCheck className="text-success" /> : written ? <Circle className="text-faint-foreground" /> : <CircleDashed className="text-faint-foreground" />}
                            label={lessonText(key, lesson, locale).title}
                            active={activeLesson === lesson.slug}
                            onClick={() => navigate(to(lessonPath(key)))}
                            trailing={written ? undefined : <span className="text-caption text-faint-foreground">{t.lesson.draft}</span>}
                          />
                        )
                      })}
                    </ul>
                  </li>
                )}
              </React.Fragment>
            )
          })}
        </NavGroup>
      ))}
    </>
  )
}

function SideNav({ props, onSearch }: { props: ShellProps; onSearch: () => void }) {
  const path = stripLocale(useLocation().pathname)
  const navigate = useNavigate()
  const to = useLocalePath()
  const t = useKitText()
  return (
    <>
      <NavGroup>
        <NavItem icon={<Search />} label={t.nav.search} onClick={onSearch} trailing={<Kbd>⌘K</Kbd>} />
        {usePages(props).map((p) => (
          <NavItem key={p.path} icon={<p.icon />} label={p.label} active={path === p.path || (p.path !== "/" && path.startsWith(`${p.path}/`))} onClick={() => navigate(to(p.path))} />
        ))}
      </NavGroup>
      {props.sidebar ?? <CurriculumNav />}
    </>
  )
}

/** lucide dropped brand icons, so the GitHub mark is drawn here. */
function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={className}>
      <path
        fill="currentColor"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
      />
    </svg>
  )
}

/** Optional account entry in the corner of the sidebar; hidden when the account service is unconfigured. */
function AccountFooterEntry() {
  const { account } = useCourse()
  const auth = account.useAuth()
  const { nav } = useKitText()
  if (auth.status === "disabled") return null
  if (auth.status === "authenticated" && auth.user) {
    return (
      <button
        type="button"
        onClick={account.openAccountDialog}
        className="flex h-(--nav-item-h) w-full items-center gap-2 rounded-md px-2 text-body text-foreground transition-colors duration-(--duration-fast) hover:bg-accent"
      >
        <User className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-left">{account.displayName(auth.user)}</span>
        {auth.syncState === "offline" && <CloudOff className="size-3.5 shrink-0 text-warning" aria-label={nav.offline} />}
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={() => void account.startLogin()}
      className="flex h-(--nav-item-h) w-full items-center gap-2 rounded-md px-2 text-body text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-accent hover:text-foreground"
    >
      <User className="size-4 shrink-0" />
      <span className="truncate">{nav.signIn}</span>
    </button>
  )
}

/**
 * One icon in the top bar: light or dark, showing where a click takes you. With nothing picked the site follows
 * the OS. Switching to whatever the OS is showing right now hands the choice back to the OS, so "follow the
 * system" stays reachable without a third state. A stored pick outlives later OS switches.
 */
function AppearanceToggle() {
  const { resolved, setAppearance } = useAppearance()
  const { nav } = useKitText()
  const next = resolved === "dark" ? "light" : "dark"
  return (
    <IconButton label={next === "dark" ? nav.toDark : nav.toLight} size="icon-sm" className="text-muted-foreground" onClick={() => setAppearance(next === resolveAppearance("system") ? "system" : next)}>
      {next === "dark" ? <Moon /> : <Sun />}
    </IconButton>
  )
}

/** Bottom of the sidebar: optional account sync, then one quiet line for where the code lives and who made it. */
function SidebarFooter() {
  const { site } = useCourse()
  return (
    <div className="flex flex-col gap-0.5">
      <AccountFooterEntry />
      {/* inline, not flex: the space before "by" is a real one, for copying and screen readers. "GitHub" and the
          smaller "by Jim Lin" share one baseline; the icon is centred and stays out of the baseline. */}
      <p className="flex h-(--nav-item-h) min-w-0 items-center px-2 text-muted-foreground">
        <span className="truncate">
          <a href={site.repo} target="_blank" rel="noreferrer" className="inline-flex items-baseline gap-2 text-body transition-colors duration-(--duration-fast) hover:text-foreground">
            <GitHubMark className="size-4 shrink-0 self-center" />
            GitHub
          </a>{" "}
          <span className="text-caption text-faint-foreground">
            by{" "}
            <a href={site.author.url} target="_blank" rel="noreferrer" className="underline decoration-input underline-offset-4 transition-colors duration-(--duration-fast) hover:text-foreground hover:decoration-foreground">
              {site.author.name}
            </a>
          </span>
        </span>
      </p>
    </div>
  )
}

function SearchPalette({ props, open, onOpenChange }: { props: ShellProps; open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate()
  const locale = useLocale()
  const to = useLocalePath()
  const t = useKitText()
  const course = useCourse()
  const { LESSONS, chapterText, lessonText, lessonPath } = course.curriculum
  const pages = usePages(props)
  return (
    <CommandPalette open={open} onOpenChange={onOpenChange} placeholder={t.search.placeholder} label={t.search.label}>
      <CommandGroup heading={t.search.lessons}>
        {LESSONS.map(({ key, lesson, chapter }) => {
          const words = lessonText(key, lesson, locale)
          const chapterTitle = chapterText(chapter, locale).title
          // both languages' words match, so a Chinese reader typing "ohm" or an English one typing 欧姆 still lands
          const keywords = [...new Set([...(lesson.keywords ?? []), ...(words.keywords ?? []), lesson.title, chapterTitle, words.summary])]
          return (
            <CommandItem
              key={key}
              value={`${words.title} ${key}`}
              icon={<chapter.icon />}
              hint={course.isWritten(key) ? chapterTitle : `${chapterTitle} · ${t.lesson.draft}`}
              keywords={keywords}
              onSelect={() => navigate(to(lessonPath(key)))}
            >
              {words.title}
            </CommandItem>
          )
        })}
      </CommandGroup>
      <CommandGroup heading={t.search.pages}>
        {pages.map((p) => (
          <CommandItem key={p.path} value={`page ${p.label}`} icon={<p.icon />} keywords={p.keywords} onSelect={() => navigate(to(p.path))}>
            {p.label}
          </CommandItem>
        ))}
      </CommandGroup>
      {(props.search?.(locale) ?? []).map((group) => (
        <CommandGroup key={group.heading} heading={group.heading}>
          {group.items.map((item) => (
            <CommandItem key={item.value} value={item.value} icon={item.icon} hint={item.hint} keywords={item.keywords} onSelect={() => navigate(to(item.to))}>
              {item.label}
            </CommandItem>
          ))}
        </CommandGroup>
      ))}
      {course.glossary.length > 0 && (
        <CommandGroup heading={t.search.terms}>
          {course.glossary.map((g) => {
            const words = glossaryText(g, locale)
            return (
              <CommandItem key={g.term} value={`term ${g.term} ${g.en ?? ""}`} icon={<BookA />} hint={words.alt} keywords={[g.term, ...(g.en ? [g.en] : [])]} onSelect={() => navigate(to(`/glossary?q=${encodeURIComponent(words.term)}`))}>
                {words.term}
              </CommandItem>
            )
          })}
        </CommandGroup>
      )}
    </CommandPalette>
  )
}

/**
 * The other language, as one quiet text button beside the appearance icon: the same page in English or Chinese.
 * Only once a second language is published (site.published).
 */
function LanguageSwitch() {
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()
  const locale = useLocale()
  const { published } = useCourse()
  const other: Locale = locale === "en" ? "zh" : "en"
  if (!published[other]) return null
  return (
    <button
      type="button"
      lang={LANG_TAG[other]}
      onClick={() => navigate(withLocale(stripLocale(pathname), other) + search + hash)}
      className="h-(--control-sm) shrink-0 rounded-md px-1.5 text-small text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-accent hover:text-foreground"
    >
      {other === "en" ? "EN" : "中文"}
      <span className="sr-only"> {LOCALE_NAME[other]}</span>
    </button>
  )
}

/**
 * A reader whose browser prefers the other language hears once that it exists: one quiet toast with a switch, in
 * that language. Never redirects, never repeats (remembered on this device).
 */
function useLanguageHint(locale: Locale) {
  const navigate = useNavigate()
  const course = useCourse()
  React.useEffect(() => {
    const other: Locale = locale === "en" ? "zh" : "en"
    if (!course.published[other] || typeof navigator === "undefined") return
    const langs = (navigator.languages?.length ? navigator.languages : [navigator.language]).map((l) => l.toLowerCase())
    const first = langs[0] ?? ""
    const wantsOther = other === "en" ? first.startsWith("en") && !langs.some((l) => l.startsWith("zh")) : first.startsWith("zh")
    if (!wantsOther) return
    const key = `${course.site.storageKey}:language-hint`
    try {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, "1")
    } catch {
      return
    }
    const words = course.text(other).nav
    notify.info(words.alsoIn, { action: { label: words.switchTo, onClick: () => navigate(withLocale(stripLocale(window.location.pathname), other) + window.location.search) } })
  }, [locale, navigate, course])
}

/**
 * The frame around every page: the course's navigation on the left, the page on the right, ⌘K search, the
 * appearance and language switches, the optional account. Mount it as the layout route around the course's
 * pages (both the Chinese ones at the root and the English ones under /en).
 */
export function Shell(props: ShellProps) {
  const { pathname } = useLocation()
  const locale = localeOf(pathname)
  const course = useCourse()
  // the kit's own words (close, cancel, retry…) follow the page; set before anything below renders
  configureStrings(locale === "en" ? stringsEn : stringsZh)
  React.useEffect(() => {
    document.documentElement.lang = LANG_TAG[locale]
  }, [locale])
  useLanguageHint(locale)
  const [open, setOpen] = useCommandPalette()
  const content = React.useRef<HTMLDivElement>(null)
  // the main area scrolls on its own, so a new page has to be sent back to the top by hand
  React.useEffect(() => {
    content.current?.parentElement?.scrollTo(0, 0)
  }, [pathname])
  // the tab, history and bookmarks name the page you are on (same titles the build writes into each page's HTML)
  React.useEffect(() => {
    document.title = course.seo.pageMeta(pathname)?.title ?? course.seo.notFoundTitle(locale)
  }, [pathname, locale, course])
  // the browser chrome matches the page, also when the sidebar toggle overrides the OS
  const { resolved } = useAppearance()
  React.useEffect(() => {
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--background").trim()
    if (bg) document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => (m.content = bg))
  }, [resolved])
  // optional sign-in: restore the session, or finish a sign-in returning from the account center
  React.useEffect(() => {
    void course.account.initAuth()
  }, [course])
  return (
    <LocaleContext.Provider value={locale}>
      <AppShell
        brand={<Brand />}
        actions={
          <>
            <LanguageSwitch />
            <AppearanceToggle />
          </>
        }
        sidebar={<SideNav props={props} onSearch={() => setOpen(true)} />}
        footer={<SidebarFooter />}
      >
        {/* full height, so a page that fills the window (Page fill) can size itself to it */}
        <div ref={content} className="h-full">
          <Outlet />
        </div>
      </AppShell>
      <SearchPalette props={props} open={open} onOpenChange={setOpen} />
      <AccountDialog />
    </LocaleContext.Provider>
  )
}
