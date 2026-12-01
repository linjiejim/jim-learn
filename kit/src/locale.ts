/*
 * The languages a course can be in. Chinese lives at the root (/learn/basics/ohms-law), English under /en
 * (/en/learn/basics/ohms-law), so no link that has shipped ever changes when a course adds English.
 *
 * Plain TypeScript with no React: vite.config.ts and the scripts load it in Node.
 */
export type Locale = "zh" | "en"

export const LOCALES: Locale[] = ["zh", "en"]
export const DEFAULT_LOCALE: Locale = "zh"

/**
 * Which languages a course builds into pages, lists in the sitemap and offers in the language switch.
 * A language that isn't published still works in development (/en/... on the dev server), so it can be
 * filled in before anyone else sees it. Chinese is always published.
 */
export type Published = Record<Locale, boolean>

/** BCP 47, for <html lang> and hreflang. */
export const LANG_TAG: Record<Locale, string> = { zh: "zh-CN", en: "en" }
/** Open Graph's own format. */
export const OG_LOCALE: Record<Locale, string> = { zh: "zh_CN", en: "en_US" }
/** What the language switch calls each language, in that language. */
export const LOCALE_NAME: Record<Locale, string> = { zh: "中文", en: "English" }

const PREFIX: Record<Locale, string> = { zh: "", en: "/en" }

/** The language a path is in: "/en" and "/en/…" are English, everything else Chinese. */
export function localeOf(pathname: string): Locale {
  return pathname === "/en" || pathname.startsWith("/en/") ? "en" : "zh"
}

/** The path without its language prefix: "/en/learn/x" → "/learn/x", "/en" → "/". */
export function stripLocale(pathname: string): string {
  const locale = localeOf(pathname)
  if (locale === DEFAULT_LOCALE) return pathname
  const rest = pathname.slice(PREFIX[locale].length)
  return rest === "" ? "/" : rest
}

/**
 * A site path in a language: ("/learn/x", "en") → "/en/learn/x"; ("/", "en") → "/en". Query strings and
 * hashes are kept. External links, hashes on their own and paths already in a language pass through.
 */
export function withLocale(path: string, locale: Locale): string {
  if (!path.startsWith("/") || path.startsWith("//")) return path
  if (localeOf(path) !== DEFAULT_LOCALE) path = stripLocale(path)
  if (locale === DEFAULT_LOCALE) return path
  const [, rest = ""] = path.match(/^\/([^?#]*)/) ?? []
  return PREFIX[locale] + (rest === "" ? "" : `/${rest}`) + path.slice(1 + rest.length)
}

/** Words in every language a course has. English may be missing while it is being written: Chinese stands in. */
export type Localized<T> = { zh: T; en?: NoInfer<T> }

/** The words for a language, falling back to Chinese. */
export function pick<T>(words: Localized<T>, locale: Locale): T {
  return (locale === "en" && words.en) || words.zh
}
