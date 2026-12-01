// @vitest-environment jsdom
/**
 * The shell for a course shaped like Turnery's learning section: its own entries (one of them a link that leaves
 * the site), its own catalogue in the sidebar, a wide played-lesson page with the sidebar folded away, the
 * language in the router's basename, its own ⌘K and sign-in, a data router with lazy routes.
 */
import "../src/testing/setup.ts"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { MemoryRouter, Route, RouterProvider, Routes, createMemoryRouter, useLocation } from "react-router"
import { Hammer, Layers, Monitor } from "lucide-react"
import { ChapterPage, CourseProvider, LessonPage, Shell, SidebarToggle, defineCourse, type Course, type ShellProps } from "../src/index.ts"
import { TooltipProvider } from "../src/ui/index.ts"
import { SITE, makeCourse } from "./fixture.tsx"

const pages: ShellProps["pages"] = () => [
  { path: "/learn", exact: true, label: "从这里开始", icon: Layers },
  { path: "/studio", label: "工作台", icon: Hammer },
  { href: "https://example.com/desktop", label: "桌面版", icon: Monitor },
]

function Played() {
  return (
    <div className="flex h-full flex-col">
      <div>
        <SidebarToggle />
        <span>播放中的课</span>
      </div>
    </div>
  )
}

function renderShell(url: string, props: ShellProps, course: Course = makeCourse()) {
  return render(
    <TooltipProvider>
      <CourseProvider course={course}>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route element={<Shell {...props} />}>
              <Route path="learn" element={<div>学习首页</div>} />
              <Route path="learn/lesson/:id" element={<Played />} />
              <Route path="studio" element={<div>工作台</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </CourseProvider>
    </TooltipProvider>,
  )
}

const sidebar = () => document.querySelector("aside nav") as HTMLElement | null

beforeEach(() => localStorage.clear())
afterEach(() => cleanup())

describe("entries the course passes in", () => {
  it("lists them beside 首页, links out in a new tab, and highlights an exact entry only on itself", () => {
    renderShell("/learn/lesson/x", { pages })
    const nav = within(sidebar()!)
    const out = nav.getByRole("link", { name: /桌面版/ })
    expect(out.getAttribute("href")).toBe("https://example.com/desktop")
    expect(out.getAttribute("target")).toBe("_blank")
    expect(out.getAttribute("rel")).toBe("noreferrer")
    expect(nav.getByRole("link", { name: "工作台" }).getAttribute("href")).toBe("/studio")
    expect(nav.getByRole("link", { name: "从这里开始" }).getAttribute("aria-current")).toBeNull()
  })

  it("can drop 首页, mount the glossary elsewhere, and replace the catalogue, brand and account", () => {
    renderShell("/learn", {
      pages,
      home: false,
      glossaryPath: "/learn/glossary",
      sidebar: <li>主线和选修</li>,
      brand: <span>Turnery 学习</span>,
      account: <span>自己的账号入口</span>,
    })
    const nav = within(sidebar()!)
    expect(nav.queryByRole("link", { name: "首页" })).toBeNull()
    expect(nav.getByRole("link", { name: "从这里开始" }).getAttribute("aria-current")).toBe("page")
    expect(nav.getByRole("link", { name: /术语表/ }).getAttribute("href")).toBe("/learn/glossary")
    expect(nav.getByText("主线和选修")).toBeTruthy()
    expect(nav.queryByRole("link", { name: /基础/ })).toBeNull()
    expect(screen.getAllByRole("button", { name: "Turnery 学习" }).length).toBeGreaterThan(0)
    expect(screen.getByText("自己的账号入口")).toBeTruthy()
  })

  it("hands 搜索 to the course's own ⌘K", () => {
    const onSearch = vi.fn()
    renderShell("/learn", { pages, onSearch })
    fireEvent.click(within(sidebar()!).getByRole("button", { name: /搜索/ }))
    expect(onSearch).toHaveBeenCalledOnce()
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})

describe("wide pages", () => {
  const wide = (p: string) => (p.startsWith("/learn/lesson/") ? { topBar: false } : false)

  it("fold the sidebar away, and the page's own toggle brings it back and remembers", () => {
    renderShell("/learn/lesson/x", { pages, wide })
    expect(document.querySelector('[data-sidebar="hidden"]')).toBeTruthy()
    expect(sidebar()).toBeNull()
    act(() => fireEvent.click(screen.getByRole("button", { name: "展开侧边栏" })))
    expect(sidebar()).toBeTruthy()
    expect(localStorage.getItem("testwork:wide-sidebar")).toBe("open")
    cleanup()
    renderShell("/learn/lesson/y", { pages, wide })
    expect(sidebar()).toBeTruthy()
  })

  it("start with the sidebar shown from `openFrom`, and leave other pages alone", () => {
    const original = window.matchMedia
    window.matchMedia = ((q: string) => ({ ...original(q), matches: q.includes("min-width: 1440px") })) as typeof window.matchMedia
    try {
      renderShell("/learn/lesson/x", { pages, wide: (p) => (p.startsWith("/learn/lesson/") ? { openFrom: 1440 } : false) })
      expect(sidebar()).toBeTruthy()
      cleanup()
      renderShell("/learn", { pages, wide })
      expect(document.querySelector('[data-sidebar="open"]')).toBeTruthy()
    } finally {
      window.matchMedia = original
    }
  })

  it("drop the phone top bar when asked: the page's toggle opens the drawer instead", () => {
    renderShell("/learn/lesson/x", { pages, wide })
    // the only 打开菜单 left is the page's own
    const open = screen.getAllByRole("button", { name: "打开菜单" })
    expect(open).toHaveLength(1)
    act(() => fireEvent.click(open[0]))
    expect(screen.getByRole("dialog")).toBeTruthy()
  })
})

describe("language in the router's basename", () => {
  it("leaves links as they are, speaks the page's language and switches the course's way", () => {
    const onSwitchLocale = vi.fn()
    renderShell("/learn", { pages, locale: "en", onSwitchLocale }, makeCourse({ published: { en: true } }))
    const nav = within(sidebar()!)
    expect(nav.getByRole("link", { name: /Basics/ }).getAttribute("href")).toBe("/learn/basics")
    expect(nav.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/")
    expect(document.documentElement.lang).toBe("en")
    fireEvent.click(screen.getAllByRole("button", { name: /中文/ })[0])
    expect(onSwitchLocale).toHaveBeenCalledWith("zh")
  })
})

describe("a course that takes only the shell", () => {
  it("needs no curriculum, content or seo, and leaves the title alone", () => {
    document.title = "Turnery"
    const course = defineCourse({ site: SITE })
    renderShell("/learn", { pages, sidebar: <li>目录</li>, syncTitle: false }, course)
    expect(within(sidebar()!).getByText("目录")).toBeTruthy()
    expect(document.title).toBe("Turnery")
  })
})

describe("data router", () => {
  it("works as the layout of a createMemoryRouter tree with lazy routes", async () => {
    const router = createMemoryRouter(
      [
        {
          element: <Shell pages={pages} />,
          children: [
            { path: "/", element: <div>首页内容</div> },
            { path: "/learn/:chapterId", lazy: async () => ({ Component: ChapterPage }) },
            { path: "/learn/:chapterId/:lessonSlug", lazy: async () => ({ Component: LessonPage }) },
          ],
        },
      ],
      { initialEntries: ["/"] },
    )
    render(
      <TooltipProvider>
        <CourseProvider course={makeCourse()}>
          <RouterProvider router={router} />
        </CourseProvider>
      </TooltipProvider>,
    )
    expect(await screen.findByText("首页内容")).toBeTruthy()
    // a sidebar link is routed by the data router, into a lazy route
    act(() => fireEvent.click(within(sidebar()!).getByRole("link", { name: /基础/ })))
    expect(await screen.findByText("已学 0 / 2 课")).toBeTruthy()
    expect(router.state.location.pathname).toBe("/learn/basics")
    await act(() => router.navigate("/learn/basics/first"))
    expect(await screen.findByText("第一课的正文。")).toBeTruthy()
    expect(document.title).toBe("第一课 · Testwork")
  })
})

describe("switching language", () => {
  it("goes to the same page in the other language, without the old #hash (a section id, or a used sign-in code)", () => {
    const seen: string[] = []
    function Where() {
      const loc = useLocation()
      seen.push(loc.pathname + loc.search + loc.hash)
      return null
    }
    render(
      <TooltipProvider>
        <CourseProvider course={makeCourse({ published: { en: true } })}>
          <MemoryRouter initialEntries={["/learn?x=1#acct_code=abc&acct_state=xyz"]}>
            <Routes>
              <Route element={<Shell pages={pages} />}>
                <Route path="learn" element={<Where />} />
                <Route path="en/learn" element={<Where />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </CourseProvider>
      </TooltipProvider>,
    )
    act(() => fireEvent.click(screen.getAllByRole("button", { name: /EN/ })[0]))
    expect(seen.at(-1)).toBe("/en/learn?x=1")
  })
})
