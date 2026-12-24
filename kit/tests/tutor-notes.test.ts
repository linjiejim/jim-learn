// @vitest-environment jsdom
/**
 * The reader's notes (kept beside the course's progress) and the lesson source the build hands the tutor.
 */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { beforeEach, describe, expect, it } from "vitest"
import { createNotes, notesMarkdown } from "../src/tutor/notes.ts"
import { contentPolicy, lessonSources, lessonSourceText } from "../src/vite.ts"

beforeEach(() => localStorage.clear())

describe("notes", () => {
  const base = { path: "/learn/basics/first", title: "第一课", text: "电阻越小，线越陡。", prefix: "直线：", suffix: "直线的斜率" }

  it("are kept under the course's storage key and read back on the next visit", () => {
    const notes = createNotes("testwork")
    const a = notes.add(base)
    notes.add({ ...base, path: "/learn/waves/sine", text: "别的页面" })
    expect(JSON.parse(localStorage.getItem("testwork:tutor-notes")!)).toHaveLength(2)
    const again = createNotes("testwork")
    expect(again.on("/learn/basics/first")).toEqual([a])
    expect(createNotes("otherwork").all()).toEqual([])
  })

  it("belong to the language they were made in: the words aren't there in the other one", () => {
    const notes = createNotes("testwork")
    const zh = notes.add(base)
    const en = notes.add({ ...base, locale: "en", text: "The smaller the resistance, the steeper the line." })
    expect(notes.on(base.path)).toEqual([zh])
    expect(notes.on(base.path, "zh")).toEqual([zh])
    expect(notes.on(base.path, "en")).toEqual([en])
  })

  it("take a remark, are marked asked, and can be removed; listeners hear every change", () => {
    const notes = createNotes("testwork")
    let heard = 0
    const stop = notes.subscribe(() => heard++)
    const a = notes.add(base)
    notes.update(a.id, { remark: "为什么" })
    notes.update(a.id, { asked: 42 })
    expect(notes.all()[0]).toMatchObject({ remark: "为什么", asked: 42 })
    notes.remove(a.id)
    expect(notes.all()).toEqual([])
    expect(heard).toBe(4)
    stop()
    notes.add(base)
    expect(heard).toBe(4)
  })

  it("ignore what isn't a note in storage", () => {
    localStorage.setItem("testwork:tutor-notes", JSON.stringify([{ id: "x" }, "junk", { id: "n1", path: "/p", title: "t", text: "好的", prefix: "", suffix: "", at: 1 }]))
    expect(createNotes("testwork").all().map((n) => n.id)).toEqual(["n1"])
    localStorage.setItem("testwork:tutor-notes", "{not json")
    expect(createNotes("testwork").all()).toEqual([])
  })

  it("copy out as markdown", () => {
    const md = notesMarkdown("第一课", [
      { id: "a", at: 1, ...base, remark: "为什么" },
      { id: "b", at: 2, ...base, text: "两行\n原文" },
    ])
    expect(md).toBe("# 第一课\n\n> 电阻越小，线越陡。\n\n为什么\n\n> 两行\n> 原文\n")
  })
})

describe("lessonSourceText", () => {
  it("drops imports and exports, keeps the lesson as written", () => {
    const mdx = [
      'import { OhmsLawLab } from "@/widgets/basics/OhmsLawLab"',
      'import {',
      "  A,",
      '} from "x"',
      "",
      "export const meta = { a: 1 }",
      "",
      "上一课的结论是……",
      "",
      "## 动手验证",
      "",
      "<OhmsLawLab />",
      "",
      "$$",
      "I = \\frac{V}{R}",
      "$$",
      "",
      "```js",
      'import fs from "node:fs"',
      "```",
      "",
    ].join("\n")
    expect(lessonSourceText(mdx)).toBe(["上一课的结论是……", "", "## 动手验证", "", "<OhmsLawLab />", "", "$$", "I = \\frac{V}{R}", "$$", "", "```js", 'import fs from "node:fs"', "```"].join("\n"))
  })
})

describe("contentPolicy", () => {
  const tags = (plugin: ReturnType<typeof contentPolicy>) => (plugin.transformIndexHtml as () => { tag: string; attrs: Record<string, string> }[])()

  it("lets pages send requests to the site and the origins named, and nowhere else", () => {
    const [meta] = tags(contentPolicy({ connect: ["https://api.deepseek.com", "https://account.jimlin.me/", undefined, "", "https://api.deepseek.com"] }))
    expect(meta.tag).toBe("meta")
    expect(meta.attrs["http-equiv"]).toBe("Content-Security-Policy")
    expect(meta.attrs.content).toBe("connect-src 'self' https://api.deepseek.com https://account.jimlin.me; object-src 'none'; base-uri 'self'; form-action 'self'")
  })

  it("applies to builds only, and refuses what isn't an origin", () => {
    expect(contentPolicy({ connect: [] }).apply).toBe("build")
    expect(() => contentPolicy({ connect: ["https://x.example/path"] })).toThrow(/not an origin/)
    expect(() => contentPolicy({ connect: ["*"] })).toThrow(/not an origin/)
  })
})

describe("lessonSources", () => {
  function course() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lesson-sources-"))
    fs.mkdirSync(path.join(root, "src/content/basics"), { recursive: true })
    fs.writeFileSync(path.join(root, "src/content/basics/first.mdx"), 'import { Lab } from "@/widgets/Lab"\n\n## 开头\n\n<Lab />\n')
    fs.writeFileSync(path.join(root, "src/content/basics/first.en.mdx"), "## Start\n")
    fs.writeFileSync(path.join(root, "src/content/basics/notes.txt"), "not a lesson")
    fs.writeFileSync(path.join(root, "secret.mdx"), "outside src/content")
    return root
  }

  it("writes every lesson's source into the build as a text file", () => {
    const emitted: Record<string, string> = {}
    const plugin = lessonSources({ root: course() })
    ;(plugin.generateBundle as unknown as (this: { emitFile(f: { fileName: string; source: string }): void }) => void).call({ emitFile: (f) => void (emitted[f.fileName] = f.source) })
    expect(emitted).toEqual({ "lesson-source/basics/first.txt": "## 开头\n\n<Lab />", "lesson-source/basics/first.en.txt": "## Start" })
  })

  it("serves them from the dev server, under the site's base, and nothing else", () => {
    const plugin = lessonSources({ root: course() })
    ;(plugin.configResolved as unknown as (c: { base: string }) => void)({ base: "/course/" })
    let handler: (req: { url: string }, res: Record<string, unknown>, next: () => void) => void = () => {}
    ;(plugin.configureServer as unknown as (s: { middlewares: { use(h: typeof handler): void } }) => void)({ middlewares: { use: (h) => void (handler = h) } })
    const get = (url: string) => {
      const out = { status: 200, type: "", body: null as string | null, passed: false }
      const res = { set statusCode(code: number) { out.status = code }, setHeader: (k: string, v: string) => void (k === "Content-Type" && (out.type = v)), end: (body?: string) => void (out.body = body ?? "") }
      handler({ url }, res, () => void (out.passed = true))
      return out
    }
    expect(get("/course/lesson-source/basics/first.txt?t=1")).toMatchObject({ status: 200, type: "text/plain; charset=utf-8", body: "## 开头\n\n<Lab />" })
    expect(get("/course/lesson-source/basics/first.en.txt").body).toBe("## Start")
    expect(get("/course/lesson-source/basics/missing.txt").status).toBe(404)
    expect(get("/course/lesson-source/../../secret.txt").status).toBe(404)
    expect(get("/course/lesson-source/basics/..%2f..%2f..%2fsecret.txt").status).toBe(404)
    // other addresses are not this plugin's
    expect(get("/course/learn/basics/first").passed).toBe(true)
    expect(get("/lesson-source/basics/first.txt").passed).toBe(true)
  })
})
