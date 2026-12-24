/**
 * What the model is told: the brief (stable, so the provider's cache takes it), the page when it goes along,
 * each question with what the reader picked, and how much of a long conversation is carried.
 */
import { describe, expect, it } from "vitest"
import { buildMessages, HISTORY_TURNS, questionText, systemPrompt, titleOf, type BriefInput } from "../src/tutor/prompt.ts"
import type { TutorMessage } from "../src/tutor/store.ts"
import type { Quote } from "../src/tutor/types.ts"
import { curriculum } from "./fixture.tsx"

const input = (locale: "zh" | "en" = "zh"): BriefInput => ({
  siteName: "Testwork",
  curriculum,
  isWritten: (key) => key !== "basics/second",
  options: { subject: { zh: "测试", en: "testing" }, brief: { zh: "这门课的约定：先测再写。" } },
  blocks: { quiz: { describe: { zh: "出题时用。", en: "For a question." }, render: () => null } },
  locale,
})

const quote = (more: Partial<Quote> = {}): Quote => ({ id: "q1", text: "电阻越小，线越陡。", prefix: "", suffix: "", from: "page", ...more })

describe("systemPrompt", () => {
  it("names the course, lists the catalogue with addresses and marks lessons not written yet", () => {
    const text = systemPrompt(input(), null)
    expect(text).toContain("《Testwork》的助教")
    expect(text).toContain("这门课讲测试")
    expect(text).toContain("- 基础 /learn/basics")
    expect(text).toContain("  - 第一课 /learn/basics/first")
    expect(text).toContain("  - 第二课 /learn/basics/second（编写中）")
    expect(text).toContain("这门课的约定：先测再写。")
    // a block is listed by its name, and how to fence it is said once: a model copies the form it is shown
    expect(text).toContain("  - quiz：出题时用。")
    expect(text).toContain("三个反引号紧跟名字单独占一行（```quiz）")
    expect(text).not.toContain("```quiz:")
    expect(text).not.toContain("<page>")
  })

  it("carries the page when it goes along, and is the same text for every question on it", () => {
    const page = { title: "第一课", path: "/learn/basics/first", text: "## 开头\n\n正文。", source: true }
    const a = systemPrompt(input(), page)
    expect(a).toContain("读者现在打开的页面：《第一课》（/learn/basics/first）")
    expect(a).toContain("<page>\n## 开头\n\n正文。\n</page>")
    expect(systemPrompt(input(), page)).toBe(a)
  })

  it("speaks English on an English page, with the English names where the course has them", () => {
    const text = systemPrompt(input("en"), null)
    expect(text).toContain("You are the tutor of “Testwork”, a course on testing.")
    expect(text).toContain("  - Lesson one /learn/basics/first")
    expect(text).toContain("(not written yet)")
  })
})

describe("questionText", () => {
  it("puts the section on screen and the picked passages before the question", () => {
    const text = questionText("为什么？", [quote({ section: { id: "动手验证", text: "动手验证" } })], { section: "动手验证", currentPath: "/learn/basics/first", locale: "zh" })
    expect(text).toBe("（读者正在看「动手验证」这一节。）\n\n引用，出自「动手验证」一节：\n> 电阻越小，线越陡。\n\n为什么？")
  })

  it("numbers several passages and says where one from elsewhere came from", () => {
    const text = questionText("逐条回答", [quote({ path: "/learn/waves/sine", title: "正弦" }), quote({ id: "q2", from: "answer", text: "两行\n内容" })], { currentPath: "/learn/basics/first", locale: "zh" })
    expect(text).toContain("引用 1，出自《正弦》：\n> 电阻越小，线越陡。")
    expect(text).toContain("引用 2，出自你之前的回答：\n> 两行\n> 内容")
  })
})

describe("buildMessages", () => {
  const turn = (i: number, more: Partial<TutorMessage> = {}): TutorMessage[] => [
    { id: `u${i}`, role: "user", text: `问题 ${i}`, at: i },
    { id: `a${i}`, role: "assistant", text: `回答 ${i}`, at: i, ...more },
  ]

  it("starts with the brief, replays the conversation and ends with the new question", () => {
    const messages = buildMessages("SYS", [...turn(1), ...turn(2)], "新问题", "zh")
    expect(messages.map((m) => m.role)).toEqual(["system", "user", "assistant", "user", "assistant", "user"])
    expect(messages[0].content).toBe("SYS")
    expect(messages.at(-1)?.content).toBe("新问题")
  })

  it("leaves out turns that failed and questions that never got an answer", () => {
    const history = [...turn(1), ...turn(2, { error: "模型服务出错了。", text: "" }), { id: "u3", role: "user", text: "没回答的", at: 3 } as TutorMessage]
    const messages = buildMessages("SYS", history, "新问题", "zh")
    expect(messages.map((m) => m.content)).toEqual(["SYS", "问题 1", "回答 1", "新问题"])
  })

  it("keeps a stopped answer's text and only the latest turns of a long conversation", () => {
    const history = Array.from({ length: HISTORY_TURNS + 3 }, (_, i) => turn(i + 1, i === 0 ? {} : { stopped: true })).flat()
    const messages = buildMessages("SYS", history, "新问题", "zh")
    expect(messages).toHaveLength(1 + HISTORY_TURNS * 2 + 1)
    expect(messages[1].content).toBe("问题 4")
  })
})

describe("titleOf", () => {
  it("is the start of the first question, or of the passage when nothing was typed", () => {
    expect(titleOf("  为什么\n斜率是 1/R？ ", [])).toBe("为什么 斜率是 1/R？")
    expect(titleOf("", [quote()])).toBe("电阻越小，线越陡。")
    expect(titleOf("字".repeat(60), [])).toHaveLength(41)
  })
})
