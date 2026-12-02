// @vitest-environment jsdom
/**
 * The one-question check: a wrong pick shows that option's hint, the right one shows the explanation, and the
 * option group is named by the question for screen readers.
 */
import "../src/testing/setup.ts"
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { Quiz } from "../src/lab/index.ts"

afterEach(cleanup)

const props = {
  question: "8 kHz 采样 5 kHz 正弦，看起来像多少？",
  options: ["5 kHz", "4 kHz", "3 kHz"],
  answer: 2,
  explain: "|5 − 8| = 3 kHz。",
}

function feedback(container: HTMLElement) {
  return container.querySelector("[aria-live]")?.textContent ?? ""
}

describe("Quiz", () => {
  it("names the option group by the question", () => {
    render(<Quiz {...props} />)
    expect(screen.getByRole("radiogroup", { name: props.question })).toBeTruthy()
  })

  it("shows the picked wrong option's hint, and the explanation only when right", () => {
    const { container } = render(<Quiz {...props} hints={["超过了一半采样率。", "4 kHz 只是上限。", ""]} />)
    const [a, b, c] = screen.getAllByRole("radio")

    fireEvent.click(b)
    expect(feedback(container)).toContain("不对")
    expect(feedback(container)).toContain("4 kHz 只是上限。")
    expect(feedback(container)).not.toContain("超过了一半采样率。")
    expect(feedback(container)).not.toContain(props.explain)

    fireEvent.click(a)
    expect(feedback(container)).toContain("超过了一半采样率。")
    expect(feedback(container)).not.toContain("4 kHz 只是上限。")

    fireEvent.click(c)
    expect(feedback(container)).toContain("答对了")
    expect(feedback(container)).toContain(props.explain)
    expect(feedback(container)).not.toContain("上限")
  })

  it("without hints, a wrong pick only says to try again", () => {
    const { container } = render(<Quiz {...props} />)
    fireEvent.click(screen.getAllByRole("radio")[1])
    expect(feedback(container)).toBe("不对，再想想。")
  })

  it("keeps the options in order across retries", () => {
    render(<Quiz {...props} />)
    // the option's own text, without the letter badge (it turns into a ✓ or ✗ icon once picked)
    const order = () => screen.getAllByRole("radio").map((r) => r.lastElementChild?.textContent)
    const before = order()
    fireEvent.click(screen.getAllByRole("radio")[0])
    fireEvent.click(screen.getAllByRole("radio")[1])
    expect(order()).toEqual(before)
  })
})
