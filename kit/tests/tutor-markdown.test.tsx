// @vitest-environment jsdom
/**
 * An answer being drawn while it arrives: what is only half written (a formula, a named block, a link) is not
 * drawn as an error, and a formula that is wrong once it is whole is not shown in red.
 */
import "../src/testing/setup.ts"
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { CourseProvider } from "../src/index.ts"
import { quizBlock } from "../src/tutor/blocks.tsx"
import { Markdown, TutorEnvContext } from "../src/tutor/Markdown.tsx"
import { makeCourse } from "./fixture.tsx"

const F = "```"
/** Walking an answer in one character at a time draws it a hundred times or more: room for that on a busy machine. */
const WALK = 30_000
const course = makeCourse()

function draw(text: string, streaming = true) {
  return render(
    <CourseProvider course={course}>
      <MemoryRouter>
        <TutorEnvContext.Provider value={{ blocks: { quiz: quizBlock } }}>
          <Markdown text={text} streaming={streaming} />
        </TutorEnvContext.Provider>
      </MemoryRouter>
    </CourseProvider>,
  )
}

const errors = () => document.querySelectorAll(".katex-error").length
const formulas = () => document.querySelectorAll(".katex").length
/** The words of an answer without its drawn formulas (KaTeX keeps a formula's source inside, for screen readers). */
function prose(container: HTMLElement) {
  const copy = container.cloneNode(true) as HTMLElement
  for (const drawn of copy.querySelectorAll(".katex")) drawn.remove()
  return copy.textContent ?? ""
}

afterEach(() => cleanup())

describe("an answer still arriving", () => {
  it("shows a placeholder where a formula set apart is being written, and the formula once it has closed", () => {
    const { rerender, container } = draw("电流是：\n\n$$\nI = \\frac{V}{")
    expect(screen.getByRole("status", { name: "正在写公式" })).toBeTruthy()
    expect(errors()).toBe(0)
    expect(formulas()).toBe(0)
    expect(prose(container)).toBe("电流是：")
    // every length it passes through on the way: never an error
    const whole = "电流是：\n\n$$\nI = \\frac{V}{R}\n$$\n\n其中 $R$ 是电阻。"
    for (let n = 1; n <= whole.length; n++) {
      rerender(wrap(whole.slice(0, n)))
      expect(errors(), whole.slice(0, n)).toBe(0)
    }
    expect(screen.queryByRole("status")).toBeNull()
    expect(document.querySelectorAll(".katex-display").length).toBe(1)
    expect(formulas()).toBe(2)
  }, WALK)

  it("draws no error on the way through formulas written the other ways", () => {
    const whole = "一行的写法 $$P = \\frac{U^2}{R}$$ 也常见。\n\n\\[ U = I \\times R \\]\n\n行内 \\(I = \\frac{U}{R}\\) 和 **加粗的 $U_{R1}$**，见 [串联](/learn/basics/first)。"
    const { rerender, container } = draw("")
    for (let n = 1; n <= whole.length; n++) {
      rerender(wrap(whole.slice(0, n)))
      expect(errors(), whole.slice(0, n)).toBe(0)
      // no raw markup of a formula or a link on the way: no dollars, no brackets with an address
      expect(prose(container), whole.slice(0, n)).not.toMatch(/\$|\]\(|\\frac/)
    }
    expect(formulas()).toBe(4)
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/learn/basics/first")
  }, WALK)

  it("keeps a named block as its placeholder until it closes", () => {
    const quiz = `${F}quiz\n{"question":"电阻翻倍，电流？","options":["减半","翻倍"],"answer":0}\n${F}`
    const { rerender, container } = draw("")
    for (let n = 1; n < quiz.length; n++) {
      rerender(wrap(quiz.slice(0, n)))
      // never the JSON as code, never a block named by half a name
      expect(container.querySelector("pre"), quiz.slice(0, n)).toBeNull()
    }
    expect(screen.getByText("正在出题…")).toBeTruthy()
    rerender(wrap(quiz))
    expect(screen.getByText("电阻翻倍，电流？")).toBeTruthy()
  }, WALK)
})

describe("an answer that is whole", () => {
  it("shows a formula KaTeX can't read as its source in the text's colour, not as an error in red", () => {
    draw("这个写错了：$\\frac{1}{$，这个命令不存在：$\\nosuchcommand{x}$。", false)
    expect(document.body.innerHTML).not.toMatch(/cc0000/i)
    const failed = document.querySelector<HTMLElement>(".katex-error")
    expect(failed?.textContent).toContain("\\frac{1}{")
    expect(failed?.getAttribute("style")?.toLowerCase()).toContain("currentcolor")
  })

  it("shows what an answer cut off mid-formula left behind without an error in red", () => {
    draw("电流是：\n\n$$\nI = \\frac{V}{", false)
    expect(document.body.innerHTML).not.toMatch(/cc0000/i)
    expect(screen.queryByRole("status")).toBeNull()
  })
})

function wrap(text: string) {
  return (
    <CourseProvider course={course}>
      <MemoryRouter>
        <TutorEnvContext.Provider value={{ blocks: { quiz: quizBlock } }}>
          <Markdown text={text} streaming />
        </TutorEnvContext.Provider>
      </MemoryRouter>
    </CourseProvider>
  )
}
