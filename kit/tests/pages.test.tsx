// @vitest-environment jsdom
/**
 * The kit's shell and pages inside a small course: the brand and links come from the course's config, the
 * sidebar and ⌘K from its curriculum, a lesson not written yet says so everywhere, the lesson ends with the
 * two-row footer, English works under /en with Chinese standing in for missing words.
 */
import "../src/testing/setup.ts"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router"
import { ChapterPage, CourseProvider, GlossaryPage, HomePage, LessonPage, LocaleContext, MoreCourses, NotFoundPage, Shell, type Course } from "../src/index.ts"
import { COURSES, type Course as CourseEntry } from "../../courses.ts"
import { TooltipProvider } from "../src/ui/index.ts"
import { checkArt, checkLesson, renderLesson } from "../src/testing/index.tsx"
import { SITE, makeCourse } from "./fixture.tsx"

let course: Course

function pages() {
  return [
    <Route key="home" index element={<HomePage title="标题" lead="一句话。" demo={<button type="button">试一下</button>} point={{ title: "点题", text: "课程拿它做什么。" }} links={[{ to: "/tools", label: "工具箱" }]} />} />,
    <Route key="chapter" path="learn/:chapterId" element={<ChapterPage />} />,
    <Route key="lesson" path="learn/:chapterId/:lessonSlug" element={<LessonPage />} />,
    <Route key="glossary" path="glossary" element={<GlossaryPage />} />,
    <Route key="missing" path="*" element={<NotFoundPage />} />,
  ]
}

function renderAt(url: string) {
  return render(
    <TooltipProvider>
      <CourseProvider course={course}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route element={<Shell />}>
              <Route path="en">{pages()}</Route>
              {pages()}
            </Route>
          </Routes>
        </MemoryRouter>
      </CourseProvider>
    </TooltipProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  course = makeCourse()
})
afterEach(() => cleanup())

describe("shell", () => {
  it("names the course, links its repo and author, and lists 首页, its glossary and its curriculum", () => {
    renderAt("/")
    expect(screen.getAllByRole("button", { name: SITE.name }).length).toBeGreaterThan(0)
    expect(screen.getByRole("link", { name: "GitHub" }).getAttribute("href")).toBe(SITE.repo)
    expect(screen.getByRole("link", { name: SITE.author.name }).getAttribute("href")).toBe(SITE.author.url)
    // sidebar entries are links: they open in a new tab like any link, and a plain click is routed in the app
    const nav = within(document.querySelector("aside nav") as HTMLElement)
    for (const [name, href] of [["首页", "/"], ["术语表", "/glossary"], ["基础", "/learn/basics"], ["波", "/learn/waves"], ["芯片", "/learn/chips"]])
      expect(nav.getByRole("link", { name: new RegExp(name) }).getAttribute("href")).toBe(href)
    expect(document.title).toBe("Testwork · 测试课")
    // no account center configured: no sign-in anywhere
    expect(screen.queryByRole("button", { name: "登录同步进度" })).toBeNull()
  })

  it("opens the current chapter and marks a lesson not written yet", () => {
    renderAt("/learn/basics/first")
    const nav = within(document.querySelector("aside nav") as HTMLElement)
    expect(nav.getByRole("link", { name: /第二课/ }).textContent).toContain("编写中")
    expect(nav.getByRole("link", { name: /第一课/ }).getAttribute("aria-current")).toBe("page")
    // a plain click goes through the router, no page load
    act(() => fireEvent.click(nav.getByRole("link", { name: /波/ })))
    expect(document.title).toBe("波 · Testwork")
  })

  it("shows the sign-in entry once an account center is configured", () => {
    course = makeCourse({ accountBase: "https://account.test" })
    renderAt("/")
    expect(screen.getByRole("button", { name: "登录同步进度" })).toBeTruthy()
  })
})

describe("lesson page", () => {
  it("ends with two rows: share and 完成本课, then previous and next; the toggle marks it done and back", async () => {
    renderAt("/learn/basics/first")
    await screen.findByText("第一课的正文。")
    const footer = screen.getByRole("button", { name: "完成本课" }).closest("footer")!
    const [top, bottom] = [...footer.children] as HTMLElement[]
    expect(within(top).getByRole("button", { name: "分享" })).toBeTruthy()
    expect(within(bottom).getByRole("link", { name: /下一课/ }).getAttribute("href")).toBe("/learn/basics/second")
    expect(within(bottom).queryByRole("link", { name: /上一课/ })).toBeNull()
    act(() => fireEvent.click(within(top).getByRole("button", { name: "完成本课" })))
    expect(JSON.parse(localStorage.getItem("testwork:done")!)).toHaveProperty(["basics/first"])
    act(() => fireEvent.click(within(top).getByRole("button", { name: "已学完" })))
    expect(JSON.parse(localStorage.getItem("testwork:done")!)).toEqual({})
  })

  it("lists the sections, and says a lesson isn't written yet without offering to finish it", async () => {
    const { unmount } = renderAt("/learn/basics/first")
    await screen.findByText("第一课的正文。")
    // the sections register themselves once the lesson has rendered
    expect((await screen.findAllByText("本页内容")).length).toBeGreaterThan(0)
    unmount()
    renderAt("/learn/basics/second")
    expect(screen.getByText("这节课还在编写中")).toBeTruthy()
    expect(document.querySelector("[data-draft]")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "完成本课" })).toBeNull()
  })

  it("names the tab after the lesson, and a missing lesson after nothing", () => {
    renderAt("/learn/waves/sine")
    expect(document.title).toBe("正弦 · Testwork")
    cleanup()
    renderAt("/learn/waves/nope")
    expect(document.title).toBe("没有这个页面 · Testwork")
    expect(screen.getByText("没有这节课")).toBeTruthy()
  })
})

describe("English under /en", () => {
  it("speaks the kit's English and the course's where it has it, Chinese where it doesn't yet (previewed)", async () => {
    course = makeCourse({ preview: true })
    renderAt("/en/learn/basics/first")
    expect(await screen.findByText("Lesson one的正文。")).toBeTruthy()
    expect(screen.getByRole("button", { name: "Mark as done" })).toBeTruthy()
    const nav = within(document.querySelector("aside nav") as HTMLElement)
    expect(nav.getByRole("link", { name: /Basics/ }).getAttribute("href")).toBe("/en/learn/basics")
    expect(nav.getByRole("link", { name: /波/ }).getAttribute("href")).toBe("/en/learn/waves")
    expect(document.documentElement.lang).toBe("en")
    // links stay in English
    expect(screen.getByRole("link", { name: /Next/ }).getAttribute("href")).toBe("/en/learn/basics/second")
  })

  it("doesn't exist while unpublished and not previewed: Chinese words, named no such page", async () => {
    renderAt("/en/learn/basics/first")
    expect(await screen.findByRole("button", { name: "完成本课" })).toBeTruthy()
    expect(document.documentElement.lang).toBe("zh-CN")
    expect(document.title).toBe("没有这个页面 · Testwork")
  })

  it("offers no switch to English while it isn't published", () => {
    renderAt("/")
    expect(screen.queryByRole("button", { name: /EN/ })).toBeNull()
  })
})

describe("chapter, home and glossary", () => {
  it("lists a chapter's lessons with 编写中 on the unwritten one", () => {
    renderAt("/learn/basics")
    const second = within(screen.getByRole("main")).getByRole("link", { name: /第二课/ })
    expect(second.textContent).toContain("编写中")
  })

  it("draws each lesson on its card, in order; an unwritten one gets the chapter's icon on a blank sheet", async () => {
    renderAt("/learn/basics")
    const cards = () => within(screen.getByRole("main").querySelector("ol")!).getAllByRole("link")
    expect(cards().map((c) => c.getAttribute("href"))).toEqual(["/learn/basics/first", "/learn/basics/second"])
    // the canvases are there from the start, empty, so nothing moves when the drawings come
    expect(cards().map((c) => c.querySelector("svg[data-art]")?.childElementCount)).toEqual([0, 0])
    expect(within(cards()[0]).queryByTestId("first-drawing")).toBeNull()
    expect(await within(cards()[0]).findByTestId("first-drawing")).toBeTruthy()
    expect(cards()[1].querySelector("svg[data-art] svg.lucide")).toBeTruthy()
    // a drawing says nothing the card's words don't: screen readers skip it
    for (const c of cards()) expect(c.querySelector("svg[data-art]")?.getAttribute("aria-hidden")).toBe("true")
  })

  it("keeps to words when a chapter has no drawings, and to blank sheets when they can't be fetched", async () => {
    renderAt("/learn/chips")
    expect(screen.getByRole("main").querySelector("svg[data-art]")).toBeNull()
    cleanup()
    course = makeCourse({ art: { "/src/art/basics.tsx": () => Promise.reject(new Error("offline")) } })
    renderAt("/learn/basics")
    await vi.waitFor(() => expect(screen.getByRole("main").querySelectorAll("svg[data-art] svg.lucide").length).toBe(2))
  })

  it("ticks a finished lesson, and keeps the open chapter's count readable on its darker fill", () => {
    localStorage.setItem("testwork:done", JSON.stringify({ "basics/first": 1 }))
    course = makeCourse()
    renderAt("/learn/basics")
    const first = within(screen.getByRole("main")).getByRole("link", { name: /第一课/ })
    expect(within(first).getByLabelText("已学完")).toBeTruthy()
    const count = (name: RegExp) => within(document.querySelector("aside nav") as HTMLElement).getByRole("link", { name }).querySelector(".tabular")!
    expect(count(/基础/).className).toContain("text-muted-foreground")
    expect(count(/波/).className).toContain("text-faint-foreground")
  })

  it("counts what is out on the home page, and starts at the first lesson", () => {
    renderAt("/")
    expect(screen.getByText("已上线 3 节，共 4 节")).toBeTruthy()
    expect(screen.getByRole("link", { name: /开始第一课/ }).getAttribute("href")).toBe("/learn/basics/first")
  })

  it("opens the home page with something to try, and leads on to every chapter and the reference pages", () => {
    renderAt("/")
    const main = screen.getByRole("main")
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("标题")
    expect(within(main).getAllByRole("button")[0]!.textContent).toBe("试一下")
    const to = (name: RegExp) => screen.getAllByRole("link", { name }).map((a) => a.getAttribute("href"))
    expect(to(/工具箱/)).toContain("/tools")
    expect(to(/术语表/)).toContain("/glossary")
    for (const c of course.curriculum.CHAPTERS) expect(within(main).getAllByRole("link").map((a) => a.getAttribute("href"))).toContain(`/learn/${c.id}`)
  })

  it("goes on with the next lesson once one is done", () => {
    localStorage.setItem("testwork:done", JSON.stringify({ "basics/first": 1 }))
    course = makeCourse()
    renderAt("/")
    expect(screen.getByRole("link", { name: /继续学习/ }).getAttribute("href")).not.toBe("/learn/basics/first")
    expect(screen.getByText("学完 1 / 3 节")).toBeTruthy()
  })

  it("lists the series' other courses as cards: live ones link out, one being built doesn't", () => {
    const entry = (id: string, status: CourseEntry["status"]): CourseEntry => ({
      ...COURSES[0]!,
      id,
      name: `课-${id}`,
      status,
      url: `https://${id}.example`,
      urlEn: `https://${id}.example/en`,
    })
    const courses = [entry("testwork", "live"), entry("live", "live"), entry("soon", "building")]
    const show = (locale: "zh" | "en") =>
      render(
        <CourseProvider course={course}>
          <LocaleContext.Provider value={locale}>
            <MoreCourses courses={courses} />
          </LocaleContext.Provider>
        </CourseProvider>,
      )
    const { unmount } = show("zh")
    const section = screen.getByRole("heading", { name: "更多课程" }).closest("section")!
    expect(within(section).queryByText("课-testwork")).toBeNull()
    expect(within(section).getByRole("link", { name: /课-live/ }).getAttribute("href")).toBe("https://live.example")
    expect(within(section).getByText("课-soon").closest("a")).toBeNull()
    expect(within(section).getByText("建设中")).toBeTruthy()
    unmount()

    show("en")
    expect(screen.getByRole("heading", { name: "More courses" })).toBeTruthy()
    expect(screen.getByRole("link", { name: /课-live/ }).getAttribute("href")).toBe("https://live.example/en")
  })

  it("offers no glossary on the home page of a course without one", () => {
    course = makeCourse({ glossary: [] })
    renderAt("/")
    const bar = document.querySelector<HTMLElement>("[data-home=bar]")!
    expect(within(bar).getByRole("link", { name: "工具箱" })).toBeTruthy()
    expect(within(bar).queryByRole("link", { name: "术语表" })).toBeNull()
  })

  it("ends the home page with the live courses of the series in one line", () => {
    renderAt("/")
    const line = screen.getByText("同系列的课").closest("footer")!
    expect(within(line).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(COURSES.filter((c) => c.status === "live").map((c) => c.url))
  })

  it("finds a term by its Chinese or English name and links the lesson", () => {
    renderAt("/glossary?q=voltage")
    expect(screen.getByText("推动电荷的压力。")).toBeTruthy()
    expect(screen.queryByText("最平滑的周期波形。")).toBeNull()
    expect(screen.getByRole("link", { name: "第一课" }).getAttribute("href")).toBe("/learn/basics/first")
  })
})

describe("testing helpers", () => {
  it("finds what is wrong with the drawings", async () => {
    expect(await checkArt(course)).toEqual(["chips/gates: no drawing (chips.tsx)"])
    const word = (text: string, size = 12) => (
      <text fontSize={size} y={1}>
        {text}
      </text>
    )
    const art = {
      "/src/art/basics.tsx": () => Promise.resolve({ default: { first: <></>, gone: word("x") } }),
      "/src/art/waves.tsx": () => Promise.resolve({ default: { sine: <rect x={Number.NaN} /> } }),
      "/src/art/chips.tsx": () => Promise.resolve({ default: { gates: word("与门", 9) } }),
    }
    expect((await checkArt(makeCourse({ art, published: { en: true } }))).sort()).toEqual([
      "basics/first: draws nothing",
      "basics/gone: a drawing for a lesson that isn't there",
      'chips/gates: "与门" is Chinese on the English page',
      'chips/gates: "与门" is set at 9, under 11',
      "waves/sine: NaN or undefined in the SVG",
    ])
  })

  it("renders a lesson with the course's MDX components and finds what is missing", async () => {
    const load = course.lessonComponent("waves/sine")!
    expect(load.translated).toBe(true)
    const mod = await import("./fixture.tsx")
    const Plain = () => (
      <>
        <h2>一</h2>
        <h2>小结</h2>
      </>
    )
    const { container } = renderLesson(Plain, { course: mod.makeCourse() })
    expect(checkLesson(container, { lastHeading: "小结" })).toEqual(["a lesson has at least 1 <Lab> widget", "a lesson has at least 1 <Quiz>"])
  })
})
