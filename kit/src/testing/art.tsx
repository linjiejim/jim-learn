/*
 * jim-learn/kit/testing/art: the check of the chapter page's drawings on its own. It needs React and nothing else, no
 * DOM and no MDX, so a course that takes only the shell (Turnery) can run it too; jim-learn/kit/testing has it as well.
 */
import { renderToStaticMarkup } from "react-dom/server"
import { CourseProvider, LocaleContext, type Course } from "../course.tsx"
import type { Locale } from "../locale.ts"

/**
 * What is wrong with the drawings on the chapter page's cards (src/art/<chapter>.tsx), as a list, empty when all is
 * well: every written lesson has one and there are none left over, each draws something, with no NaN or undefined, its
 * words are large enough to read (11 on the 320 × 180 canvas), and none is Chinese on an English page. Whether words
 * overlap or run off the canvas takes a browser: jim-learn-audit.
 *
 * `lessons`: the keys that need a drawing ("<chapter>/<slug>"), for a course whose catalogue isn't the kit's;
 * `locales`: the languages to draw it in, for one whose language isn't the kit's to switch (Turnery).
 */
export async function checkArt(
  course: Course,
  { lessons = [...course.written], locales = course.published.en ? ["zh", "en"] : ["zh"] }: { lessons?: string[]; locales?: Locale[] } = {},
): Promise<string[]> {
  const problems: string[] = []
  const missing = new Set(lessons)
  for (const chapterId of course.art.chapters) {
    const drawings = await course.art.load(chapterId)
    if (!drawings) problems.push(`${chapterId}: the file doesn't load, or has no default export`)
    for (const [slug, drawing] of Object.entries(drawings ?? {})) {
      const key = `${chapterId}/${slug}`
      if (!missing.delete(key)) problems.push(`${key}: a drawing for a lesson that isn't there`)
      for (const locale of locales) {
        const svg = renderToStaticMarkup(
          <CourseProvider course={course}>
            <LocaleContext.Provider value={locale}>
              <svg>{drawing}</svg>
            </LocaleContext.Provider>
          </CourseProvider>,
        )
        if (!/<(path|rect|circle|ellipse|line|polyline|polygon|text)\b/.test(svg)) problems.push(`${key}: draws nothing`)
        if (/NaN|undefined/.test(svg)) problems.push(`${key}: NaN or undefined in the SVG`)
        for (const [, attributes, inside] of svg.matchAll(/<text\b([^>]*)>(.*?)<\/text>/gs)) {
          const word = inside!.replace(/<[^>]*>/g, "")
          const size = Number(/font-size="([^"]+)"/.exec(attributes!)?.[1])
          if (size < 11) problems.push(`${key}: "${word}" is set at ${size}, under 11`)
          if (locale === "en" && /\p{Script=Han}/u.test(word)) problems.push(`${key}: "${word}" is Chinese on the English page`)
        }
      }
    }
  }
  for (const key of missing) problems.push(`${key}: no drawing (${key.split("/")[0]}.tsx)`)
  return [...new Set(problems)]
}
