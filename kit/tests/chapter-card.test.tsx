// @vitest-environment jsdom
/** The chapter cards on the home page: what they say, when their words drift, which drawing they carry. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, screen } from "@testing-library/react"
import { Circle } from "lucide-react"
import { ChapterCard, ChapterCards, ChapterGrid, defineCurriculum, type Chapter } from "../src/index.ts"
import { checkChapters, renderInCourse } from "../src/testing/index.tsx"
import { curriculum, makeCourse } from "./fixture.tsx"

/** jsdom lays nothing out: a 320 × 180 canvas and words of 60 × 20. */
const sizes = { clientWidth: 320, clientHeight: 180, offsetWidth: 60, offsetHeight: 20 }

beforeEach(() => {
  for (const [name, px] of Object.entries(sizes)) vi.spyOn(HTMLElement.prototype, name as "clientWidth", "get").mockReturnValue(px)
  // every card is near the screen
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      seen: (e: { isIntersecting: boolean }[]) => void
      constructor(seen: (e: { isIntersecting: boolean }[]) => void) {
        this.seen = seen
      }
      observe() {
        this.seen([{ isIntersecting: true }])
      }
      disconnect() {}
    },
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const show = async (course = makeCourse()) => {
  const view = renderInCourse(<ChapterCards />, { course })
  await act(async () => {})
  return view
}
const card = (name: RegExp) => screen.getByRole("link", { name })
const drifting = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>("[data-drift] > span")]

describe("chapter cards", () => {
  it("are one per chapter in order, with its stage, name and sentence, and no list of lessons", async () => {
    await show()
    const cards = screen.getAllByRole("link")
    expect(cards.map((c) => c.getAttribute("href"))).toEqual(["/learn/basics", "/learn/waves", "/learn/chips"])
    expect(cards[0].textContent).toBe("第一阶段 · 基础基础最基本的东西。")
  })

  it("carry the first lesson's drawing, the cover's when there is one, the chapter's icon when there is none", async () => {
    await show()
    expect(card(/最基本/).querySelector("[data-testid=first-drawing]")).toBeTruthy()
    expect(card(/芯片里有什么/).querySelector("svg.lucide-cpu")).toBeTruthy()
    cleanup()
    const course = makeCourse({ art: { "/src/art/basics.tsx": () => Promise.resolve({ default: { first: <path d="M0 0" />, second: <circle r={3} data-testid="cover" /> } }) } })
    const basics = course.curriculum.CHAPTERS[0]
    basics.cover = "second"
    await show(course)
    expect(card(/最基本/).querySelector("[data-testid=cover]")).toBeTruthy()
    delete basics.cover
  })

  it("let the words drift while the pointer is on the card, apart from each other and inside the drawing", async () => {
    await show()
    const el = card(/最基本/)
    expect(drifting(el)).toEqual([])
    fireEvent.pointerEnter(el, { pointerType: "mouse" })
    const words = drifting(el)
    expect(words.map((w) => w.textContent)).toEqual(["电压", "电流", "电阻", "接地", "回路"])
    const places = words.filter((w) => w.style.visibility === "visible").map((w) => ({ x: parseFloat(w.style.left), y: parseFloat(w.style.top) }))
    expect(places.length).toBeGreaterThanOrEqual(4)
    for (const [i, a] of places.entries()) {
      expect(a.x >= 0 && a.x + 60 <= 320 && a.y >= 0 && a.y + 20 <= 180).toBe(true)
      for (const b of places.slice(i + 1)) expect(Math.abs(a.x - b.x) >= 60 || Math.abs(a.y - b.y) >= 20, "two words overlap").toBe(true)
    }
    expect(el.querySelector("[data-drift]")!.getAttribute("aria-hidden")).toBe("true")
    fireEvent.pointerLeave(el)
    expect(drifting(el)).toEqual([])
  })

  it("stay as they are under a finger, and without words", async () => {
    await show()
    fireEvent.pointerEnter(card(/最基本/), { pointerType: "touch" })
    fireEvent.pointerEnter(card(/会动的东西/), { pointerType: "mouse" })
    expect(document.querySelector("[data-drift]")).toBeNull()
  })

  it("start the words afresh when the pointer comes back before they are gone", async () => {
    // jsdom has no animations: keep the ones asked for, and what became of them
    const made: { of: Element; state: string }[] = []
    const animate = function (this: Element) {
      const one = { of: this, state: "running", cancel: () => void (one.state = "cancelled"), pause: () => void (one.state = "paused") }
      made.push(one)
      return one
    }
    Object.assign(Element.prototype, { animate })
    try {
      await show()
      const el = card(/最基本/)
      fireEvent.pointerEnter(el, { pointerType: "mouse" })
      const first = made.filter((a) => a.of.matches("[data-drift] > span"))
      expect(first.length).toBeGreaterThan(0)
      fireEvent.pointerLeave(el)
      expect(new Set(first.map((a) => a.state))).toEqual(new Set(["paused"]))
      fireEvent.pointerEnter(el, { pointerType: "mouse" })
      expect(new Set(first.map((a) => a.state))).toEqual(new Set(["cancelled"]))
    } finally {
      delete (Element.prototype as { animate?: unknown }).animate
    }
  })

  it("say so when nothing in the chapter is written, and stand without any lesson", async () => {
    const empty = { id: "later", title: "以后", summary: "还没排课。", icon: Circle, lessons: [] }
    await show(makeCourse({ curriculum: defineCurriculum([...curriculum.STAGES, { id: "three", title: "第三阶段", summary: "", chapters: [empty] }]) }))
    expect(card(/还没排课/).textContent).toContain("以后编写中")
    expect(card(/还没排课/).querySelector("svg.lucide-circle")).toBeTruthy()
    expect(card(/最基本/).textContent).not.toContain("编写中")
  })

  it("show progress once there is some, and a tick at the end", () => {
    const one = (done: number) => {
      cleanup()
      renderInCourse(
        <ChapterGrid>
          <ChapterCard to="/x" title="一章" line="讲什么。" done={done} total={3} />
        </ChapterGrid>,
        { course: makeCourse() },
      )
      return screen.getByRole("link")
    }
    expect(one(0).textContent).toBe("一章讲什么。")
    expect(one(2).textContent).toContain("2/3")
    expect(one(3).textContent).not.toContain("/3")
    expect(screen.getByLabelText("已学完")).toBeTruthy()
  })
})

describe("checkChapters", () => {
  const with_ = (over: Partial<Chapter>) => defineCurriculum([{ id: "s", title: "s", summary: "s", chapters: [{ id: "c", title: "c", summary: "短。", icon: Circle, terms: ["甲", "乙", "丙", "丁"], lessons: curriculum.CHAPTERS[0].lessons, ...over }] }])
  it("passes a chapter that fits its card, and says what doesn't", () => {
    expect(checkChapters(with_({}))).toEqual([])
    expect(checkChapters(with_({ summary: "字".repeat(40) }))).toEqual([expect.stringContaining("4 too many")])
    expect(checkChapters(with_({ terms: ["甲"] }))).toEqual([expect.stringContaining("1 terms")])
    expect(checkChapters(with_({ terms: ["甲", "甲", "乙", "丙"] }))).toEqual([expect.stringContaining("twice")])
    expect(checkChapters(with_({ terms: ["甲", "乙", "丙", "一二三四五六七八九十"] }))).toEqual([expect.stringContaining("too long")])
    expect(checkChapters(with_({ cover: "nope" }))).toEqual([expect.stringContaining("nope")])
  })
})
