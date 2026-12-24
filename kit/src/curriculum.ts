/*
 * A course's catalogue: stages → chapters → lessons, in learning order. A course lists its own in
 * src/curriculum/curriculum.ts and hands it to defineCurriculum, which adds the lookups and paths every
 * page, the sidebar, ⌘K and the build share. A lesson's text lives in src/content/<chapter id>/<slug>.mdx.
 *
 * Plain TypeScript with no React (the icon is only a type here): vite.config.ts loads it in Node.
 */
import type { LucideIcon } from "lucide-react"
import type { Locale } from "./locale.ts"

export type Level = "入门" | "基础" | "进阶"

export const LEVELS_EN: Record<Level, string> = { 入门: "Beginner", 基础: "Core", 进阶: "Advanced" }

/** A badge tone per level, on the lesson and chapter pages. */
export const LEVEL_TONE: Record<Level, "success" | "info" | "warning"> = { 入门: "success", 基础: "info", 进阶: "warning" }

export interface LessonMeta {
  slug: string
  title: string
  /** One sentence: what you will be able to do after this lesson. */
  summary: string
  level: Level
  /** Honest reading + playing time. */
  minutes: number
  /** Extra search terms: English names, abbreviations, part numbers. */
  keywords?: string[]
}

export interface Chapter {
  id: string
  title: string
  /** One sentence. It has two lines on the home page's card (checkChapters keeps it short). */
  summary: string
  icon: LucideIcon
  /** The lesson whose drawing stands for the chapter on the home page. The first one when left out. */
  cover?: string
  /** Five or six words a reader will know after the chapter. They drift over its card on the home page. */
  terms?: string[]
  lessons: LessonMeta[]
}

export interface Stage {
  id: string
  title: string
  summary: string
  chapters: Chapter[]
}

export interface LessonRef {
  stage: Stage
  chapter: Chapter
  lesson: LessonMeta
  /** "basics/ohms-law": the lesson's id everywhere (URL, progress, content path). */
  key: string
  /** Position in the whole course, from 0. */
  index: number
}

export interface Words {
  title: string
  summary: string
}

/**
 * The catalogue in English, keyed by id (curriculum.en.ts). Structure (order, levels, minutes, slugs)
 * stays in the Chinese catalogue; only words live here. A missing entry falls back to Chinese.
 */
export interface CurriculumEn {
  stages?: Record<string, Words>
  chapters?: Record<string, Words & { terms?: string[] }>
  lessons?: Record<string, Words & { keywords?: string[] }>
}

export interface Curriculum {
  STAGES: Stage[]
  CHAPTERS: Chapter[]
  LESSONS: LessonRef[]
  findLesson(chapterId: string | undefined, slug: string | undefined): LessonRef | undefined
  findChapter(chapterId: string | undefined): { stage: Stage; chapter: Chapter } | undefined
  lessonPath(key: string): string
  chapterPath(chapterId: string): string
  stageText(stage: Stage, locale: Locale): Words
  chapterText(chapter: Chapter, locale: Locale): Words & { terms?: string[] }
  lessonText(key: string, lesson: LessonMeta, locale: Locale): Words & { keywords?: string[] }
  levelText(level: Level, locale: Locale): string
}

export const lessonPath = (key: string) => `/learn/${key}`
export const chapterPath = (chapterId: string) => `/learn/${chapterId}`

export function defineCurriculum(stages: Stage[], en: CurriculumEn = {}): Curriculum {
  const CHAPTERS = stages.flatMap((s) => s.chapters)
  const LESSONS: LessonRef[] = stages
    .flatMap((stage) => stage.chapters.flatMap((chapter) => chapter.lessons.map((lesson) => ({ stage, chapter, lesson, key: `${chapter.id}/${lesson.slug}`, index: 0 }))))
    .map((ref, index) => ({ ...ref, index }))
  const byKey = new Map(LESSONS.map((l) => [l.key, l]))
  return {
    STAGES: stages,
    CHAPTERS,
    LESSONS,
    findLesson: (chapterId, slug) => byKey.get(`${chapterId}/${slug}`),
    findChapter(chapterId) {
      for (const stage of stages) {
        const chapter = stage.chapters.find((c) => c.id === chapterId)
        if (chapter) return { stage, chapter }
      }
      return undefined
    },
    lessonPath,
    chapterPath,
    stageText: (stage, locale) => (locale === "en" && en.stages?.[stage.id]) || stage,
    chapterText: (chapter, locale) => (locale === "en" && en.chapters?.[chapter.id]) || chapter,
    lessonText: (key, lesson, locale) => (locale === "en" && en.lessons?.[key]) || lesson,
    levelText: (level, locale) => (locale === "en" ? LEVELS_EN[level] : level),
  }
}
