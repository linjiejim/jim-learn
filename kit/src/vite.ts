/*
 * The build side of a course: Vite plugins that write one HTML file per page (sitePages) and hand out each
 * lesson's source as text (lessonSources, for the tutor). Node only; a course imports them in vite.config.ts as
 * "jim-learn/kit/vite".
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

/**
 * A lesson's source as the tutor reads it: the MDX as written, minus the lines that only matter to the
 * bundler (imports and exports at the top level). Formulas stay TeX, widgets stay tags with their names.
 */
export function lessonSourceText(mdx: string): string {
  const lines = mdx.replace(/\r\n/g, "\n").split("\n")
  const out: string[] = []
  let fence: string | null = null
  let statement = false
  for (const line of lines) {
    const mark = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (fence) {
      out.push(line)
      if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && line.trim() === mark[1]) fence = null
      continue
    }
    if (mark) {
      fence = mark[1]
      out.push(line)
      continue
    }
    // an import or export runs until the next blank line (MDX's own rule for ESM blocks)
    if (statement) {
      if (line.trim() === "") statement = false
      continue
    }
    if (/^(import|export)\s/.test(line)) {
      statement = true
      continue
    }
    out.push(line)
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim()
}

/** The folder the lesson sources are served from, under the site's base. */
export const LESSON_SOURCE_DIR = "lesson-source"

/**
 * Each lesson's source as a text file of the site, for the tutor (defineCourse `tutor.sources`):
 * src/content/<chapter>/<slug>.mdx → <base>lesson-source/<chapter>/<slug>.txt, and <slug>.en.mdx → <slug>.en.txt.
 * A question about a lesson fetches that one file; nothing of it is in any bundle.
 *
 *   // vite.config.ts
 *   lessonSources({ root: import.meta.dirname })
 *   // src/course.ts
 *   tutor: { sources: `${import.meta.env.BASE_URL}lesson-source`, … }
 *
 * The dev server reads the lesson on every request, so an edit shows at once. (Importing the .mdx with `?raw`
 * doesn't do: the MDX plugin compiles every id that ends in .mdx, whatever its query.)
 */
export function lessonSources({ root }: { /** The course root (vite.config.ts's import.meta.dirname). */ root: string }): Plugin {
  const content = path.join(root, "src", "content")
  let base = "/"
  return {
    name: "jim-learn:lesson-sources",
    configResolved(config) {
      base = config.base
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0]
        const prefix = `${base}${LESSON_SOURCE_DIR}/`
        if (!url.startsWith(prefix) || !url.endsWith(".txt")) return next()
        const key = url.slice(prefix.length, -".txt".length)
        // <chapter>/<slug> or <chapter>/<slug>.<language>, nothing that could climb out of src/content
        const file = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9-]*(\.[a-z]{2})?$/.test(key) ? path.join(content, `${key}.mdx`) : null
        if (!file || !fs.existsSync(file)) {
          res.statusCode = 404
          return res.end()
        }
        res.setHeader("Content-Type", "text/plain; charset=utf-8")
        res.setHeader("Cache-Control", "no-store")
        res.end(lessonSourceText(fs.readFileSync(file, "utf8")))
      })
    },
    generateBundle() {
      if (!fs.existsSync(content)) return
      for (const chapter of fs.readdirSync(content, { withFileTypes: true })) {
        if (!chapter.isDirectory()) continue
        for (const name of fs.readdirSync(path.join(content, chapter.name))) {
          if (!name.endsWith(".mdx")) continue
          const source = lessonSourceText(fs.readFileSync(path.join(content, chapter.name, name), "utf8"))
          this.emitFile({ type: "asset", fileName: `${LESSON_SOURCE_DIR}/${chapter.name}/${name.slice(0, -".mdx".length)}.txt`, source })
        }
      }
    },
  }
}

/**
 * A content security policy for the built site, as a <meta> (a static host sets no headers). It names where a
 * page may send requests from script (fetch, XHR, beacons, sockets): the site itself plus `connect`. With the
 * tutor on, a reader's model key lives in this origin; a script that got into a page could ask the browser to
 * decrypt it, but with this it has nowhere of its own to send it by a request. It also shuts <object>, <base>
 * and forms posting elsewhere.
 *
 * It is one layer, not a wall: scripts and images aren't restricted (a course's analytics loader is inline,
 * courses link pictures from each other), and a navigation can't be stopped by any policy. Build only, so the
 * dev server's own traffic (HMR, a stand-in model on localhost) is never in its way.
 *
 *   contentPolicy({ connect: ["https://api.deepseek.com", process.env.VITE_ACCOUNT_BASE] })
 */
export function contentPolicy({ connect }: { /** Origins a page may send requests to besides its own; empty entries are skipped. */ connect: (string | undefined | null)[] }): Plugin {
  const origins = [...new Set(connect.map((o) => (o ?? "").trim().replace(/\/+$/, "")).filter(Boolean))]
  for (const o of origins) if (!/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o)) throw new Error(`contentPolicy: "${o}" is not an origin (https://host)`)
  const policy = [`connect-src 'self' ${origins.join(" ")}`.trim(), "object-src 'none'", "base-uri 'self'", "form-action 'self'"].join("; ")
  return {
    name: "jim-learn:content-policy",
    apply: "build",
    transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" }],
  }
}
