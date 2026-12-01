/*
 * What the bins read from the course they run in (the current directory): its site config and its seo. Node runs
 * the course's TypeScript directly (type stripping, Node 22.18+), the same files vite.config.ts loads.
 */
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import type { Seo } from "../src/seo.ts"
import type { SiteConfig } from "../src/site-config.ts"

export const root = process.cwd()

async function load<T>(rel: string): Promise<T> {
  const file = path.join(root, rel)
  if (!fs.existsSync(file)) throw new Error(`${rel} not found: run this from the course root`)
  return (await import(pathToFileURL(file).href)) as T
}

/** src/site/site.config.ts → SITE */
export async function loadSite(): Promise<SiteConfig> {
  return (await load<{ SITE: SiteConfig }>("src/site/site.config.ts")).SITE
}

/** src/site/seo.ts → seo (createSeo's result) and OG_ICONS (share-card pictures for pages outside the curriculum). */
export async function loadSeo(): Promise<{ seo: Seo; icons: Record<string, never> }> {
  const m = await load<{ seo: Seo; OG_ICONS?: Record<string, never> }>("src/site/seo.ts")
  if (!m.seo) throw new Error("src/site/seo.ts must export `seo` (createSeo from jim-learn/kit/config)")
  return { seo: m.seo, icons: m.OG_ICONS ?? {} }
}

/** --name value, or the fallback. */
export function opt(args: string[], name: string, fallback?: string): string | undefined {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
