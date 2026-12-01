import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { BookA, Circle, CircleCheck, CircleDashed, CloudOff, ExternalLink, Home, Moon, PanelLeft, Search, Sun, User } from "lucide-react"
import { AppShell, NavGroup, NavItem } from "../ui/app-shell.tsx"
import { CommandGroup, CommandItem, CommandPalette, useCommandPalette } from "../ui/command-palette.tsx"
import { IconButton } from "../ui/button.tsx"
import { Kbd } from "../ui/kbd.tsx"
import { notify } from "../ui/toast.tsx"
import { resolveAppearance, useAppearance } from "../lib/appearance.ts"
import { cn } from "../lib/utils.ts"
import { watchEdgeFades } from "../lib/edge-fade.ts"
import { configureStrings, en as stringsEn, s as strings, zh as stringsZh } from "../lib/strings.ts"
import { AccountDialog } from "../account/AccountDialog.tsx"
import { LocaleContext, LocalePathContext, useCourse, useKitText, useLocale, useLocalePath } from "../course.tsx"
import { glossaryText } from "../glossary.ts"
import { DEFAULT_LOCALE, LANG_TAG, LOCALE_NAME, localeOf, stripLocale, withLocale, type Locale } from "../locale.ts"
import { Outlet, useHref, useLocation, useNavigate, useNavigationType } from "../router.ts"

/**
 * An entry at the top of the sidebar and in ⌘K's 页面, in the current language: a page of the course's own
 * (工具箱, 速查, Turnery's 工作台), or a link that leaves the site (`href`, opens in a new tab).
 */
export type NavPage = {
  label: string
  icon: LucideIcon
  keywords?: string[]
} & (
  | {
      /** A site path, without the language ("/tools"). */
      path: string
      /** Highlighted only on this very path, not on the pages below it ("/learn" when lessons live under /learn/…). */
      exact?: boolean
      href?: never
    }
  | { href: string; path?: never; exact?: never }
)

/** A page that wants the whole width: the sidebar folds away (the kit's SidebarToggle brings it back). */
export interface WideOptions {
  /** From this window width the sidebar starts out shown (Turnery: 1440). Default: folded. The reader's choice is remembered. */
  openFrom?: number
  /** Keep the 48px top bar on phones. Off for a page with its own bar and a SidebarToggle in it. Default: kept. */
  topBar?: boolean
}

/** A group of ⌘K results after the lessons and pages (a course's tools, its reference sections). */
export interface SearchGroup {
  heading: string
  items: { value: string; label: string; to: string; icon: React.ReactNode; hint?: string; keywords?: string[] }[]
}

export interface ShellProps {
  /** The course's own entries after 首页, in the language asked for. 术语表 follows them when the course has a glossary. */
  pages?: (locale: Locale) => NavPage[]
  /** Where 首页 points ("/" by default), or false when the course lists its own first entry in `pages`. */
  home?: string | false
  /** Where the course mounts <GlossaryPage> ("/glossary" by default): the sidebar entry and ⌘K's terms link there. */
  glossaryPath?: string
  /** ⌘K groups between 页面 and 术语. Its placeholder is the kit's `search.placeholder` (defineCourse `text`). */
  search?: (locale: Locale) => SearchGroup[]
  /** The course brings its own ⌘K: 搜索 in the sidebar calls this, and the kit's palette isn't mounted. */
  onSearch?: () => void
  /**
   * Replace the curriculum in the sidebar: a course whose catalogue has another shape (Turnery's main line and
   * electives) keeps its own list and still gets the rest of the shell.
   */
  sidebar?: React.ReactNode
  /** Replace the mark and name in the brand button (a mark the one-stroke BrandMark can't draw). */
  brand?: React.ReactNode
  /** Replace the account entry in the sidebar footer (a course with its own sign-in); null for none. */
  account?: React.ReactNode
  /** Pages that fill the width with the sidebar folded away (Turnery's played lessons; a full-width 3D view). Gets the path without language. */
  wide?: (path: string) => boolean | WideOptions
  /**
   * The page's language when the course doesn't put it in the path (Turnery: the router's basename is "/en").
   * Links are then left as they are, and switching language calls `onSwitchLocale`.
   */
  locale?: Locale
  /** Switch language the course's way (a reload under another basename). Default: the same page under /en or the root. */
  onSwitchLocale?: (locale: Locale) => void
  /** Name the browser tab from the course's seo on every navigation (default). Off for a course that names its own. */
  syncTitle?: boolean
  /**
   * Where back and forward leave the reader. "top" (default): every page starts at the top, as a new one does.
   * "router": where they were, put back by the course's router (react-router's <ScrollRestoration> in a data
   * router, Turnery), so the shell keeps its hands off.
   */
  scrollOnBack?: "top" | "router"
}

/** What a page can ask of the shell around it: is it a wide page, is the sidebar shown, show it or open the drawer. */
export interface ShellLayout {
  wide: boolean
  sidebarOpen: boolean
  setSidebarOpen(open: boolean): void
  openDrawer(): void
}

const ShellLayoutContext = React.createContext<ShellLayout>({ wide: false, sidebarOpen: true, setSidebarOpen: () => {}, openDrawer: () => {} })

export function useShellLayout(): ShellLayout {
  return React.useContext(ShellLayoutContext)
}

/**
 * The sidebar toggle for a wide page's own bar: from md up it brings the folded sidebar back (remembered); while
 * the sidebar is shown, the button at its own top folds it away again, so the bar doesn't repeat it right beside.
 * Narrower, it opens the drawer.
 */
export function SidebarToggle({ className }: { className?: string }) {
  const layout = useShellLayout()
  return (
    <>
      {layout.wide && !layout.sidebarOpen && (
        <IconButton label={strings().expandSidebar} className={cn("max-md:hidden", className)} onClick={() => layout.setSidebarOpen(true)}>
          <PanelLeft />
        </IconButton>
      )}
      <IconButton label={strings().openMenu} className={cn("md:hidden", className)} onClick={layout.openDrawer}>
        <PanelLeft />
      </IconButton>
    </>
  )
}

/** The search shortcut as this keyboard writes it. */
const SEARCH_KEY = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"

/** A plain left click goes through the router; a modified one (new tab, new window) is left to the browser. */
function useRouted() {
  const navigate = useNavigate()
  return React.useCallback(
    (to: string) => (e: React.MouseEvent<HTMLElement>) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      navigate(to)
    },
    [navigate],
  )
}

/**
 * A site path as the address bar shows it, for a link's href: with the router's basename (Turnery's /en), so
 * opening it in a new tab or prefetching it by its href lands on the same page. Clicks still go through the router.
 */
function useSiteHref() {
  const root = useHref("/")
  return React.useCallback((path: string) => (root === "/" ? path : path === "/" ? root : `${root.replace(/\/$/, "")}${path}`), [root])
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

function Brand({ home, children }: { home: string; children?: React.ReactNode }) {
  const navigate = useNavigate()
  const to = useLocalePath()
  const { site } = useCourse()
  return (
    <button type="button" onClick={() => navigate(to(home))} className="flex items-center gap-2 rounded-md px-1 text-body font-semibold">
      {children ?? (
        <>
          <BrandMark className="size-5 shrink-0" />
          {site.name}
        </>
      )}
    </button>
  )
}

/** 首页, the course's pages, 术语表: the top of the sidebar and ⌘K's 页面. */
function usePages(props: ShellProps): NavPage[] {
  const locale = useLocale()
  const { nav } = useKitText()
  const { glossary } = useCourse()
  const home = props.home ?? "/"
  return [
    ...(home === false ? [] : [{ path: home, exact: true, label: nav.home, icon: Home, keywords: nav.homeKeywords }]),
    ...(props.pages?.(locale) ?? []),
    ...(glossary.length ? [{ path: props.glossaryPath ?? "/glossary", label: nav.glossary, icon: BookA, keywords: nav.glossaryKeywords }] : []),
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
  const routed = useRouted()
  const course = useCourse()
  const progress = course.progress.useProgress()
  const locale = useLocale()
  const to = useLocalePath()
  const href = useSiteHref()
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
                  href={href(to(chapterPath(chapter.id)))}
                  onClick={routed(to(chapterPath(chapter.id)))}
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
                            href={href(to(lessonPath(key)))}
                            onClick={routed(to(lessonPath(key)))}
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
  const routed = useRouted()
  const to = useLocalePath()
  const href = useSiteHref()
  const t = useKitText()
  return (
    <>
      <NavGroup>
        <NavItem icon={<Search />} label={t.nav.search} onClick={onSearch} trailing={<Kbd className="pointer-coarse:hidden">{SEARCH_KEY}</Kbd>} />
        {usePages(props).map((p) =>
          p.href !== undefined ? (
            <NavItem key={p.href} icon={<p.icon />} label={p.label} href={p.href} target="_blank" trailing={<ExternalLink className="text-faint-foreground" />} />
          ) : (
            <NavItem
              key={p.path}
              icon={<p.icon />}
              label={p.label}
              active={path === p.path || (!p.exact && p.path !== "/" && path.startsWith(`${p.path}/`))}
              href={href(to(p.path))}
              onClick={routed(to(p.path))}
            />
          ),
        )}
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
function SidebarFooter({ account }: { account: React.ReactNode | undefined }) {
  const { site } = useCourse()
  return (
    <div className="flex flex-col gap-0.5">
      {account === undefined ? <AccountFooterEntry /> : account}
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
          <CommandItem
            key={p.path ?? p.href}
            value={`page ${p.label}`}
            icon={<p.icon />}
            keywords={p.keywords}
            onSelect={() => (p.href !== undefined ? window.open(p.href, "_blank", "noreferrer") : navigate(to(p.path)))}
          >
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
              <CommandItem key={g.term} value={`term ${g.term} ${g.en ?? ""}`} icon={<BookA />} hint={words.alt} keywords={[g.term, ...(g.en ? [g.en] : [])]} onSelect={() => navigate(to(`${props.glossaryPath ?? "/glossary"}?q=${encodeURIComponent(words.term)}`))}>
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
function LanguageSwitch({ onSwitch }: { onSwitch?: (locale: Locale) => void }) {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const locale = useLocale()
  const { published } = useCourse()
  const other: Locale = locale === "en" ? "zh" : "en"
  if (!published[other]) return null
  return (
    <button
      type="button"
      lang={LANG_TAG[other]}
      // no #section: the two languages' sections have different ids, and right after a sign-in the router may still
      // hold the #acct_code the account client already took out of the address bar
      onClick={() => (onSwitch ? onSwitch(other) : navigate(withLocale(stripLocale(pathname), other) + search))}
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
function useLanguageHint(locale: Locale, onSwitch?: (locale: Locale) => void) {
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
    const go = () => (onSwitch ? onSwitch(other) : navigate(withLocale(stripLocale(window.location.pathname), other) + window.location.search))
    notify.info(words.alsoIn, { action: { label: words.switchTo, onClick: go } })
  }, [locale, navigate, course, onSwitch])
}

/**
 * The frame around every page: the course's navigation on the left, the page on the right, ⌘K search, the
 * appearance and language switches, the optional account. Mount it as the layout route around the course's
 * pages (both the Chinese ones at the root and the English ones under /en).
 */
export function Shell(props: ShellProps) {
  const { pathname, hash } = useLocation()
  const course = useCourse()
  // a language that isn't published (and isn't previewed) doesn't exist yet: its addresses speak the default language
  const asked = props.locale ?? localeOf(pathname)
  const hiddenLocale = !course.published[asked] && !course.preview
  const locale = hiddenLocale ? DEFAULT_LOCALE : asked
  const path = props.locale ? pathname : stripLocale(pathname)
  // the kit's own words (close, cancel, retry…) follow the page; set before anything below renders
  configureStrings(locale === "en" ? stringsEn : stringsZh)
  React.useEffect(() => {
    document.documentElement.lang = LANG_TAG[locale]
  }, [locale])
  useLanguageHint(locale, props.onSwitchLocale)
  const [open, setOpen] = useCommandPalette()
  const content = React.useRef<HTMLDivElement>(null)
  const navigation = useNavigationType()
  const routerScroll = props.scrollOnBack === "router" && navigation === "POP"
  // a new page starts at the top (the document, or the main area on a wide page), unless its address names a
  // section that is already there; a page whose sections come later (a lesson loading) scrolls to them itself.
  // Back, forward and the first load are the course's router's to restore when it asks for that.
  React.useEffect(() => {
    if (routerScroll) return
    const target = hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null
    if (target) return target.scrollIntoView({ block: "start" })
    window.scrollTo(0, 0)
    content.current?.parentElement?.scrollTo(0, 0)
    // routerScroll is read for this navigation only: a change of it alone is no new page
  }, [pathname, hash])
  // tables, formulas and wide pictures scroll sideways on a phone: on every page, fade the edge that hides more
  React.useEffect(() => (content.current ? watchEdgeFades(content.current) : undefined), [])
  // the tab, history and bookmarks name the page you are on (same titles the build writes into each page's HTML)
  const syncTitle = props.syncTitle ?? true
  React.useEffect(() => {
    if (!syncTitle || !course.seo) return
    document.title = (!hiddenLocale && course.seo.pageMeta(pathname)?.title) || course.seo.notFoundTitle(locale)
  }, [pathname, locale, course, syncTitle, hiddenLocale])
  // wide pages: the sidebar folds away, the reader's choice is remembered; the drawer closes on every navigation
  const wideOpts = props.wide?.(path) ?? false
  const wide = wideOpts !== false
  const wideKey = `${course.site.storageKey}:wide-sidebar`
  const openFrom = typeof wideOpts === "object" ? wideOpts.openFrom : undefined
  const [sidebarChoice, setSidebarChoice] = React.useState<boolean | null>(() => {
    try {
      const v = localStorage.getItem(wideKey)
      return v ? v === "open" : null
    } catch {
      return null
    }
  })
  const sidebarOpen = sidebarChoice ?? (openFrom !== undefined && typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(`(min-width: ${openFrom}px)`).matches)
  const [drawer, setDrawer] = React.useState(false)
  React.useEffect(() => setDrawer(false), [pathname])
  const layout = React.useMemo<ShellLayout>(
    () => ({
      wide,
      sidebarOpen: !wide || sidebarOpen,
      setSidebarOpen: (open) => {
        setSidebarChoice(open)
        try {
          localStorage.setItem(wideKey, open ? "open" : "closed")
        } catch {
          /* private mode: for this visit */
        }
      },
      openDrawer: () => setDrawer(true),
    }),
    [wide, sidebarOpen, wideKey],
  )
  // a course with the language in its router's basename gets its paths back as they are
  const localize = React.useCallback((p: string) => p, [])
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
  const shell = (
    <ShellLayoutContext.Provider value={layout}>
      <AppShell
        brand={<Brand home={props.home || "/"}>{props.brand}</Brand>}
        actions={
          <>
            <LanguageSwitch onSwitch={props.onSwitchLocale} />
            <AppearanceToggle />
          </>
        }
        sidebar={<SideNav props={props} onSearch={props.onSearch ?? (() => setOpen(true))} />}
        footer={<SidebarFooter account={props.account} />}
        hidden={wide && !sidebarOpen}
        // on a wide page the sidebar's own button folds it away, like the page's SidebarToggle (no icon rail there)
        onCollapse={wide ? () => layout.setSidebarOpen(false) : undefined}
        // pages scroll the document (the phone's address bar folds away, a tap on the iOS status bar goes to the
        // top); a wide page is an app-like frame that fills the window and scrolls inside
        scroll={wide ? "inside" : "document"}
        mobileBar={!wide || (typeof wideOpts === "object" && wideOpts.topBar !== undefined ? wideOpts.topBar : true)}
        mobileOpen={drawer}
        onMobileOpenChange={setDrawer}
      >
        {/* full height, so a page that fills the window (Page fill, a wide page) can size itself to it */}
        <div ref={content} className="h-full">
          <Outlet />
        </div>
      </AppShell>
      {!props.onSearch && <SearchPalette props={props} open={open} onOpenChange={setOpen} />}
      <AccountDialog />
    </ShellLayoutContext.Provider>
  )
  return (
    <LocaleContext.Provider value={locale}>{props.locale ? <LocalePathContext.Provider value={localize}>{shell}</LocalePathContext.Provider> : shell}</LocaleContext.Provider>
  )
}
