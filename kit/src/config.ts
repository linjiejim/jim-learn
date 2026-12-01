/*
 * jim-learn/kit/config: the parts of the kit with no React, for vite.config.ts, the Node scripts and a course's
 * own config files (site.config.ts, curriculum.ts, seo.ts). Everything here is also exported from jim-learn/kit.
 */
export { defineSite, publishedOf, type SiteConfig } from "./site-config.ts"
export { defineCurriculum, chapterPath, lessonPath, LEVELS_EN, LEVEL_TONE, type Chapter, type Curriculum, type CurriculumEn, type LessonMeta, type LessonRef, type Level, type Stage, type Words } from "./curriculum.ts"
export { DEFAULT_LOCALE, LANG_TAG, LOCALES, LOCALE_NAME, OG_LOCALE, localeOf, pick, stripLocale, withLocale, type Locale, type Localized, type Published } from "./locale.ts"
export { KIT_TEXT, mergeText, type KitText, type TextOverrides } from "./text.ts"
export { createSeo, OG_TEMPLATE, type OgCard, type PageMeta, type Seo, type SeoOptions } from "./seo.ts"
export { glossaryText, type GlossaryEntry } from "./glossary.ts"
