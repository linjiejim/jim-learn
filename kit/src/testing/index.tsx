/*
 * jim-learn/kit/testing: what every course's tests share. Rendering a kit page at an address inside the course,
 * the lesson smoke check (renders, has sections, widgets and quizzes, survives every control pushed to both
 * ends), the check of the chapter page's drawings and of
 * the chapters' words on the home page, and the share-card manifest check. jsdom shims: jim-learn/kit/testing/setup.
 *
 * The design guards and the theme contrast check stay jim-uiux's files in each course (src/tests/design): they come
 * from jim-uiux, not from the course series. A course on the kit points their themeFiles at the kit's theme.
 */
import fs from "node:fs"
import path from "node:path"
import type * as React from "react"
import { MDXProvider } from "@mdx-js/react"
import { act, fireEvent, render } from "@testing-library/react"
import { CourseProvider, type Course } from "../course.tsx"
import { mdxComponents } from "../mdx.tsx"
import { MemoryRouter, Route, Routes } from "../router.ts"
import type { Seo } from "../seo.ts"
import { OG_TEMPLATE } from "../seo.ts"
import { isDraftPage } from "../drafts.ts"
import { TooltipProvider } from "../ui/tooltip.tsx"

/**
 * Render `element` at `url` inside the course: the providers, a memory router, and (when `shell` is given) the
 * shell as the layout route around it, the way the course mounts its pages.
 */
export function renderInCourse(element: React.ReactNode, { course, url = "/", path = "*", shell }: { course: Course; url?: string; path?: string; shell?: React.ReactElement }) {
  const page = <Route path={path} element={element} />
  return render(
    <TooltipProvider>
      <CourseProvider course={course}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>{shell ? <Route element={shell}>{page}</Route> : page}</Routes>
        </MemoryRouter>
      </CourseProvider>
    </TooltipProvider>,
  )
}

/** Render a lesson's MDX the way the lesson page does: the kit's MDX components and the course's. */
export function renderLesson(Content: React.ComponentType, { course }: { course: Course }) {
  return render(
    <TooltipProvider>
      <CourseProvider course={course}>
        <MemoryRouter>
          <MDXProvider components={{ ...mdxComponents, ...course.extraMdx }}>
            <article className="lesson">
              <Content />
            </article>
          </MDXProvider>
        </MemoryRouter>
      </CourseProvider>
    </TooltipProvider>,
  )
}

const BROKEN = /NaN|undefined|\[object Object\]/
/** KaTeX renders a formula it cannot parse as red source text in a .katex-error span. */
const texErrors = (root: HTMLElement) => [...root.querySelectorAll(".katex-error")].map((e) => e.getAttribute("title") ?? e.textContent)

export interface LessonRules {
  /** At least this many <Quiz> (default 1). */
  minQuizzes?: number
  /** The last ## heading, when the course asks every lesson to end the same way ("小结"). */
  lastHeading?: string
  /** At least this many <Lab> widgets (default 1). */
  minWidgets?: number
}

/**
 * What a rendered lesson must hold, as a list of problems (empty when it passes): sections, widgets, quizzes, no
 * NaN / undefined / [object Object] in the text or the SVG, no formula KaTeX can't parse, also after every slider
 * is pushed to both ends and every switch, option and button inside the widgets is pressed.
 */
export function checkLesson(container: HTMLElement, { minQuizzes = 1, lastHeading, minWidgets = 1 }: LessonRules = {}): string[] {
  const problems: string[] = []
  const say = (ok: boolean, what: string) => ok || problems.push(what)
  const clean = (when: string) => {
    say(!BROKEN.test(container.textContent ?? ""), `broken text ${when}: ${(container.textContent ?? "").match(BROKEN)?.[0]}`)
    const tex = texErrors(container)
    say(tex.length === 0, `formulas KaTeX could not parse ${when}: ${tex.join(" | ")}`)
  }
  const h2 = [...container.querySelectorAll("h2")]
  say(h2.length > 1, "a lesson has sections (## headings)")
  say(container.querySelectorAll("[data-lab]").length >= minWidgets, `a lesson has at least ${minWidgets} <Lab> widget`)
  say(container.querySelectorAll("[data-quiz]").length >= minQuizzes, `a lesson has at least ${minQuizzes} <Quiz>`)
  if (lastHeading) say(h2.at(-1)?.textContent === lastHeading, `a lesson ends with ## ${lastHeading}`)
  clean("as loaded")
  for (const input of container.querySelectorAll<HTMLInputElement>("[data-lab] input[type=range]")) {
    for (const value of [input.min, input.max]) {
      act(() => {
        fireEvent.change(input, { target: { value } })
      })
      clean(`with a slider at ${value}`)
    }
  }
  for (const el of container.querySelectorAll<HTMLElement>("[data-lab] [role=switch], [data-lab] [role=radio], [data-lab] button:not([role=combobox]), [data-lab] [role=button]")) {
    act(() => {
      fireEvent.click(el)
    })
    clean(`after clicking ${el.getAttribute("aria-label") ?? el.textContent}`)
  }
  const bad = [...container.querySelectorAll("svg *")].filter((n) => [...n.attributes].some((a) => /NaN|undefined/.test(a.value)))
  say(bad.length === 0, `SVG attributes with NaN: ${bad.map((n) => n.outerHTML.slice(0, 120)).join(" | ")}`)
  return problems
}

export { checkArt } from "./art.tsx"
export { checkChapters } from "./chapters.ts"
export { isDraftPage }

/**
 * Share cards that are missing or say something else than their page (public/og/manifest.json, written by
 * `jim-learn-og cards`). Empty when every card is current; otherwise run `npx jim-learn-og cards`.
 */
export function staleOgCards({ root, seo }: { root: string; seo: Seo }): string[] {
  const file = path.join(root, "public/og/manifest.json")
  const manifest = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as { template: number; cards: Record<string, unknown> }) : { template: 0, cards: {} }
  if (manifest.template !== OG_TEMPLATE) return [`the card template changed (${manifest.template} → ${OG_TEMPLATE})`]
  return seo.SITE_PAGES.filter((p) => p.card && !isDraftPage(root, p.path))
    .filter((p) => JSON.stringify(manifest.cards[p.path]) !== JSON.stringify(p.card) || !fs.existsSync(path.join(root, "public", seo.ogImagePath(p))))
    .map((p) => p.path)
}

