/**
 * Getting a model's markdown ready to draw: formulas written the other way, blocks cut for streaming, and
 * what is still open at the end of a block that hasn't finished arriving.
 */
import { describe, expect, it } from "vitest"
import { closeOpen, fenced, normalizeFences, normalizeMath, splitBlocks, tidy } from "../src/tutor/md.ts"

const F = "```"

describe("normalizeMath", () => {
  it("turns \\( \\) and \\[ \\] into dollars", () => {
    expect(normalizeMath("把 \\(I = V / R\\) 看成直线")).toBe("把 $I = V / R$ 看成直线")
    expect(normalizeMath("所以\n\\[\nI = \\frac{V}{R}\n\\]\n完")).toContain("$$\nI = \\frac{V}{R}\n$$")
  })

  it("sets a formula apart when it has a line to itself, as models write it", () => {
    const tex = String.raw`\text{斜率} = \frac{\Delta I}{\Delta V}`
    expect(splitBlocks(normalizeMath(`所以\n\n$$${tex}$$\n\n而欧姆定律`))).toEqual(["所以", `$$\n${tex}\n$$`, "而欧姆定律"])
    // right under a line of text too, without an empty line between
    expect(splitBlocks(normalizeMath("例 1：5 V 接 1 kΩ。\n$$P = 25 mW$$\n也可以验算。"))).toEqual(["例 1：5 V 接 1 kΩ。", "$$\nP = 25 mW\n$$", "也可以验算。"])
  })

  it("leaves a formula already set apart, and one inside a sentence, as they are", () => {
    expect(normalizeMath("$$\nI = V / R\n$$")).toBe("$$\nI = V / R\n$$")
    expect(normalizeMath("定义 $$r = V / I$$ 为静态电阻")).toBe("定义 $$r = V / I$$ 为静态电阻")
    expect(normalizeMath("$$a$$ 和 $$b$$")).toBe("$$a$$ 和 $$b$$")
  })

  it("leaves code alone, fenced or inline", () => {
    const text = `看 \`\\(x\\)\` 和\n${F}js\nconst re = /\\(a\\)/\n${F}\n再看 \\(y\\)`
    const out = normalizeMath(text)
    expect(out).toContain("`\\(x\\)`")
    expect(out).toContain("/\\(a\\)/")
    expect(out).toContain("再看 $y$")
  })

  it("returns text without such formulas untouched", () => {
    const text = "价格是 $5，$I = 1$。"
    expect(normalizeMath(text)).toBe(text)
  })
})

describe("normalizeFences", () => {
  it("moves a block's contents off the fence's own line", () => {
    const json = '{"question":"电流是多少？","options":["1 A","2 A"],"answer":0}'
    expect(normalizeFences(`好：\n\n${F}quiz: ${json}\n${F}`)).toBe(`好：\n\n${F}quiz\n${json}\n${F}`)
    expect(normalizeFences(`${F}quiz ${json}\n${F}`)).toBe(`${F}quiz\n${json}\n${F}`)
    expect(fenced(tidy(`${F}quiz: ${json}\n${F}`), "quiz")).toEqual([json])
  })

  it("leaves ordinary code fences alone, a note after the language included", () => {
    const code = `${F}js title="a.js"\nconst a = { b: 1 }\n${F}`
    expect(normalizeFences(code)).toBe(code)
    // a line inside a code block that looks like such a fence
    const inside = `${F}md\n${F}quiz {"x":1}\n${F}`
    expect(normalizeFences(inside).split("\n")[0]).toBe(`${F}md`)
  })
})

describe("splitBlocks", () => {
  it("splits at blank lines", () => {
    expect(splitBlocks("第一段\n\n第二段\n\n\n第三段")).toEqual(["第一段", "第二段", "第三段"])
  })

  it("keeps a code fence and a display formula whole, blank lines included", () => {
    const code = `${F}c\nint a;\n\nint b;\n${F}`
    const math = "$$\na\n\nb\n$$"
    expect(splitBlocks(`前\n\n${code}\n\n${math}\n\n后`)).toEqual(["前", code, math, "后"])
  })

  it("keeps a list with blank lines between its items as one block", () => {
    const list = "1. 一\n\n2. 二\n\n3. 三"
    expect(splitBlocks(`开头\n\n${list}\n\n结尾`)).toEqual(["开头", list, "结尾"])
  })
})

describe("closeOpen", () => {
  it("closes a code fence that hasn't closed and says so", () => {
    expect(closeOpen(`${F}quiz\n{"question":`)).toEqual({ text: `${F}quiz\n{"question":\n${F}`, fence: true })
  })

  it("closes a display formula, a bold run and an inline formula cut off mid-way", () => {
    expect(closeOpen("$$\nI = \\frac{V}")).toEqual({ text: "$$\nI = \\frac{V}\n$$", fence: false })
    expect(closeOpen("这是**重点").text).toBe("这是**重点**")
    expect(closeOpen("电流 $I = V").text).toBe("电流 $I = V$")
  })

  it("leaves a finished block as it is", () => {
    const done = `一句 **话** 和 $x$。\n\n${F}c\nint a;\n${F}`
    expect(closeOpen(done)).toEqual({ text: done, fence: false })
  })
})

describe("fenced", () => {
  it("finds the closed blocks of a name", () => {
    expect(fenced(`a\n\n${F}quiz\n{"q":1}\n${F}\n\nb\n\n${F}quiz\n{"q":2`, "quiz")).toEqual(['{"q":1}'])
  })
})
