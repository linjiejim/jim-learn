import * as React from "react"
import type { MDXComponents } from "mdx/types"
import { createAccountStore, type AccountStore } from "./account/store.ts"
import { defineCurriculum, type Curriculum } from "./curriculum.ts"
import { createDrawings, type ChapterArt, type Drawings } from "./drawings.ts"
import type { GlossaryEntry } from "./glossary.ts"
import { configureLabColors, type LabColors } from "./lab/colors.ts"
import { DEFAULT_LOCALE, localeOf, withLocale, type Locale, type Localized, type Published } from "./locale.ts"
import { createProgressStore, type ProgressStore } from "./progress.ts"
import type { Seo } from "./seo.ts"
import { publishedOf, type SiteConfig } from "./site-config.ts"
import { KIT_TEXT, mergeText, type KitText, type TextOverrides } from "./text.ts"
import { createTutorDesk, type TutorDesk } from "./tutor/desk.ts"
import type { TutorOptions } from "./tutor/types.ts"

/*
 * One course, as the kit sees it in the browser: its config, its curriculum, which lessons are written, where
 * their text and films are, its progress and account stores, and its words. A course makes one in src/course.ts
 * with defineCourse and mounts <CourseProvider course={course}> above its routes; every kit page reads it.
 *
 * The globs are the course's own: Vite resolves import.meta.glob in the course's source, never inside a package.
 *
 * A course that only takes the shell (Turnery's learning section: its own catalogue, its own lesson pages) leaves
 * out curriculum, seo and content, and imports from jim-learn/kit/shell.
 */

type Modules = Record<string, () => Promise<{ default: React.ComponentType }>>

export interface CourseOptions {
  site: SiteConfig
  /** The catalogue the kit's sidebar, ⌘K and pages list. Without one the course brings its own sidebar (Shell `sidebar`). */
  curriculum?: Curriculum
  /** The course's page titles (src/site/seo.ts), so the browser tab names the page. Without it the shell leaves the title alone. */
  seo?: Pick<Seo, "pageMeta" | "notFoundTitle">
  /** import.meta.glob("/src/content/*\/*.mdx"): lesson text, Chinese as <slug>.mdx, English beside it as <slug>.en.mdx. */
  content?: Modules
  /** import.meta.glob("/src/films/*\/*\/Film.tsx"): the narrated film at the top of a lesson. */
  films?: Modules
  /** import.meta.glob("/src/art/*.tsx"): the drawings on the chapter page's cards, one file per chapter (drawings.ts). */
  art?: Record<string, () => Promise<{ default: ChapterArt }>>
  /** import.meta.env.VITE_ACCOUNT_BASE. Empty: sign-in is off, the site is local-only. */
  accountBase?: string
  /** import.meta.env.VITE_ACCOUNT_APP, when a test or a preview uses another id than site.accountApp. */
  accountApp?: string
  /** Changes to the kit's words, per language. */
  text?: Partial<Record<Locale, TextOverrides>>
  /** The course's colour meanings for the lab kit (src/lab/colors.ts). */
  colors?: LabColors
  /** MDX components the course adds for its lessons (<Guess>, <Schematic>…), beside the kit's. */
  mdx?: MDXComponents
  /** The course's glossary (src/site/glossary-data.ts): <GlossaryPage>, ⌘K terms, the sidebar entry. */
  glossary?: GlossaryEntry[]
  /**
   * The tutor (助教): a side panel where a reader asks a model about what they are reading, with a model key of
   * their own. `{ load: () => import("jim-learn/kit/tutor"), subject: { zh: "电子电路" } }`. Left out: no tutor,
   * and nothing of it is resolved or loaded (docs/tutor.md).
   */
  tutor?: TutorOptions
  /**
   * Show languages that aren't published yet, at their own addresses: import.meta.env.DEV, so English can be
   * written and checked before anyone else sees it. Off (the default), a page under an unpublished language's
   * prefix speaks the default language and is named "no such page", whatever the course's routes do.
   */
  preview?: boolean
}

export interface LessonText {
  Content: React.LazyExoticComponent<React.ComponentType>
  /** False when the lesson isn't in this language yet and shows its Chinese. */
  translated: boolean
}

export interface Course {
  site: SiteConfig
  curriculum: Curriculum
  seo?: CourseOptions["seo"]
  published: Published
  /** Whether unpublished languages show (defineCourse `preview`). */
  preview: boolean
  progress: ProgressStore
  account: AccountStore
  /** Lessons whose Chinese text exists. A lesson without it is listed as「编写中」. */
  written: ReadonlySet<string>
  isWritten(key: string): boolean
  /** A lesson's text in a language; an untranslated lesson falls back to Chinese. Null when not written. */
  lessonComponent(key: string, locale?: Locale): LessonText | null
  preloadLesson(key: string, locale?: Locale): void
  /** Preload a few lessons when the browser is idle. Returns the cleanup. */
  preloadWhenIdle(keys: string[], locale?: Locale): () => void
  /** The film for a lesson, or null. Films are narrated in Chinese; other languages get none until they have their own. */
  lessonFilm(key: string, locale?: Locale): React.LazyExoticComponent<React.ComponentType> | null
  /** The drawings on the chapter page's cards, fetched a chapter at a time. */
  art: Drawings
  /** The kit's words with the course's changes, in a language. */
  text(locale: Locale): KitText
  extraMdx: MDXComponents
  glossary: GlossaryEntry[]
  /** The tutor's desk (is it open, what is waiting to be asked), or null when the course has none. */
  tutor: TutorDesk | null
}

const CONTENT = "/src/content/"

export function defineCourse(opts: CourseOptions): Course {
  const { site, content = {}, films = {} } = opts
  const curriculum = opts.curriculum ?? defineCurriculum([])
  const written = new Set(
    Object.keys(content)
      .filter((p) => p.startsWith(CONTENT) && p.endsWith(".mdx"))
      .map((p) => p.slice(CONTENT.length, -".mdx".length))
      // "basics/ohms-law.en" is a translation, not a lesson of its own
      .filter((k) => !k.includes(".")),
  )
  const isWritten = (key: string) => written.has(key)
  const texts = { zh: mergeText(KIT_TEXT.zh, opts.text?.zh), en: mergeText(KIT_TEXT.en, opts.text?.en) }
  const progress = createProgressStore({ storageKey: site.storageKey, curriculum, isWritten })
  const account = createAccountStore({
    base: opts.accountBase,
    app: opts.accountApp?.trim() || site.accountApp,
    storagePrefix: site.storageKey,
    progress,
    words: () => texts[typeof location === "undefined" ? DEFAULT_LOCALE : localeOf(location.pathname)].account,
  })
  if (opts.colors) configureLabColors(opts.colors)

  const lessonFile = (key: string, locale: Locale = DEFAULT_LOCALE) => `${CONTENT}${key}${locale === DEFAULT_LOCALE ? "" : `.${locale}`}.mdx`
  const fileFor = (key: string, locale: Locale) => (lessonFile(key, locale) in content ? lessonFile(key, locale) : lessonFile(key))
  const lazyLessons = new Map<string, React.LazyExoticComponent<React.ComponentType>>()
  const started = new Set<string>()
  const preloadLesson = (key: string, locale: Locale = DEFAULT_LOCALE) => {
    const file = fileFor(key, locale)
    const load = content[file]
    if (started.has(file) || !load) return
    started.add(file)
    // the browser caches the module, so React.lazy's own import later resolves at once; a failure shows when the lesson opens
    load().catch(() => started.delete(file))
  }
  const filmCache = new Map<string, React.LazyExoticComponent<React.ComponentType>>()

  return {
    site,
    curriculum,
    seo: opts.seo,
    published: publishedOf(site),
    preview: opts.preview ?? false,
    progress,
    account,
    written,
    isWritten,
    lessonComponent(key, locale = DEFAULT_LOCALE) {
      const own = lessonFile(key, locale) in content
      const file = own ? lessonFile(key, locale) : lessonFile(key)
      const load = content[file]
      if (!load) return null
      if (!lazyLessons.has(file)) lazyLessons.set(file, React.lazy(load))
      return { Content: lazyLessons.get(file)!, translated: own }
    },
    preloadLesson,
    preloadWhenIdle(keys, locale = DEFAULT_LOCALE) {
      const run = () => keys.forEach((key) => preloadLesson(key, locale))
      if ("requestIdleCallback" in window) {
        const id = window.requestIdleCallback(run, { timeout: 2000 })
        return () => window.cancelIdleCallback(id)
      }
      const t = setTimeout(run, 500)
      return () => clearTimeout(t)
    },
    lessonFilm(key, locale = DEFAULT_LOCALE) {
      if (locale !== DEFAULT_LOCALE) return null
      const load = films[`/src/films/${key}/Film.tsx`]
      if (!load) return null
      let film = filmCache.get(key)
      if (!film) {
        film = React.lazy(load)
        filmCache.set(key, film)
      }
      return film
    },
    art: createDrawings(opts.art),
    text: (locale) => texts[locale],
    extraMdx: opts.mdx ?? {},
    glossary: opts.glossary ?? [],
    tutor: opts.tutor ? createTutorDesk(opts.tutor, site.storageKey) : null,
  }
}

const CourseContext = React.createContext<Course | null>(null)

/** The course every kit page reads. Mount it once, above the routes. */
export function CourseProvider({ course, children }: { course: Course; children: React.ReactNode }) {
  return <CourseContext.Provider value={course}>{children}</CourseContext.Provider>
}

export function useCourse(): Course {
  const course = React.useContext(CourseContext)
  if (!course) throw new Error("jim-learn/kit: wrap the app in <CourseProvider course={…}>")
  return course
}

/** The course, or null outside a CourseProvider (a widget rendered on its own in a test). */
export function useOptionalCourse(): Course | null {
  return React.useContext(CourseContext)
}

/** The language of the page being shown. The shell provides it from the URL; tests and bare widgets get Chinese. */
export const LocaleContext = React.createContext<Locale>(DEFAULT_LOCALE)

export function useLocale(): Locale {
  return React.useContext(LocaleContext)
}

/**
 * How a site path becomes the current language's. By default the language is in the path ("/learn/x" →
 * "/en/learn/x"); a course whose router carries it as a basename (Turnery) gets paths back as they are
 * (the shell provides that when it is given `locale`).
 */
export const LocalePathContext = React.createContext<(path: string, locale: Locale) => string>(withLocale)

/** Turn a site path into the current language's: "/learn/x" → "/en/learn/x" on an English page. */
export function useLocalePath(): (path: string) => string {
  const locale = useLocale()
  const localize = React.useContext(LocalePathContext)
  return React.useCallback((path: string) => localize(path, locale), [localize, locale])
}

/** The kit's words (with the course's changes) in the current language. Outside a course: the kit's own. */
export function useKitText(): KitText {
  const locale = useLocale()
  const course = useOptionalCourse()
  return course ? course.text(locale) : KIT_TEXT[locale]
}

/**
 * Words kept beside the code that shows them (a widget, a course's page):
 *
 *   const COPY = { zh: { title: "欧姆定律实验台" }, en: { title: "Ohm's law bench" } }
 *   const t = useCopy(COPY)
 *
 * `en` must have every key `zh` has (the type checks it). Without `en`, English pages show the Chinese.
 */
export function useCopy<T>(copy: Localized<T>): T {
  const locale = useLocale()
  return (locale === "en" && copy.en) || copy.zh
}
