/*
 * Everything that names a course. The kit reads its brand, addresses and storage keys from here, so the same
 * shell, pages, account and build serve every course in the series: a new course fills in this object, it
 * doesn't hunt for another course's name across the tree.
 *
 * A course keeps it in src/site/site.config.ts. vite.config.ts and the Node scripts load that file directly,
 * so it imports nothing but types.
 */
import type { Published } from "./locale.ts"

export interface SiteConfig {
  name: string
  /** Where the built site lives. No trailing slash. */
  origin: string
  /** The home page's title and description (Chinese): the browser tab, search results, the site's share card. */
  title: string
  description: string
  /** The same in English, once the course has an English version. */
  en?: { title: string; description: string }
  /** 1200 × 630, the site's share card. English: `imageEn`. */
  image: string
  imageEn?: string
  /** Prefix for localStorage / sessionStorage keys ("headroom:done"), so courses on one origin never mix. */
  storageKey: string
  /** This site's id in the shared account service (jim-learn's courses.ts). */
  accountApp: string
  repo: string
  author: { name: string; url: string }
  /** The brand mark's stroke, drawn on a filled 24 × 24 rounded square: the sidebar, favicon, share cards. */
  mark: string
  /** `npm run dev`. Every course in the series gets its own (Ohmwork 5273, Headroom 5283). */
  devPort: number
  /** Languages built into pages, listed in the sitemap and offered in the language switch. Chinese always is. */
  published?: Partial<Published>
}

export function defineSite<T extends SiteConfig>(site: T): T {
  return site
}

/** Which languages are published, Chinese always. */
export function publishedOf(site: SiteConfig): Published {
  return { zh: true, en: site.published?.en ?? false }
}
