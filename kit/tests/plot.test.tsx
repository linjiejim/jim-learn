// @vitest-environment jsdom
/**
 * Plot puts its labels where they cover the least: off the plotted lines, off the dots, off each other.
 */
import "../src/testing/setup.ts"
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render } from "@testing-library/react"
import { Plot } from "../src/lab/index.ts"

afterEach(() => cleanup())

const rising = { fn: (v: number) => v, label: "y = x" }

describe("plot labels", () => {
  it("move a marker's label off a line that runs through its usual spot", () => {
    // the usual spot is up and to the right of the dot, which a rising line crosses; up and to the left is clear
    const { container } = render(<Plot x={{ min: 0, max: 1 }} y={{ min: 0, max: 1 }} series={[rising]} markers={[{ x: 0.5, y: 0.5, label: "50 ms" }]} hover={false} />)
    const label = [...container.querySelectorAll("text")].find((t) => t.textContent === "50 ms")!
    expect(label.getAttribute("text-anchor")).toBe("end")
    expect(Number(label.getAttribute("y"))).toBeLessThan(Number(container.querySelector("circle")!.getAttribute("cy")))
  })

  it("keep the usual spot when it is clear", () => {
    const flat = { fn: () => 0.1, label: "flat" }
    const { container } = render(<Plot x={{ min: 0, max: 1 }} y={{ min: 0, max: 1 }} series={[flat]} markers={[{ x: 0.3, y: 0.6, label: "here" }]} hover={false} />)
    const label = [...container.querySelectorAll("text")].find((t) => t.textContent === "here")!
    expect(label.getAttribute("text-anchor")).toBe("start")
  })

  it("put a reference line's label beside the line on the side the curve isn't", () => {
    // a curve shooting up just right of the line, like utilization's 1/(1-ρ) on a phone: the label at the top goes left
    const steep = { points: [[0, 0], [0.82, 0], [0.84, 10]] as [number, number][], label: "steep" }
    const { container } = render(<Plot x={{ min: 0, max: 1 }} y={{ min: 0, max: 10 }} series={[steep]} lines={[{ x: 0.8, label: "80%" }]} hover={false} />)
    const label = [...container.querySelectorAll("text")].find((t) => t.textContent === "80%")!
    expect(label.getAttribute("text-anchor")).toBe("end")
    expect(container.querySelector("svg[data-plot]")).toBeTruthy()
  })
})
