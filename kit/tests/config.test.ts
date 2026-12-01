/**
 * The parts of the kit with no React, as the build and the scripts use them: languages and paths, the
 * curriculum lookups, page titles and share cards, the HTML rewrite and the sitemap.
 */
import { describe, expect, it } from "vitest"
import { KIT_TEXT, createSeo, localeOf, mergeText, stripLocale, withLocale } from "../src/config.ts"
import { SITE, curriculum, seo } from "./fixture.tsx"

const indexHtml = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta name="description" content="x" />
    <title>x</title>
  </head>
  <body></body>
</html>`

describe("languages", () => {
  it("keeps Chinese at the root and English under /en, query and hash included", () => {
    expect(withLocale("/learn/basics/first?x=1#a", "en")).toBe("/en/learn/basics/first?x=1#a")
    expect(withLocale("/", "en")).toBe("/en")
    expect(withLocale("/en/learn/x", "zh")).toBe("/learn/x")
    expect(withLocale("https://example.com/", "en")).toBe("https://example.com/")
    expect(stripLocale("/en")).toBe("/")
    expect(localeOf("/english")).toBe("zh")
  })

  it("lays a course's words over the kit's, section by section", () => {
    const t = mergeText(KIT_TEXT.zh, { search: { placeholder: "搜课" } })
    expect(t.search.placeholder).toBe("搜课")
    expect(t.search.lessons).toBe(KIT_TEXT.zh.search.lessons)
    expect(KIT_TEXT.zh.search.placeholder).not.toBe("搜课")
  })
})

describe("curriculum", () => {
  it("numbers lessons in course order and finds them by key", () => {
    expect(curriculum.LESSONS.map((l) => [l.key, l.index])).toEqual([
      ["basics/first", 0],
      ["basics/second", 1],
      ["waves/sine", 2],
      ["chips/gates", 3],
    ])
    expect(curriculum.findLesson("waves", "sine")?.stage.id).toBe("one")
    expect(curriculum.findChapter("chips")?.stage.id).toBe("two")
    expect(curriculum.findLesson("waves", "nope")).toBeUndefined()
  })

  it("says it in English where the course has the words, and in Chinese where not yet", () => {
    const [basics, waves] = curriculum.CHAPTERS
    expect(curriculum.chapterText(basics, "en").title).toBe("Basics")
    expect(curriculum.chapterText(waves, "en").title).toBe("波")
    expect(curriculum.levelText("进阶", "en")).toBe("Advanced")
  })
})

describe("pages", () => {
  it("names every page, chapters and lessons from the curriculum and the course's own after them", () => {
    expect(seo.SITE_PAGES.map((p) => p.path)).toEqual(["/", "/learn/basics", "/learn/basics/first", "/learn/basics/second", "/learn/waves", "/learn/waves/sine", "/learn/chips", "/learn/chips/gates", "/glossary"])
    expect(seo.pageMeta("/learn/basics/first/")?.title).toBe("第一课 · Testwork")
    expect(seo.pageMeta("/learn/basics")?.description).toBe("最基本的东西。共 2 节。")
    expect(seo.pageMeta("/learn/basics/first")?.card).toEqual({ kicker: "基础 · 第 1 课", title: "第一课", summary: "第一课讲什么。", meta: ["入门", "约 10 分钟"] })
  })

  it("names the English pages too, but builds them only once English is published", () => {
    expect(seo.SITE_PAGES.every((p) => p.locale === "zh")).toBe(true)
    expect(seo.pageMeta("/en/learn/basics/first")?.title).toBe("Lesson one · Testwork")
    expect(seo.pageMeta("/en")?.title).toBe("Testwork · a test course")
    expect(seo.notFoundTitle("en")).toBe("No such page · Testwork")
    const both = createSeo({ site: { ...SITE, published: { en: true } }, curriculum })
    expect(both.SITE_PAGES.filter((p) => p.locale === "en")).toHaveLength(8)
    expect(both.sitemapXml()).toContain('hreflang="en" href="https://testwork.example/en/learn/basics/first"')
  })

  it("rewrites index.html for a page: language, title, description, canonical, its own card", () => {
    const html = seo.pageHtml(indexHtml, seo.pageMeta("/learn/basics/first"))
    expect(html).toContain("<title>第一课 · Testwork</title>")
    expect(html).toContain('<link rel="canonical" href="https://testwork.example/learn/basics/first" />')
    expect(html).toContain('<meta property="og:image" content="https://testwork.example/og/learn/basics/first.png" />')
    expect(html).not.toContain("noindex")
  })

  it("keeps a page that isn't ready out of search, sharing the site's card", () => {
    const html = seo.pageHtml(indexHtml, seo.pageMeta("/learn/basics/second"), { noindex: true })
    expect(html).toContain('<meta name="robots" content="noindex" />')
    expect(html).toContain('<meta property="og:image" content="https://testwork.example/og.png" />')
  })

  it("escapes, and fails loudly when index.html stops matching", () => {
    const html = seo.pageHtml(indexHtml, { path: "/x", locale: "zh", title: 'A "B" <C> & $&', description: "d" })
    expect(html).toContain("<title>A &quot;B&quot; &lt;C&gt; &amp; $&amp;</title>")
    expect(() => seo.pageHtml("<html><head></head></html>", seo.pageMeta("/"))).toThrow(/index\.html/)
    expect(seo.pageHtml(indexHtml, undefined)).toContain('<meta name="robots" content="noindex" />')
  })
})
