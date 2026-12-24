import type { Curriculum } from "../curriculum.ts"
import type { Locale } from "../locale.ts"

const HAN = /\p{Script=Han}|[，。：；、！？「」《》（）]/u
/** How wide a text runs, in Chinese characters: a letter takes a little over half of one. */
const width = (text: string) => [...text].reduce((sum, c) => sum + (HAN.test(c) ? 1 : 0.55), 0)

/** Two lines on the home page's card at its narrowest. */
const LINE = 36
/** A word that can drift over the drawing without filling it. */
const TERM = 9

/**
 * What is wrong with the chapters' words on the home page's cards, as a list, empty when all is well: a summary that
 * runs past two lines, a chapter without its four to seven drifting words, a word too long to drift, the same word
 * twice, a cover that isn't one of its lessons.
 */
export function checkChapters(curriculum: Curriculum, { locales = ["zh"] }: { locales?: Locale[] } = {}): string[] {
  const problems: string[] = []
  for (const chapter of curriculum.CHAPTERS) {
    if (chapter.cover && !chapter.lessons.some((l) => l.slug === chapter.cover)) problems.push(`${chapter.id}: cover "${chapter.cover}" isn't one of its lessons`)
    for (const locale of locales) {
      const at = locales.length > 1 ? `${chapter.id} (${locale})` : chapter.id
      const { summary, terms = [] } = curriculum.chapterText(chapter, locale)
      const over = Math.round(width(summary) - LINE)
      if (over > 0) problems.push(`${at}: the summary runs past two lines, ${over} too many: ${summary}`)
      if (terms.length < 4 || terms.length > 7) problems.push(`${at}: ${terms.length} terms, four to seven wanted`)
      if (new Set(terms).size < terms.length) problems.push(`${at}: a term twice`)
      for (const term of terms) if (width(term) > TERM) problems.push(`${at}: the term "${term}" is too long to drift`)
    }
  }
  return problems
}
