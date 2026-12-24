// @vitest-environment jsdom
/**
 * Reading the page for the tutor: a passage as plain text (formulas as TeX, a widget by its name), the passage
 * a selection covers, the section it sits in, and finding a kept passage again after the page was redrawn.
 */
import "../src/testing/setup.ts"
import { beforeEach, describe, expect, it } from "vitest"
import { indexPage, pageText, pickedPassage, sectionBefore, toPlain } from "../src/tutor/page.ts"

const katex = (tex: string, display = false) => {
  const inline = `<span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">${tex}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true"><span>rendered</span></span></span>`
  return display ? `<span class="katex-display">${inline}</span>` : inline
}

const LESSON = `
  <article class="lesson">
    <h2 id="一个公式">一个公式</h2>
    <p id="p1">流过电阻的电流，等于电压除以阻值：</p>
    <p id="f1">${katex("I = \\frac{V}{R}", true)}</p>
    <p id="p2">把 ${katex("I = V / R")} 变形，就得到另外两种写法。</p>
    <h2 id="动手验证">动手验证</h2>
    <figure data-lab><header><figcaption>欧姆定律实验台</figcaption><button>恢复初始值</button></header><div>V = 5.0 V</div></figure>
    <p id="p3">电阻越小，线越陡。<button>复制</button></p>
    <ul><li>电压翻倍，电流也翻倍。</li><li>电阻越小，线越陡。</li></ul>
  </article>`

let root: HTMLElement

beforeEach(() => {
  document.body.innerHTML = `<div data-tutor-page>${LESSON}</div>`
  root = document.querySelector("[data-tutor-page]") as HTMLElement
})

function select(start: [Node, number], end: [Node, number]): Selection {
  const range = document.createRange()
  range.setStart(...start)
  range.setEnd(...end)
  const selection = document.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  return selection
}

const textIn = (id: string, at = 0) => document.getElementById(id)!.childNodes[at]

describe("toPlain", () => {
  it("reads formulas as TeX, a widget as its name, and skips controls", () => {
    const text = toPlain(root)
    expect(text).toContain("$$I = \\frac{V}{R}$$")
    expect(text).toContain("把 $I = V / R$ 变形")
    expect(text).toContain("[欧姆定律实验台]")
    expect(text).not.toContain("rendered")
    expect(text).not.toContain("恢复初始值")
    expect(text).not.toContain("V = 5.0 V")
    expect(text).not.toContain("复制")
    expect(text.split("\n")[0]).toBe("一个公式")
  })

  it("cuts a long page for the model", () => {
    expect(pageText(root, 30).length).toBeLessThanOrEqual(32)
    expect(pageText(root, 30).endsWith("…")).toBe(true)
  })
})

describe("pickedPassage", () => {
  it("takes the selected words with what stands either side of them", () => {
    const node = textIn("p3")
    const picked = pickedPassage(select([node, 0], [node, 5]), root)
    expect(picked?.text).toBe("电阻越小，")
    expect(picked?.suffix.startsWith("线越陡。")).toBe(true)
    expect(picked?.prefix.endsWith("[欧姆定律实验台]")).toBe(true)
  })

  it("takes a formula whole when the selection cuts into it", () => {
    const inside = document.querySelector("#p2 .katex-html span")!.firstChild!
    const picked = pickedPassage(select([textIn("p2"), 0], [inside, 3]), root)
    expect(picked?.text).toBe("把 $I = V / R$")
  })

  it("leaves out a formula the selection only touches (a triple click on the paragraph before it)", () => {
    // the browser ends such a selection at the very start of the next block: inside the formula, before any of it
    for (const end of [document.getElementById("f1")!, document.querySelector("#f1 .katex-display")!, document.querySelector("#f1 .katex")!]) {
      const picked = pickedPassage(select([textIn("p1"), 0], [end, 0]), root)
      expect(picked?.text).toBe("流过电阻的电流，等于电压除以阻值：")
    }
  })

  it("refuses a selection too short, inside a widget, or reaching outside the page", () => {
    const node = textIn("p3")
    expect(pickedPassage(select([node, 0], [node, 1]), root)).toBeNull()
    const lab = document.querySelector("[data-lab] div")!.firstChild!
    expect(pickedPassage(select([lab, 0], [lab, 5]), root)).toBeNull()
    document.body.insertAdjacentHTML("beforeend", "<p id='outside'>页面外面的一句话</p>")
    expect(pickedPassage(select([node, 0], [document.getElementById("outside")!.firstChild!, 3]), root)).toBeNull()
    expect(pickedPassage(null, root)).toBeNull()
  })
})

describe("sectionBefore", () => {
  it("is the last heading before the passage", () => {
    const range = document.createRange()
    range.selectNodeContents(document.getElementById("p3")!)
    expect(sectionBefore(root, range)).toEqual({ id: "动手验证", text: "动手验证" })
    range.selectNodeContents(document.getElementById("p1")!)
    expect(sectionBefore(root, range)?.id).toBe("一个公式")
  })
})

describe("indexPage", () => {
  it("finds a passage again by its words", () => {
    const node = textIn("p1")
    const picked = pickedPassage(select([node, 0], [node, 8]), root)!
    // the page is drawn again: new nodes, same words
    root.innerHTML = LESSON
    const range = indexPage(root).locate(picked)
    expect(range?.toString()).toBe("流过电阻的电流，")
  })

  it("tells apart two places with the same words by what surrounds them", () => {
    const li = document.querySelectorAll("li")[1].firstChild!
    const picked = pickedPassage(select([li, 0], [li, 9]), root)!
    expect(picked.text).toBe("电阻越小，线越陡。")
    const range = indexPage(root).locate(picked)
    expect(range?.startContainer.parentElement?.tagName).toBe("LI")
    const first = pickedPassage(select([textIn("p3"), 0], [textIn("p3"), 9]), root)!
    expect(indexPage(root).locate(first)?.startContainer.parentElement?.id).toBe("p3")
  })

  it("covers a formula and words across blocks", () => {
    const picked = { text: "等于电压除以阻值：\n\n$$I = \\frac{V}{R}$$\n\n把 $I = V / R$ 变形", prefix: "", suffix: "" }
    const range = indexPage(root).locate(picked)
    expect(range).not.toBeNull()
    expect(toPlain(range!.cloneContents())).toBe("等于电压除以阻值：\n\n$$I = \\frac{V}{R}$$\n\n把 $I = V / R$ 变形")
  })

  it("still finds a passage when the text around it was edited, and says so when its own words are gone", () => {
    const node = textIn("p3")
    const picked = pickedPassage(select([node, 0], [node, 9]), root)!
    document.querySelector("ul")!.remove()
    document.getElementById("p1")!.textContent = "这一段改写过了。"
    expect(indexPage(root).locate(picked)?.toString()).toBe("电阻越小，线越陡。")
    document.getElementById("p3")!.textContent = "这句话也改掉了。"
    expect(indexPage(root).locate(picked)).toBeNull()
  })
})
