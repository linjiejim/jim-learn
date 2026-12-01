import fs from "node:fs"
import path from "node:path"
import { stripLocale } from "./locale.ts"

/**
 * A lesson page whose Chinese text (src/content/<chapter>/<slug>.mdx) isn't written yet. Node only: the build,
 * the share-card script and the tests use it. Such a page answers, but stays out of search (noindex, not in the
 * sitemap) and shares the site's card instead of one of its own.
 */
export function isDraftPage(root: string, pagePath: string): boolean {
  const bare = stripLocale(pagePath)
  return bare.startsWith("/learn/") && bare.split("/").length === 4 && !fs.existsSync(path.join(root, "src/content", `${bare.slice("/learn/".length)}.mdx`))
}
