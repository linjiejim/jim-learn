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

/**
 * One HTML file per page, so a deep link answers 200 with its own title and share card instead of falling
 * through to 404.html. /learn/basics/ohms-law → learn/basics/ohms-law.html, which GitHub Pages serves without
 * the extension and ahead of a same-named directory; <path>/index.html as well, so the same URL with a trailing
 * slash also answers 200. Plus 404.html and sitemap.xml.
 */
export function sitePages(seo: Seo, { root, isDraft }: SitePagesOptions): Plugin {
  const draft = isDraft ?? ((p: string) => isDraftPage(root, p))
  return {
    name: "jim-learn:site-pages",
    apply: "build",
    writeBundle({ dir }) {
      // without these files every deep link is GitHub's bare 404: never skip quietly
      if (!dir) throw new Error("jim-learn:site-pages: the build has no output directory")
      const shell = fs.readFileSync(path.join(dir, "index.html"), "utf8")
      const write = (file: string, html: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
        fs.writeFileSync(path.join(dir, file), html)
      }
      for (const page of seo.SITE_PAGES) {
        const html = seo.pageHtml(shell, page, { noindex: draft(page.path) })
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
