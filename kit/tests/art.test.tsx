/** The drawing parts whose geometry is worked out: a curve is its formula and stops at its box, an arrow points where it goes. */
import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { Arrow, Curve, Word } from "../src/art/index.ts"

const box = { x: 0, y: 0, w: 100, h: 100 }
const paths = (svg: string) => [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1])

describe("Curve", () => {
  it("goes through the formula's points", () => {
    const [d] = paths(renderToStaticMarkup(<Curve {...box} f={(t) => t * t} steps={2} />))
    expect(d).toBe("M0 100L50 75L100 0")
  })

  it("ends on the edge it crosses, and comes back where the formula does", () => {
    // 2t reaches the top halfway
    expect(paths(renderToStaticMarkup(<Curve {...box} f={(t) => 2 * t} steps={4} />))[0]).toBe("M0 100L25 50L50 0")
    // over the top, out of the box, and back in
    const [d] = paths(renderToStaticMarkup(<Curve {...box} f={(t) => 2 - Math.abs(t - 0.5) * 4} steps={4} />))
    expect(d).toBe("M0 100L25 0M75 0L100 100")
  })
})

it("Arrow draws its head at the end it points to, along its direction", () => {
  const head = (el: React.ReactElement) => paths(renderToStaticMarkup(el))[0].split("M")[2]
  expect(head(<Arrow x={10} y={10} w={20} />)).toBe("24 5L30 10L24 15")
  expect(head(<Arrow x={10} y={10} to={[10, 40]} />)).toBe("15 34L10 40L5 34")
})

it("Word is centred on the point, or beside it on the same height", () => {
  const anchor = (el: React.ReactElement) => /text-anchor="(\w+)"/.exec(renderToStaticMarkup(el))?.[1]
  expect([<Word x={0} y={0} middle children="a" />, <Word x={0} y={0} middle start children="a" />, <Word x={0} y={0} middle end children="a" />, <Word x={0} y={0} children="a" />].map(anchor)).toEqual(["middle", "start", "end", "start"])
})
