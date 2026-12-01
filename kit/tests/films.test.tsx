// @vitest-environment jsdom
/**
 * The film stage's motion helpers: a landing that overshoots and settles, a flash that comes and goes, a keyed
 * camera (cuts under reduced motion), and the layer it moves.
 */
import { describe, expect, it } from "vitest"
import { render } from "@testing-library/react"
import { H, W, World, camera, pulse, spring } from "../src/films/index.ts"

describe("film motion", () => {
  it("spring lands: nothing before, a little overshoot, settled after a second", () => {
    expect(spring(1, 2)).toBe(0)
    const peak = Math.max(...Array.from({ length: 100 }, (_, i) => spring(i / 100, 0)))
    expect(peak).toBeGreaterThan(1.05)
    expect(peak).toBeLessThan(1.2)
    expect(spring(1.5, 0)).toBeCloseTo(1, 2)
  })

  it("pulse comes and goes", () => {
    expect(pulse(0, 0)).toBe(0)
    expect(pulse(0.3, 0)).toBeCloseTo(1)
    expect(pulse(0.6, 0)).toBe(0)
  })

  it("camera moves between keys, zooms in log space, and cuts under reduced motion", () => {
    const keys = [
      { t: 0, x: 50, y: 28, zoom: 1 },
      { t: 2, x: 40, y: 20, zoom: 4 },
    ]
    expect(camera(1, keys)).toEqual({ x: 50, y: 28, zoom: 1 })
    const mid = camera(2.45, keys)
    expect(mid.x).toBeCloseTo(45)
    expect(mid.zoom).toBeCloseTo(2)
    expect(camera(3, keys).zoom).toBeCloseTo(4)
    expect(camera(2.01, keys, true)).toEqual({ x: 40, y: 20, zoom: 4 })
  })

  it("World leaves an unmoved camera alone and transforms a moved one", () => {
    const { container, rerender } = render(<World cam={{ x: W / 2, y: H / 2, zoom: 1 }}>x</World>)
    expect((container.firstElementChild as HTMLElement).style.transform).toBe("")
    rerender(<World cam={{ x: 40, y: 20, zoom: 2 }}>x</World>)
    expect((container.firstElementChild as HTMLElement).style.transform).toContain("scale(2)")
  })
})
