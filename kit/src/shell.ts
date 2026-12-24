/*
 * jim-learn/kit/shell: the shell without the lesson pages, for a course that keeps its own lessons and catalogue
 * (Turnery's learning section). Nothing here imports MDX or KaTeX, so the course needn't install them.
 */
export * from "./config.ts"
export { CourseProvider, LocaleContext, LocalePathContext, defineCourse, useCopy, useCourse, useKitText, useLocale, useLocalePath, useOptionalCourse, type Course, type CourseOptions } from "./course.tsx"
export { BrandMark, Shell, SidebarToggle, useShellLayout, type NavPage, type SearchGroup, type ShellLayout, type ShellProps, type WideOptions } from "./site/Shell.tsx"
export { NotFoundPage } from "./site/NotFound.tsx"
export { MoreCourses } from "./site/MoreCourses.tsx"
export { LessonCard, LessonCards, useChapterArt, useCoverArt, type LessonCardProps } from "./site/LessonCard.tsx"
export { ChapterCard, ChapterGrid, type ChapterCardProps } from "./site/ChapterCard.tsx"
export type { ChapterArt, Drawings } from "./drawings.ts"
export { ShareButton } from "./site/ShareButton.tsx"
export { AccountDialog } from "./account/AccountDialog.tsx"
