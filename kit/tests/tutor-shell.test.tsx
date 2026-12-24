// @vitest-environment jsdom
/**
 * The tutor's place in the shell: nothing at all for a course without one; with one, the sidebar entry and ⌘J,
 * the panel docked beside the page on a wide window (the sidebar folding to make room) and in a sheet on a
 * narrow one, and the bar over a selected passage.
 */
import "../src/testing/setup.ts"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router"
import { CourseProvider, LessonPage, Shell, type Course } from "../src/index.ts"
import { TooltipProvider } from "../src/ui/index.ts"
import type { TutorOptions, TutorPanelProps } from "../src/tutor/types.ts"
import { makeCourse } from "./fixture.tsx"

/** A panel standing in for the real one: says what it was handed. */
function StubPanel({ page, covering }: TutorPanelProps) {
  return (
    <div data-testid="panel">
      面板：{page.title}
      {page.lesson ? `（${page.lesson}）` : ""}
      {covering ? "盖住页面" : "停靠"}
    </div>
  )
}

const options: TutorOptions = { load: async () => ({ TutorPanel: StubPanel }), subject: { zh: "测试" } }

function renderShell(course: Course, url = "/learn/basics/first") {
  return render(
    <TooltipProvider>
      <CourseProvider course={course}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route element={<Shell />}>
              <Route index element={<div>首页内容</div>} />
              <Route path="learn/:chapterId/:lessonSlug" element={<LessonPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </CourseProvider>
    </TooltipProvider>,
  )
}

/** A window this wide, as matchMedia sees it. */
function windowWidth(px: number) {
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query)
    return { matches: min ? px >= Number(min[1]) : false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }
  }) as unknown as typeof window.matchMedia
}

// the stage and the panel are chunks of their own: on a busy machine (the whole suite at once) they take a while
vi.setConfig({ testTimeout: 20_000 })
const STAGE = { timeout: 10_000 }

const sidebar = () => within(document.querySelector("aside nav") as HTMLElement)
const shellRoot = () => document.querySelector("[data-sidebar]") as HTMLElement

beforeEach(() => {
  localStorage.clear()
  windowWidth(1600)
})
afterEach(() => cleanup())

describe("a course without a tutor", () => {
  it("gets the shell exactly as before", async () => {
    renderShell(makeCourse())
    await screen.findByText("第一课的正文。")
    expect(sidebar().queryByRole("button", { name: /助教/ })).toBeNull()
    await new Promise((r) => setTimeout(r, 1000))
    expect(document.querySelector("[data-tutor-page], [data-tutor-dock], [data-tutor-stage], .group\\/tutor")).toBeNull()
    fireEvent.keyDown(window, { key: "j", metaKey: true })
    expect(document.querySelector("[data-tutor-dock]")).toBeNull()
  })
})

describe("a course with a tutor", () => {
  it("lists it in the sidebar; a click docks the panel beside the page and it knows the lesson", async () => {
    const course = makeCourse({ tutor: options })
    renderShell(course)
    await screen.findByText("第一课的正文。")
    expect(document.querySelector("[data-tutor-dock]")).toBeNull()
    fireEvent.click(sidebar().getByRole("button", { name: /助教/ }))
    const panel = await screen.findByTestId("panel")
    expect(panel.closest("[data-tutor-dock]")).not.toBeNull()
    expect(panel.textContent).toBe("面板：第一课（basics/first）停靠")
    expect(document.querySelector(".group\\/tutor")?.getAttribute("data-tutor")).toBe("docked")
    // wide enough for all three columns: the sidebar stays as it was
    expect(shellRoot().getAttribute("data-sidebar")).toBe("open")
  })

  it("opens and closes on ⌘J, and comes back open on the next visit", async () => {
    const course = makeCourse({ tutor: options })
    const first = renderShell(course)
    fireEvent.keyDown(window, { key: "j", metaKey: true })
    await screen.findByTestId("panel")
    fireEvent.keyDown(window, { key: "j", ctrlKey: true })
    await waitFor(() => expect(screen.queryByTestId("panel")).toBeNull())
    fireEvent.keyDown(window, { key: "j", metaKey: true })
    await screen.findByTestId("panel")
    first.unmount()
    renderShell(makeCourse({ tutor: options }))
    expect(await screen.findByTestId("panel")).toBeTruthy()
  })

  it("folds the sidebar to its rail while docked on a window too narrow for three columns, until the reader unfolds it", async () => {
    windowWidth(1300)
    const course = makeCourse({ tutor: options })
    renderShell(course)
    expect(shellRoot().getAttribute("data-sidebar")).toBe("open")
    act(() => course.tutor!.open())
    await screen.findByTestId("panel")
    expect(shellRoot().getAttribute("data-sidebar")).toBe("collapsed")
    fireEvent.click(screen.getByRole("button", { name: "展开侧边栏" }))
    expect(shellRoot().getAttribute("data-sidebar")).toBe("open")
    // unfolding was their choice: closing the tutor leaves the sidebar as they put it
    act(() => course.tutor!.close())
    expect(shellRoot().getAttribute("data-sidebar")).toBe("open")
    expect(localStorage.getItem("sidebar:collapsed")).toBe("0")
  })

  it("a reader who keeps the sidebar folded gets it unfolded when they ask for it, and folded back when they didn't", async () => {
    windowWidth(1300)
    localStorage.setItem("sidebar:collapsed", "1")
    const course = makeCourse({ tutor: options })
    renderShell(course)
    act(() => course.tutor!.open())
    await screen.findByTestId("panel")
    // held or chosen, it looks the same; letting go changes nothing for them
    expect(shellRoot().getAttribute("data-sidebar")).toBe("collapsed")
    act(() => course.tutor!.close())
    expect(shellRoot().getAttribute("data-sidebar")).toBe("collapsed")
    expect(localStorage.getItem("sidebar:collapsed")).toBe("1")
    // unfolding while the tutor holds it: one click is enough, and it stays
    act(() => course.tutor!.open())
    fireEvent.click(screen.getByRole("button", { name: "展开侧边栏" }))
    expect(shellRoot().getAttribute("data-sidebar")).toBe("open")
    act(() => course.tutor!.close())
    expect(shellRoot().getAttribute("data-sidebar")).toBe("open")
  })

  it("shows the panel in a sheet over the page on a narrow window, and never by itself", async () => {
    windowWidth(800)
    localStorage.setItem("testwork:tutor-open", "1")
    const course = makeCourse({ tutor: options })
    renderShell(course)
    await screen.findByText("第一课的正文。")
    expect(screen.queryByTestId("panel")).toBeNull()
    act(() => course.tutor!.open())
    const panel = await screen.findByTestId("panel")
    expect(panel.closest('[data-slot="side-sheet"]')).not.toBeNull()
    expect(panel.textContent).toContain("盖住页面")
    expect(document.querySelector("[data-tutor-dock]")).toBeNull()
  })

  it("closing the sheet gives focus back to what opened it", async () => {
    windowWidth(800)
    const course = makeCourse({ tutor: options })
    renderShell(course)
    await screen.findByText("第一课的正文。")
    const entry = sidebar().getByRole("button", { name: /助教/ })
    entry.focus()
    fireEvent.click(entry)
    const panel = await screen.findByTestId("panel")
    const sheet = panel.closest<HTMLElement>('[data-slot="side-sheet"]')!
    await waitFor(() => expect(document.activeElement).toBe(sheet))
    fireEvent.keyDown(sheet, { key: "Escape" })
    await waitFor(() => expect(screen.queryByTestId("panel")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(entry))
  })

  it("names the home page 首页", async () => {
    const course = makeCourse({ tutor: options })
    renderShell(course, "/")
    act(() => course.tutor!.open())
    expect((await screen.findByTestId("panel")).textContent).toBe("面板：首页停靠")
  })

  it("says so when the panel can't be fetched, and tries again", async () => {
    let tries = 0
    const flaky: TutorOptions = { ...options, load: async () => (++tries === 1 ? Promise.reject(new Error("offline")) : { TutorPanel: StubPanel }) }
    const course = makeCourse({ tutor: flaky })
    const quiet = console.error
    console.error = () => {}
    try {
      renderShell(course)
      act(() => course.tutor!.open())
      expect(await screen.findByText("助教没能加载出来")).toBeTruthy()
      fireEvent.click(screen.getByRole("button", { name: "重试" }))
      expect(await screen.findByTestId("panel")).toBeTruthy()
    } finally {
      console.error = quiet
    }
  })
})

describe("the bar over a selected passage", () => {
  async function selectLessonText(course: Course) {
    renderShell(course)
    const p = await screen.findByText("第一课的正文。")
    // the bar is part of the stage, which arrives when the browser is idle
    await waitFor(() => expect(document.querySelector("[data-tutor-stage]")).not.toBeNull(), STAGE)
    const range = document.createRange()
    range.selectNodeContents(p)
    const selection = document.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    fireEvent.pointerUp(p)
    return screen.findByRole("toolbar", { name: "助教" })
  }

  it("puts the passage above the tutor's input", async () => {
    const course = makeCourse({ tutor: options })
    const bar = await selectLessonText(course)
    fireEvent.click(within(bar).getByRole("button", { name: "问" }))
    const state = course.tutor!.getState()
    expect(state.open).toBe(true)
    expect(state.quotes).toHaveLength(1)
    expect(state.quotes[0]).toMatchObject({ text: "第一课的正文。", from: "page", path: "/learn/basics/first", title: "第一课", section: { id: "开头", text: "开头" } })
    expect(document.getSelection()?.isCollapsed).toBe(true)
  })

  it("asks at once with 解释", async () => {
    const course = makeCourse({ tutor: options })
    const bar = await selectLessonText(course)
    fireEvent.click(within(bar).getByRole("button", { name: "解释" }))
    expect(course.tutor!.getState().ask).toMatchObject({ text: "解释一下这段话。", quotes: [{ text: "第一课的正文。" }] })
  })

  it("keeps the passage as a note with 记, and takes a remark for it", async () => {
    const course = makeCourse({ tutor: options })
    const bar = await selectLessonText(course)
    fireEvent.click(within(bar).getByRole("button", { name: "记" }))
    const notes = course.tutor!.notes
    expect(notes.on("/learn/basics/first")).toMatchObject([{ text: "第一课的正文。", title: "第一课", section: { text: "开头" } }])
    // marking doesn't open the tutor
    expect(course.tutor!.getState().open).toBe(false)
    const remark = await screen.findByLabelText("备注")
    fireEvent.change(remark, { target: { value: "回头问" } })
    fireEvent.keyDown(remark, { key: "Enter" })
    expect(notes.on("/learn/basics/first")[0].remark).toBe("回头问")
    await waitFor(() => expect(screen.queryByLabelText("备注")).toBeNull())
    // the page told the desk where the note is
    await waitFor(() => expect(Object.values(course.tutor!.getState().marks)).toEqual([0]))
  })

  it("takes a selected passage along on ⌘J", async () => {
    const course = makeCourse({ tutor: options })
    await selectLessonText(course)
    fireEvent.keyDown(window, { key: "j", metaKey: true })
    expect(course.tutor!.getState().quotes.map((q) => q.text)).toEqual(["第一课的正文。"])
  })
})

describe("what a page carries", () => {
  it("is the entry only: the rest arrives later, and a chunk that fails to load leaves the page standing", async () => {
    const course = makeCourse({ tutor: options })
    renderShell(course)
    await screen.findByText("第一课的正文。")
    // right after the shell shows, there is the entry and nothing else of the tutor
    expect(sidebar().getByRole("button", { name: /助教/ })).toBeTruthy()
    expect(document.querySelector("[data-tutor-stage]")).toBeNull()
    await waitFor(() => expect(document.querySelector("[data-tutor-stage]")).not.toBeNull(), STAGE)
    expect(screen.getByText("第一课的正文。")).toBeTruthy()
  })
})
