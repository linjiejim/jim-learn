/**
 * The build plugin's preload list: a lesson page asks for its own text and film up front, a chapter page for its
 * drawings, with what they import, and not for what the shell already loads.
 */
import { describe, expect, it } from "vitest"
import { pagePreloads, type BundleItem } from "../src/vite.ts"

const root = "/course"
const chunk = (fileName: string, more: Partial<BundleItem> = {}): BundleItem => ({ type: "chunk", fileName, imports: [], ...more })

const bundle: Record<string, BundleItem> = {
  entry: chunk("assets/index.js", { isEntry: true, imports: ["assets/react.js"] }),
  react: chunk("assets/react.js"),
  tex: chunk("assets/Tex.js", { imports: ["assets/react.js"] }),
  lab: chunk("assets/OhmLab.js", { imports: ["assets/Tex.js"] }),
  lesson: chunk("assets/ohms-law.js", { isDynamicEntry: true, facadeModuleId: "/course/src/content/basics/ohms-law.mdx", imports: ["assets/OhmLab.js", "assets/react.js"] }),
  film: chunk("assets/Film.js", { isDynamicEntry: true, facadeModuleId: "/course/src/films/basics/ohms-law/Film.tsx", imports: ["assets/react.js"] }),
  plain: chunk("assets/power.js", { isDynamicEntry: true, facadeModuleId: "/course/src/content/basics/power.mdx" }),
  english: chunk("assets/power.en.js", { isDynamicEntry: true, facadeModuleId: "/course/src/content/basics/power.en.mdx" }),
  art: chunk("assets/basics.js", { isDynamicEntry: true, facadeModuleId: "/course/src/art/basics.tsx", imports: ["assets/parts.js", "assets/react.js"] }),
  parts: chunk("assets/parts.js"),
  other: chunk("assets/GlossaryPage.js", { isDynamicEntry: true, facadeModuleId: "/course/src/site/GlossaryPage.tsx" }),
  css: { type: "asset", fileName: "assets/index.css" },
}

describe("pagePreloads", () => {
  const preloads = pagePreloads(bundle, root)

  it("lists a lesson's text and film with what they import, minus the shell's own chunks", () => {
    expect(preloads.get("/learn/basics/ohms-law")?.sort()).toEqual(["assets/Film.js", "assets/OhmLab.js", "assets/Tex.js", "assets/ohms-law.js"])
  })

  it("lists a chapter's drawings on the chapter's page", () => {
    expect(preloads.get("/learn/basics")?.sort()).toEqual(["assets/basics.js", "assets/parts.js"])
  })

  it("covers a lesson without a film, and nothing that isn't a page of the course", () => {
    expect(preloads.get("/learn/basics/power")).toEqual(["assets/power.js"])
    expect([...preloads.keys()].sort()).toEqual(["/learn/basics", "/learn/basics/ohms-law", "/learn/basics/power"])
  })
})
