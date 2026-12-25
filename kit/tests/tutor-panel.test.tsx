// @vitest-environment jsdom
/**
 * The tutor's panel, with a stand-in for IndexedDB and for the model's service: putting a key in, asking,
 * the answer drawn as it should be (and nothing in it trusted), stopping, a refusal, and the notes of a page
 * asked about together.
 */
import "../src/testing/setup.ts"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router"
import { CourseProvider, type Course } from "../src/index.ts"
import { TooltipProvider } from "../src/ui/index.ts"
import { TutorPanel } from "../src/tutor/Panel.tsx"
import { memoryShelf, TutorStore, type Shelf } from "../src/tutor/store.ts"
import type { PageContext, TutorOptions } from "../src/tutor/types.ts"
import { makeCourse } from "./fixture.tsx"

const KEY = "sk-test-0123456789abcdef"
const F = "```"
const PAGE: PageContext = { path: "/learn/basics/first", title: "第一课", lesson: "basics/first", section: { id: "开头", text: "开头" } }
const options: TutorOptions = { load: () => Promise.reject(new Error("the panel is rendered directly")), subject: { zh: "测试" } }

type Asked = { url: string; body: { messages: { role: string; content: string }[]; thinking?: { type: string } }; auth: string | null }

/** A model service that answers every question with `answer`, streamed in pieces, and remembers what it was asked. */
function model(answer: string | ((asked: Asked) => string | Response), asked: Asked[] = []): typeof fetch {
  return (async (url: RequestInfo | URL, init?: RequestInit) => {
    const call: Asked = { url: String(url), body: JSON.parse(String(init?.body ?? "{}")), auth: new Headers(init?.headers).get("Authorization") }
    asked.push(call)
    const said = typeof answer === "function" ? answer(call) : answer
    if (said instanceof Response) return said
    const events = [...(said.match(/[\s\S]{1,7}/g) ?? [])].map((part) => `data: ${JSON.stringify({ choices: [{ delta: { content: part } }] })}\n\n`)
    events.push(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }] })}\n\n`, `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 1200, completion_tokens: 34, prompt_cache_hit_tokens: 1000 } })}\n\n`, "data: [DONE]\n\n")
    return new Response(
      new ReadableStream<Uint8Array>({
        start(c) {
          for (const e of events) c.enqueue(new TextEncoder().encode(e))
          c.close()
        },
      }),
    )
  }) as typeof fetch
}

let course: Course
let shelf: Shelf

function renderPanel(fetcher: typeof fetch, page: PageContext = PAGE) {
  return render(
    <TooltipProvider>
      <CourseProvider course={course}>
        <MemoryRouter>
          <div data-tutor-page>
            <p>页面上的正文。</p>
          </div>
          <TutorPanel page={page} onClose={() => {}} shelf={shelf} fetcher={fetcher} />
        </MemoryRouter>
      </CourseProvider>
    </TooltipProvider>,
  )
}

const withKey = async () => (await TutorStore.open("testwork", shelf)).choose({ preset: "deepseek" }, KEY)

/** The answer has finished arriving: 重试 shows under it. */
const answered = () => screen.findByRole("button", { name: "重试" })

async function ask(text: string) {
  const input = await screen.findByPlaceholderText("问点什么…")
  fireEvent.change(input, { target: { value: text } })
  fireEvent.keyDown(input, { key: "Enter" })
}

beforeEach(() => {
  localStorage.clear()
  shelf = memoryShelf()
  course = makeCourse({ tutor: options })
})
afterEach(() => cleanup())

describe("before a key is there", () => {
  it("says what the tutor is and asks the model nothing", async () => {
    const asked: Asked[] = []
    renderPanel(model("不该被问到", asked))
    expect(await screen.findByText("学到哪，问到哪")).toBeTruthy()
    await ask("为什么？")
    // sending without a key opens the settings instead
    expect(await screen.findByRole("dialog")).toBeTruthy()
    expect(asked).toEqual([])
  })

  it("takes a key in the settings, refusing one that doesn't look like a key", async () => {
    renderPanel(model("好"))
    fireEvent.click(await screen.findByRole("button", { name: "填 key" }))
    const dialog = within(await screen.findByRole("dialog"))
    expect(dialog.getByRole("link", { name: /DeepSeek 开放平台/ }).getAttribute("href")).toBe("https://platform.deepseek.com/api_keys")
    const field = dialog.getByLabelText("API key")
    expect(field.getAttribute("type")).toBe("password")
    fireEvent.change(field, { target: { value: "not-a-key" } })
    fireEvent.click(dialog.getByRole("button", { name: "保存" }))
    expect(await dialog.findByText(/这不像一把 DeepSeek key/)).toBeTruthy()
    fireEvent.change(field, { target: { value: KEY } })
    fireEvent.click(dialog.getByRole("button", { name: "保存" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(await screen.findByText("想问什么？")).toBeTruthy()
    const kept = await TutorStore.open("testwork", shelf)
    expect((await kept.current())?.key).toBe(KEY)
    expect(JSON.stringify(await shelf.get("settings", "models"))).not.toContain(KEY)
  })

  it("tests a key against the provider before it is saved", async () => {
    const calls: string[] = []
    const fetcher = (async (url: RequestInfo | URL) => {
      calls.push(String(url))
      return new Response(JSON.stringify({ balance_infos: [{ currency: "CNY", total_balance: "8.00" }] }))
    }) as typeof fetch
    renderPanel(fetcher)
    fireEvent.click(await screen.findByRole("button", { name: "填 key" }))
    const dialog = within(await screen.findByRole("dialog"))
    fireEvent.change(dialog.getByLabelText("API key"), { target: { value: KEY } })
    fireEvent.click(dialog.getByRole("button", { name: "测试" }))
    expect(await dialog.findByText("可用，余额 ¥8.00")).toBeTruthy()
    expect(calls).toEqual(["https://api.deepseek.com/user/balance"])
  })
})

describe("asking", () => {
  beforeEach(withKey)

  it("sends the question with the brief and the page, and draws the answer", async () => {
    const asked: Asked[] = []
    renderPanel(model("**为什么：**因为 $I = V / R$。", asked))
    await ask("为什么斜率是 1/R？")
    const strong = await screen.findByText("为什么：")
    expect(strong.tagName).toBe("STRONG")
    await waitFor(() => expect(document.querySelector(".tutor-md .katex")).not.toBeNull())
    await answered()
    // what the turn used is kept with it, and its cost at the model's price; neither is shown in the conversation
    const turn = (await (await TutorStore.open("testwork", shelf)).latest(PAGE.path))?.messages.at(-1)
    expect(turn?.usage).toEqual({ input: 1200, cached: 1000, output: 34 })
    expect(turn?.cost).toBeGreaterThan(0)
    expect(document.body.textContent).not.toMatch(/tokens|¥/)
    expect(asked).toHaveLength(1)
    expect(asked[0].url).toBe("https://api.deepseek.com/chat/completions")
    expect(asked[0].auth).toBe(`Bearer ${KEY}`)
    expect(asked[0].body.thinking).toEqual({ type: "disabled" })
    const [system, question] = asked[0].body.messages
    expect(system.role).toBe("system")
    expect(system.content).toContain("《Testwork》的助教")
    expect(system.content).toContain("<page>\n页面上的正文。\n</page>")
    expect(question.content).toBe("（读者正在看「开头」这一节。）\n\n为什么斜率是 1/R？")
  })

  it("takes the lesson's source from the site where the course serves it, in the page's language", async () => {
    course = makeCourse({ tutor: { ...options, sources: "/lesson-source/" } })
    const asked: Asked[] = []
    const fetched: string[] = []
    const answer = model("好", asked)
    const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
      if (!String(url).startsWith("/lesson-source/")) return answer(url, init)
      fetched.push(String(url))
      return new Response("## 开头\n\n<FirstLab />\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } })
    }) as typeof fetch
    renderPanel(fetcher)
    await ask("为什么？")
    await screen.findByText("好")
    expect(fetched).toEqual(["/lesson-source/basics/first.txt"])
    expect(asked[0].body.messages[0].content).toContain("下面是它的原文（MDX）")
    expect(asked[0].body.messages[0].content).toContain("<page>\n## 开头\n\n<FirstLab />\n</page>")
  })

  it("falls back to the text on the page when the source can't be had", async () => {
    course = makeCourse({ tutor: { ...options, sources: "/lesson-source" } })
    const asked: Asked[] = []
    const answer = model("好", asked)
    // a static host answers an unknown address with its HTML fallback
    const fetcher = (async (url: RequestInfo | URL, init?: RequestInit) => (String(url).startsWith("/lesson-source/") ? new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } }) : answer(url, init))) as typeof fetch
    renderPanel(fetcher, { ...PAGE, path: "/learn/waves/sine", lesson: "waves/sine" })
    await ask("为什么？")
    await screen.findByText("好")
    expect(asked[0].body.messages[0].content).toContain("<page>\n页面上的正文。\n</page>")
  })

  it("sets a formula on a line of its own apart, however the model fenced it", async () => {
    renderPanel(model(String.raw`斜率是纵轴变化除以横轴变化：

$$\text{斜率} = \frac{\Delta I}{\Delta V}$$

而 $I = \dfrac{V}{R}$，所以斜率是 $1/R$。`))
    await ask("为什么？")
    await answered()
    const answer = document.querySelector(".tutor-md")!
    expect(answer.querySelectorAll(".katex-display")).toHaveLength(1)
    expect(answer.querySelectorAll(".katex")).toHaveLength(3)
    expect(answer.textContent).not.toContain("$$")
  })

  it("leaves the page out when the reader says so", async () => {
    const asked: Asked[] = []
    renderPanel(model("好", asked))
    fireEvent.click(await screen.findByRole("button", { name: /第一课 · 开头/ }))
    await ask("随便问问")
    await screen.findByText("好")
    expect(asked[0].body.messages[0].content).not.toContain("<page>")
    expect(asked[0].body.messages[1].content).toBe("随便问问")
  })

  it("trusts nothing in an answer: no HTML, no pictures fetched, no scripts", async () => {
    renderPanel(model('看 <img src=x onerror="window.__xss=1"> 和 <script>window.__xss=2</script> ![偷看](https://example.com/leak.png?q=secret) [外链](javascript:alert(1))'))
    await ask("试试")
    const link = await screen.findByRole("link", { name: "图片：偷看" })
    expect(link.getAttribute("href")).toBe("https://example.com/leak.png?q=secret")
    const answer = document.querySelector(".tutor-md")!
    expect(answer.querySelector("img, script")).toBeNull()
    expect(answer.textContent).toContain("<img src=x")
    expect(answer.querySelector('a[href^="javascript"]')).toBeNull()
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined()
  })

  it("draws a quiz block with the lesson's own quiz, once it has all arrived", async () => {
    const quiz = { question: "电阻翻倍，电流 $I$ 怎样？", options: ["翻倍", "不变", "减半"], answer: 2, explain: "由 $I = V / R$。" }
    renderPanel(model(`来一道：\n\n${F}quiz\n${JSON.stringify(quiz)}\n${F}\n`))
    await ask("考考我")
    // (the panel's own 对话 / 笔记 switch is a radio group too)
    const group = await waitFor(() => {
      const el = document.querySelector<HTMLElement>("[data-quiz] [role=radiogroup]")
      if (!el) throw new Error("no quiz yet")
      return el
    })
    fireEvent.click(within(group).getByRole("radio", { name: /减半/ }))
    expect(await screen.findByText("答对了。")).toBeTruthy()
  })

  it("draws the quiz also when the model put it on the fence's own line", async () => {
    const quiz = { question: "导线上的压降是多少？", options: ["0.3 V", "3 V"], answer: 0 }
    renderPanel(model(`${F}quiz: ${JSON.stringify(quiz)}\n${F}\n`))
    await ask("考考我")
    await waitFor(() => expect(document.querySelector("[data-quiz] [role=radiogroup]")).not.toBeNull())
    expect(screen.getByText("导线上的压降是多少？")).toBeTruthy()
  })

  it("shows a block that isn't what it says as plain code", async () => {
    renderPanel(model(`${F}quiz\n{"question": "少了选项"}\n${F}\n`))
    await ask("考考我")
    await waitFor(() => expect(document.querySelector(".tutor-code code")?.textContent).toContain("少了选项"))
    expect(document.querySelector("[data-quiz]")).toBeNull()
  })

  it("says why the service refused, without the key, and offers the way out", async () => {
    renderPanel(model(() => new Response(JSON.stringify({ error: { message: `Your api key: ${KEY} is invalid` } }), { status: 401 })))
    await ask("为什么？")
    expect(await screen.findByText("key 无效或没有权限。")).toBeTruthy()
    expect(document.body.textContent).not.toContain(KEY)
    fireEvent.click(screen.getByRole("button", { name: "检查 key" }))
    expect(await screen.findByRole("dialog")).toBeTruthy()
  })

  it("retries after a failure with the same question", async () => {
    let n = 0
    const asked: Asked[] = []
    renderPanel(model(() => (++n === 1 ? new Response("{}", { status: 500 }) : "这次好了"), asked))
    await ask("再试试")
    fireEvent.click(await screen.findByRole("button", { name: "重试" }))
    expect(await screen.findByText("这次好了")).toBeTruthy()
    expect(asked).toHaveLength(2)
    expect(asked[1].body.messages.filter((m) => m.role === "user")).toHaveLength(1)
  })

  it("stops an answer on request and keeps what had arrived", async () => {
    const fetcher = (async (_url: RequestInfo | URL, init?: RequestInit) =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "刚说到一半" } }] })}\n\n`))
            init?.signal?.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")))
          },
        }),
      )) as typeof fetch
    renderPanel(fetcher)
    await ask("讲长一点")
    await screen.findByText("刚说到一半")
    fireEvent.click(screen.getByRole("button", { name: "停止" }))
    expect(await screen.findByText("已停止")).toBeTruthy()
    expect(screen.getByText("刚说到一半")).toBeTruthy()
  })

  it("keeps the conversation for the next visit to the page", async () => {
    const first = renderPanel(model("第一次的回答"))
    await ask("记住我")
    await screen.findByText("第一次的回答")
    await answered()
    first.unmount()
    renderPanel(model("不该再问"))
    expect(await screen.findByText("第一次的回答")).toBeTruthy()
    expect(screen.getByText("记住我")).toBeTruthy()
  })

  it("sets the formulas of a quoted passage again, above the input and in the question it went with", async () => {
    const asked: Asked[] = []
    act(() => void course.tutor!.quote({ id: "q1", text: "流过电阻的电流：\n\n$$I = \\frac{V}{R}$$\n\n把 $I = V / R$ 变形，5 * 3 不是强调", prefix: "", suffix: "", from: "page" }))
    renderPanel(model("好", asked))
    const input = await screen.findByPlaceholderText("问点什么…")
    const above = input.closest("div")!.parentElement!
    await waitFor(() => expect(above.querySelectorAll(".katex")).toHaveLength(2))
    expect(above.textContent).not.toContain("\\frac")
    expect(above.textContent).toContain("5 * 3 不是强调")
    await ask("什么意思？")
    await screen.findByText("好")
    // the model still reads the TeX
    expect(asked[0].body.messages.at(-1)?.content).toContain("> $$I = \\frac{V}{R}$$")
    const bubble = screen.getByText("什么意思？").parentElement!
    expect(bubble.querySelectorAll(".katex")).toHaveLength(2)
  })

  it("sends a question that came from the page, with its passage", async () => {
    const asked: Asked[] = []
    act(() => course.tutor!.ask("解释一下这段话。", [{ id: "q1", text: "页面上的正文。", prefix: "", suffix: "", from: "page", path: PAGE.path, title: PAGE.title }]))
    renderPanel(model("这段话是说……", asked))
    expect(await screen.findByText("这段话是说……")).toBeTruthy()
    expect(asked[0].body.messages.at(-1)?.content).toContain("引用：\n> 页面上的正文。\n\n解释一下这段话。")
  })
})

describe("questions worth thinking hard about", () => {
  const drawing: TutorOptions["think"] = { when: ({ text, path, previous }) => path === "/bench" || /画/.test(text) || (/改/.test(text) && !!previous?.includes("图")), note: { zh: "画图建议开着", en: "Better for drawings" } }
  const BENCH: PageContext = { path: "/bench", title: "台子" }
  beforeEach(async () => {
    course = makeCourse({ tutor: { ...options, think: drawing } })
    await withKey()
  })
  const sent = (asked: Asked[]) => asked.map((a) => a.body.thinking?.type)

  it("shows the switch, on, with the course's reason, while such a question is being typed", async () => {
    const asked: Asked[] = []
    renderPanel(model("好", asked))
    const input = await screen.findByPlaceholderText("问点什么…")
    expect(screen.queryByRole("switch")).toBeNull()
    // the ordinary question keeps the small button, off
    expect(screen.getByRole("button", { name: "深入思考" }).getAttribute("aria-pressed")).toBe("false")
    fireEvent.change(input, { target: { value: "画一张电路" } })
    expect(screen.getByRole("switch", { name: "深入思考" }).getAttribute("aria-checked")).toBe("true")
    expect(screen.getByText("画图建议开着")).toBeTruthy()
    expect(screen.queryByRole("button", { name: "深入思考" })).toBeNull()
    fireEvent.keyDown(input, { key: "Enter" })
    await answered()
    await ask("为什么？")
    await waitFor(() => expect(asked).toHaveLength(2))
    expect(sent(asked)).toEqual(["enabled", "disabled"])
  })

  it("goes by the page, and by the answer before it", async () => {
    const asked: Asked[] = []
    const view = renderPanel(model("好", asked), BENCH)
    expect((await screen.findByRole("switch")).getAttribute("aria-checked")).toBe("true")
    view.unmount()
    renderPanel(model("这是图", asked))
    await ask("改一下")
    await answered()
    await ask("再改一下")
    await waitFor(() => expect(asked).toHaveLength(2))
    expect(sent(asked)).toEqual(["disabled", "enabled"])
  })

  it("remembers being turned off, apart from the switch for everything else", async () => {
    const asked: Asked[] = []
    const view = renderPanel(model("好", asked), BENCH)
    fireEvent.click(await screen.findByRole("switch"))
    await ask("画")
    await answered()
    view.unmount()
    renderPanel(model("好", asked), BENCH)
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false"))
    cleanup()
    // the ordinary one, turned on, doesn't turn this one back on
    renderPanel(model("好", asked))
    fireEvent.click(await screen.findByRole("button", { name: "深入思考" }))
    await ask("为什么？")
    await waitFor(() => expect(asked).toHaveLength(2))
    expect(sent(asked)).toEqual(["disabled", "enabled"])
  })

  it("lets whoever asks from the page settle it", async () => {
    const asked: Asked[] = []
    renderPanel(model("好", asked), BENCH)
    await screen.findByRole("switch")
    act(() => course.tutor!.ask("R1 是干嘛的？", [], { think: false }))
    await answered()
    act(() => course.tutor!.ask("把它改好"))
    await waitFor(() => expect(asked).toHaveLength(2))
    expect(sent(asked)).toEqual(["disabled", "enabled"])
  })

  it("retries a question the way it would be asked", async () => {
    const asked: Asked[] = []
    renderPanel(model("好", asked))
    await ask("画一张")
    fireEvent.click(await answered())
    await waitFor(() => expect(asked).toHaveLength(2))
    expect(sent(asked)).toEqual(["enabled", "enabled"])
  })

  it("says that it takes a while", async () => {
    let finish = () => {}
    const slow = (() => new Promise<Response>((resolve) => (finish = () => resolve(new Response("data: [DONE]\n\n"))))) as typeof fetch
    renderPanel(slow, BENCH)
    await screen.findByRole("switch")
    await ask("画一张")
    expect(await screen.findByText(/正在深入思考/)).toBeTruthy()
    act(() => finish())
  })
})

describe("what to ask first", () => {
  beforeEach(withKey)

  it("is the course's own on the pages it names, and the kit's elsewhere", async () => {
    const asked: Asked[] = []
    course = makeCourse({ tutor: { ...options, suggest: (page) => (page.path === "/bench" ? [{ label: "继电器", prompt: "单片机怎么控制继电器？" }] : undefined) } })
    const view = renderPanel(model("好", asked), { path: "/bench", title: "台子" })
    fireEvent.click(await screen.findByRole("button", { name: "继电器" }))
    await waitFor(() => expect(asked[0]?.body.messages.at(-1)?.content).toContain("单片机怎么控制继电器？"))
    view.unmount()
    renderPanel(model("好", asked))
    expect(await screen.findByRole("button", { name: "考考我" })).toBeTruthy()
  })
})

describe("notes", () => {
  beforeEach(withKey)

  it("lists the page's notes and asks about the waiting ones together", async () => {
    const asked: Asked[] = []
    const notes = course.tutor!.notes
    const a = notes.add({ path: PAGE.path, title: PAGE.title, text: "第一处原文", prefix: "", suffix: "", remark: "这是什么意思" })
    const b = notes.add({ path: PAGE.path, title: PAGE.title, text: "第二处原文", prefix: "", suffix: "" })
    notes.add({ path: "/learn/waves/sine", title: "正弦", text: "别的页面的", prefix: "", suffix: "" })
    act(() => course.tutor!.setMarks({ [a.id]: 1, [b.id]: 0 }))
    renderPanel(model("第 1 处：……\n\n第 2 处：……", asked))
    fireEvent.click(await screen.findByRole("radio", { name: "笔记 2" }))
    const cards = await screen.findAllByRole("listitem")
    // reading order, as the page found them
    expect(cards.map((c) => c.textContent)).toEqual([expect.stringContaining("第二处原文"), expect.stringContaining("第一处原文")])
    fireEvent.click(screen.getByRole("button", { name: "一起问 2" }))
    await screen.findByText(/第 1 处：……/)
    const question = asked[0].body.messages.at(-1)!.content
    expect(question).toContain("引用 1：\n> 第二处原文")
    expect(question).toContain("引用 2：\n> 第一处原文")
    expect(question).toContain("第 1 处：解释这一段。\n第 2 处：这是什么意思")
    expect(notes.on(PAGE.path).every((n) => n.asked !== undefined)).toBe(true)
    expect(notes.on("/learn/waves/sine")[0].asked).toBeUndefined()
  })

  it("marks a note whose words are gone, and edits and deletes notes in place", async () => {
    const notes = course.tutor!.notes
    const a = notes.add({ path: PAGE.path, title: PAGE.title, text: "已经改掉的原文", prefix: "", suffix: "" })
    act(() => course.tutor!.setMarks({ [a.id]: null }))
    renderPanel(model("好"))
    fireEvent.click(await screen.findByRole("radio", { name: "笔记 1" }))
    expect(await screen.findByText("原文已修改")).toBeTruthy()
    const remark = screen.getByLabelText("备注")
    fireEvent.change(remark, { target: { value: "回头再看" } })
    fireEvent.blur(remark)
    expect(notes.on(PAGE.path)[0].remark).toBe("回头再看")
    fireEvent.click(screen.getByRole("button", { name: "删除笔记" }))
    expect(notes.on(PAGE.path)).toEqual([])
    expect(await screen.findByText(/选中页面上的文字/)).toBeTruthy()
  })
})

describe("the trial", () => {
  const ACCOUNT = "https://account.test"
  const TOKEN = "a".repeat(64)
  let signIns = 0

  /** The course with an account center; `signedIn` stands in for a session there. */
  function trialCourse(signedIn: boolean) {
    signIns = 0
    course = makeCourse({ tutor: { ...options, trial: true }, accountBase: ACCOUNT })
    course.account = {
      ...course.account,
      useAuth: () => ({ status: signedIn ? "authenticated" : "guest", user: signedIn ? { id: "u1", username: "ada", createdAt: 0 } : null, syncState: "idle", dialog: "none" }),
      token: () => (signedIn ? TOKEN : null),
      startLogin: async () => void signIns++,
    }
  }

  /** The account center's trial and, behind it, a model: answers GET /v1/tutor from `left`, counts down on each question. */
  function center(left: { remaining: number; available?: boolean }, asked: Asked[] = [], refuse?: () => Response): typeof fetch {
    const answer = model("试用的回答", asked)
    return (async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url) === `${ACCOUNT}/v1/tutor`) {
        expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${TOKEN}`)
        return new Response(JSON.stringify({ available: left.available ?? true, limit: 10, used: 10 - left.remaining, remaining: left.remaining }))
      }
      if (refuse) return refuse()
      left.remaining--
      return answer(url, init)
    }) as typeof fetch
  }

  it("asks a guest to sign in for it, or to bring a key", async () => {
    trialCourse(false)
    renderPanel(center({ remaining: 10 }))
    expect(await screen.findByText(/登录后每天可以免费问几次/)).toBeTruthy()
    expect(screen.getByRole("button", { name: "填 key" })).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: "登录试用" }))
    expect(signIns).toBe(1)
  })

  it("lets a signed-in reader ask through the account center, and counts down", async () => {
    trialCourse(true)
    const asked: Asked[] = []
    renderPanel(center({ remaining: 7 }, asked))
    expect(await screen.findByText("试用 · 今天还剩 7 次")).toBeTruthy()
    await ask("为什么？")
    expect(await screen.findByText("试用的回答")).toBeTruthy()
    expect(asked).toHaveLength(1)
    expect(asked[0].url).toBe(`${ACCOUNT}/v1/tutor/chat/completions`)
    // the reader's session, not a model key
    expect(asked[0].auth).toBe(`Bearer ${TOKEN}`)
    expect(await screen.findByText("试用 · 今天还剩 6 次")).toBeTruthy()
    // the trial is no bill of the reader's own: no cost is kept for the turn
    await answered()
    const turn = (await (await TutorStore.open("testwork", shelf)).latest(PAGE.path))?.messages.at(-1)
    expect(turn?.usage?.output).toBe(34)
    expect(turn?.cost).toBeUndefined()
    expect(document.body.textContent).not.toMatch(/tokens|¥/)
  })

  it("says when today's questions are used up, and points to a key of one's own", async () => {
    trialCourse(true)
    renderPanel(center({ remaining: 0 }, [], () => new Response(JSON.stringify({ error: { code: "tutor_quota", message: "今天的试用次数用完了" } }), { status: 429 })))
    await screen.findByText("试用 · 今天还剩 0 次")
    await ask("再问一个")
    expect(await screen.findByText("今天的试用次数用完了。明天再来，或者填自己的 key。")).toBeTruthy()
    const callout = screen.getByRole("alert")
    fireEvent.click(within(callout).getByRole("button", { name: "填 key" }))
    expect(await screen.findByRole("dialog")).toBeTruthy()
  })

  it("asks for a new sign-in when the session has expired", async () => {
    trialCourse(true)
    renderPanel(center({ remaining: 5 }, [], () => new Response(JSON.stringify({ error: "未登录或登录已过期" }), { status: 401 })))
    await screen.findByText("试用 · 今天还剩 5 次")
    await ask("为什么？")
    expect(await screen.findByText("登录已过期，请重新登录。")).toBeTruthy()
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "登录" }))
    expect(signIns).toBe(1)
  })

  it("doesn't ask for a key while the account center is still being asked about the trial", async () => {
    trialCourse(true)
    let answer: (res: Response) => void = () => {}
    const fetcher = ((url: RequestInfo | URL) => (String(url) === `${ACCOUNT}/v1/tutor` ? new Promise<Response>((resolve) => (answer = resolve)) : Promise.reject(new Error("nothing else should be asked")))) as typeof fetch
    renderPanel(fetcher)
    // the store has opened: the settings are there
    await screen.findByRole("button", { name: "模型设置" })
    expect(screen.queryByText("学到哪，问到哪")).toBeNull()
    expect(screen.queryByText("想问什么？")).toBeNull()
    await act(async () => answer(new Response(JSON.stringify({ available: true, limit: 10, used: 0, remaining: 10 }))))
    expect(await screen.findByText("想问什么？")).toBeTruthy()
    expect(screen.queryByText("学到哪，问到哪")).toBeNull()
  })

  it("is passed over for a key of the reader's own", async () => {
    trialCourse(true)
    await withKey()
    const asked: Asked[] = []
    renderPanel(center({ remaining: 7 }, asked))
    await ask("用我自己的")
    await screen.findByText("试用的回答")
    expect(asked[0].url).toBe("https://api.deepseek.com/chat/completions")
    expect(asked[0].auth).toBe(`Bearer ${KEY}`)
    expect(screen.queryByText(/试用 · 今天还剩/)).toBeNull()
  })

  it("isn't offered where the account center has it switched off", async () => {
    trialCourse(true)
    renderPanel(center({ remaining: 0, available: false }))
    expect(await screen.findByText(/用你自己的 DeepSeek key/)).toBeTruthy()
    expect(screen.queryByRole("button", { name: "登录试用" })).toBeNull()
  })
})

describe("the counts", () => {
  const ACCOUNT = "https://account.test"
  type Count = { event: string; first: boolean }

  /** The model at DeepSeek's address, and an account center that takes counts (or doesn't). */
  function world(counts: Count[], opts: { status?: number; model?: typeof fetch } = {}): typeof fetch {
    const answer = opts.model ?? model("好")
    return (async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url) !== `${ACCOUNT}/v1/tutor/events`) return answer(url, init)
      expect(init?.method).toBe("POST")
      // nothing that says who: no session, no cookie, and nothing beyond the two fields
      expect(new Headers(init?.headers).get("Authorization")).toBeNull()
      expect(init?.credentials).toBe("omit")
      const body = JSON.parse(String(init?.body)) as Count
      expect(Object.keys(body).sort()).toEqual(["event", "first"])
      counts.push(body)
      return new Response(null, { status: opts.status ?? 204 })
    }) as typeof fetch
  }

  beforeEach(async () => {
    course = makeCourse({ tutor: options, accountBase: ACCOUNT })
    await withKey()
  })

  it("tells the account center that the reader opened the panel, once per opening and as a person once a day", async () => {
    const counts: Count[] = []
    act(() => course.tutor!.open())
    renderPanel(world(counts))
    await screen.findByText("想问什么？")
    await waitFor(() => expect(counts).toEqual([{ event: "open", first: true }]))
    // a passage added while it is open is not another opening
    act(() => void course.tutor!.quote({ id: "q1", text: "一段话", prefix: "", suffix: "", from: "page" }))
    act(() => course.tutor!.close())
    act(() => course.tutor!.open())
    await waitFor(() => expect(counts).toEqual([{ event: "open", first: true }, { event: "open", first: false }]))
  })

  it("doesn't count a panel that came back open by itself", async () => {
    const counts: Count[] = []
    act(() => course.tutor!.reopen())
    renderPanel(world(counts))
    await screen.findByText("想问什么？")
    await ask("为什么？")
    await answered()
    await waitFor(() => expect(counts).toEqual([{ event: "own", first: true }]))
  })

  it("counts an answer on the reader's own key, not a refused question", async () => {
    const counts: Count[] = []
    let refuse = true
    const good = model("好")
    renderPanel(world(counts, { model: (async (url, init) => (refuse ? new Response("{}", { status: 401 }) : good(url, init))) as typeof fetch }))
    await ask("为什么？")
    await screen.findByText("key 无效或没有权限。")
    expect(counts).toEqual([])
    refuse = false
    await ask("再问一次")
    await answered()
    await waitFor(() => expect(counts).toEqual([{ event: "own", first: true }]))
  })

  it("doesn't take a count that wasn't received for one that was, and never shows it failed", async () => {
    const counts: Count[] = []
    act(() => course.tutor!.open())
    renderPanel(world(counts, { status: 500 }))
    await waitFor(() => expect(counts).toHaveLength(1))
    act(() => course.tutor!.close())
    act(() => course.tutor!.open())
    await waitFor(() => expect(counts).toEqual([{ event: "open", first: true }, { event: "open", first: true }]))
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("sends nothing from a course without an account center", async () => {
    course = makeCourse({ tutor: options })
    const urls: string[] = []
    const good = model("好")
    act(() => course.tutor!.open())
    renderPanel((async (url: RequestInfo | URL, init?: RequestInit) => (urls.push(String(url)), good(url, init))) as typeof fetch)
    await ask("为什么？")
    await answered()
    expect(urls).toEqual(["https://api.deepseek.com/chat/completions"])
  })
})
