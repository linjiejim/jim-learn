/*
 * The build side of a course: a Vite plugin that writes one HTML file per page. Node only; a course imports it
 * in vite.config.ts as "jim-learn/kit/vite".
 */
import fs from "node:fs"
import path from "node:path"
import type { Plugin } from "vite"
import { isDraftPage } from "./drafts.ts"
import type { Seo } from "./seo.ts"

export interface SitePagesOptions {
  /** The course root (vite.config.ts's import.meta.dirname). Lessons are looked for in <root>/src/content. */
  root: string
  /**
   * A page that answers but stays out of search: noindex, not in the sitemap. By default a lesson listed in the
   * curriculum whose src/content/<chapter>/<slug>.mdx isn't written yet.
   */
  isDraft?: (path: string) => boolean
}

/** What pagePreloads reads of a bundle entry (Vite's OutputChunk / OutputAsset have these). */
export interface BundleItem {
  type: "chunk" | "asset"
  fileName: string
  imports?: string[]
  isEntry?: boolean
  isDynamicEntry?: boolean
  facadeModuleId?: string | null
}

/**
 * The scripts a page needs beyond the shell, by its path. A lesson ("/learn/basics/ohms-law"): its text
 * (src/content/<chapter>/<slug>.mdx) and its film (src/films/<chapter>/<slug>/Film.tsx). A chapter
 * ("/learn/basics"): the drawings on its cards (src/art/<chapter>.tsx). Each with every chunk it imports
 * statically, minus what the shell loads anyway. The shell only asks for them once its own script has run, so
 * without a hint a deep link loads in two rounds and shows the skeleton, or empty canvases, in between.
 */
export function pagePreloads(bundle: Record<string, BundleItem>, root: string): Map<string, string[]> {
  const chunks = Object.values(bundle).filter((c) => c.type === "chunk")
  const byFile = new Map(chunks.map((c) => [c.fileName, c]))
  const walk = (file: string, into: Set<string>) => {
    if (into.has(file)) return
    into.add(file)
    for (const i of byFile.get(file)?.imports ?? []) walk(i, into)
  }
  const shell = new Set<string>()
  for (const c of chunks) if (c.isEntry) walk(c.fileName, shell)
  const posixRoot = root.split(path.sep).join("/")
  // <chapter>/<slug> only: an English text (<slug>.en.mdx) or a file deeper down is not a page of its own
  const lesson = /^[^/.]+\/[^/.]+$/
  const sources: [prefix: string, suffix: string, page: RegExp][] = [
    [`${posixRoot}/src/content/`, ".mdx", lesson],
    [`${posixRoot}/src/films/`, "/Film.tsx", lesson],
    [`${posixRoot}/src/art/`, ".tsx", /^[^/]+$/],
  ]
  const out = new Map<string, string[]>()
  for (const c of chunks) {
    const id = c.facadeModuleId
    if (!id || !c.isDynamicEntry) continue
    const source = sources.find(([prefix, suffix]) => id.startsWith(prefix) && id.endsWith(suffix))
    if (!source) continue
    const key = id.slice(source[0].length, -source[1].length)
    if (!source[2].test(key)) continue
    const files = new Set<string>()
    walk(c.fileName, files)
    const page = `/learn/${key}`
    const before = out.get(page) ?? []
    out.set(page, [...new Set([...before, ...[...files].filter((f) => !shell.has(f))])])
  }
  return out
}

/**
 * One HTML file per page, so a deep link answers 200 with its own title and share card instead of falling
 * through to 404.html. /learn/basics/ohms-law → learn/basics/ohms-law.html, which GitHub Pages serves without
 * the extension and ahead of a same-named directory; <path>/index.html as well, so the same URL with a trailing
 * slash also answers 200. Plus 404.html and sitemap.xml. A lesson page also asks for its own text and film up
 * front, a chapter page for its drawings (pagePreloads), so they don't wait for the shell before fetching them.
 */
export function sitePages(seo: Seo, { root, isDraft }: SitePagesOptions): Plugin {
  const draft = isDraft ?? ((p: string) => isDraftPage(root, p))
  let base = "/"
  return {
    name: "jim-learn:site-pages",
    apply: "build",
    configResolved(config) {
      base = config.base
    },
    writeBundle({ dir }, bundle) {
      // without these files every deep link is GitHub's bare 404: never skip quietly
      if (!dir) throw new Error("jim-learn:site-pages: the build has no output directory")
      const shell = fs.readFileSync(path.join(dir, "index.html"), "utf8")
      const preloads = pagePreloads(bundle as unknown as Record<string, BundleItem>, root)
      const write = (file: string, html: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
        fs.writeFileSync(path.join(dir, file), html)
      }
      for (const page of seo.SITE_PAGES) {
        let html = seo.pageHtml(shell, page, { noindex: draft(page.path) })
        // "/en/learn/…" reads the same text as "/learn/…" until it is translated, so it preloads the same files
        const files = preloads.get(page.path.replace(/^\/[a-z]{2}(?=\/learn\/)/, "")) ?? []
        if (files.length > 0) {
          const links = files.map((f) => `<link rel="modulepreload" crossorigin href="${base}${f}">`).join("\n    ")
          html = html.replace("</head>", `    ${links}\n  </head>`)
        }
        if (page.path === "/") {
          write("index.html", html)
          continue
        }
        write(`${page.path.slice(1)}.html`, html)
        write(`${page.path.slice(1)}/index.html`, html)
      }
      write("404.html", seo.pageHtml(shell, undefined))
      write("sitemap.xml", seo.sitemapXml(seo.SITE_PAGES.filter((p) => !draft(p.path))))
    },
  }
}
