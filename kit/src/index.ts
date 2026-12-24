/*
 * jim-learn/kit: the shared base of Jim's course series (docs/kit.md). A course describes itself (site config,
 * curriculum, content globs, words) with defineCourse, mounts <CourseProvider>, and routes the kit's pages inside
 * the kit's <Shell>. Its own pages, widgets and lesson text stay in the course.
 *
 * jim-learn/kit/shell is the same minus the lesson pages and MDX: for a course that takes only the shell.
 * Sub-entries: jim-learn/kit/ui (jim-uiux components), /lib (cn, appearance, strings), /lab (the widget toolkit),
 * /films (film player and stage tools), /art (what the chapter page's drawings are made of), /config (no React,
 * for Node), /vite, /og, /testing, /styles.css.
 */
export * from "./config.ts"
export { CourseProvider, LocaleContext, LocalePathContext, defineCourse, useCopy, useCourse, useKitText, useLocale, useLocalePath, useOptionalCourse, type Course, type CourseOptions, type LessonText } from "./course.tsx"
export { createProgressStore, type DoneMap, type Progress, type ProgressStore } from "./progress.ts"
export { createAccountStore, type AccountStore, type AccountStoreOptions, type AuthState, type AuthStatus, type PublicUser, type SyncState } from "./account/store.ts"
export { AccountDialog } from "./account/AccountDialog.tsx"
export { Figure, HeadingIdContext, Note, Tip, TocContext, Warn, mdxComponents } from "./mdx.tsx"
export { BrandMark, Shell, SidebarToggle, useShellLayout, type NavPage, type SearchGroup, type ShellLayout, type ShellProps, type WideOptions } from "./site/Shell.tsx"
export { LessonPage, useMdxComponents } from "./site/LessonPage.tsx"
export { ChapterPage } from "./site/ChapterPage.tsx"
export { LessonCard, LessonCards, useChapterArt, useCoverArt, type LessonCardProps } from "./site/LessonCard.tsx"
export { ChapterCard, ChapterCards, ChapterGrid, type ChapterCardProps } from "./site/ChapterCard.tsx"
export type { ChapterArt, Drawings } from "./drawings.ts"
export { HomePage, Shortcuts, StartButton, type HomePageProps, type Shortcut } from "./site/HomePage.tsx"
export { MoreCourses } from "./site/MoreCourses.tsx"
export { GlossaryPage } from "./site/GlossaryPage.tsx"
export { NotFoundPage } from "./site/NotFound.tsx"
export { ShareButton } from "./site/ShareButton.tsx"
export { TocAside, TocButton, TocList, useToc, type TocItem } from "./site/toc.tsx"
export { configureLabColors, type LabColors } from "./lab/colors.ts"
