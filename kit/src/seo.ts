/*
 * What each URL is called, for the browser tab, search results and share cards, in every language.
 * The shell sets document.title from it on every navigation; the build (jim-learn/kit/vite) writes one HTML
 * file per page with the same title, description, language and Open Graph tags, plus sitemap.xml; the share
 * card script (jim-learn/kit/og) draws each page's card from its `card`.
 *
 * A course makes one in src/site/seo.ts: createSeo({ site, curriculum, text, pages }). The home page, every
 * chapter and every lesson come from the curriculum; `pages` adds the course's own (reference, glossary, tools).
 * Plain TypeScript with no React: vite.config.ts loads it in Node.
 */
import type { Curriculum } from "./curriculum.ts"
import { DEFAULT_LOCALE, LANG_TAG, LOCALES, OG_LOCALE, stripLocale, withLocale, type Locale } from "./locale.ts"
import { publishedOf, type SiteConfig } from "./site-config.ts"
import { KIT_TEXT, mergeText, type KitText, type TextOverrides } from "./text.ts"

/**
 * What a page's share card says. Every card is drawn from one template (jim-learn/kit/og): the background,
 * brand and layout are shared, only these lines change.
 */
export interface OgCard {
  /** Small line above the title: where the page sits ("电的基础 · 第 2 课"). */
  kicker: string
  title: string
  summary?: string
  /** Quiet facts along the bottom ("入门", "约 8 分钟"). */
  meta?: string[]
}

export interface PageMeta {
  /** "/learn/basics/ohms-law", "/en/learn/basics/ohms-law": no trailing slash. */
  path: string
  locale: Locale
  title: string
  description: string
  /** The page's own share card. Without one the page shares the site's (the home page's first screen). */
  card?: OgCard
}

export interface SeoOptions {
  site: SiteConfig
  curriculum: Curriculum
  /** The course's changes to the kit's words; `seo` holds the descriptions and card lines. */
  text?: Partial<Record<Locale, TextOverrides>>
  /**
   * The course's own pages in one language, after the lessons: reference, glossary, tools. `at` puts a path
   * in that language, `t` is the kit's words with the course's overrides.
   */
  pages?: (ctx: { locale: Locale; at: (path: string) => string; t: KitText; site: SiteConfig }) => Omit<PageMeta, "locale">[]
}

export interface Seo {
  site: SiteConfig
  curriculum: Curriculum
  /** Every page in every language, published or not: what the app names a page by (also /en/… in development). */
  ALL_PAGES: PageMeta[]
  /** The pages the build writes, the sitemap lists and cards are drawn for: published languages only. */
  SITE_PAGES: PageMeta[]
  pageMeta(pathname: string): PageMeta | undefined
  notFoundTitle(locale?: Locale): string
  ogImagePath(page: PageMeta): string
  pageHtml(html: string, page: PageMeta | undefined, opts?: { noindex?: boolean }): string
  sitemapXml(pages?: PageMeta[]): string
}

/** Bump when the card template (og.ts) changes how cards are drawn: a course's test then asks for a redraw. */
export const OG_TEMPLATE = 1

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

export function createSeo({ site, curriculum, text = {}, pages }: SeoOptions): Seo {
  const { STAGES, LESSONS, chapterPath, chapterText, lessonPath, lessonText, levelText, stageText } = curriculum
  const PUBLISHED = publishedOf(site)
  const published = LOCALES.filter((l) => PUBLISHED[l])
  const words = (locale: Locale) => mergeText(KIT_TEXT[locale], text[locale])
  const home = (locale: Locale) => (locale === "en" && site.en) || { title: site.title, description: site.description }

  /** Every page worth a URL of its own in one language, in the order the course reads. */
  function pagesIn(locale: Locale): PageMeta[] {
    const t = words(locale)
    const w = t.seo
    const at = (path: string) => withLocale(path, locale)
    return [
      { path: at("/"), locale, ...home(locale) },
      ...STAGES.flatMap((stage) =>
        stage.chapters.flatMap((chapter) => {
          const chapterWords = chapterText(chapter, locale)
          return [
            {
              path: at(chapterPath(chapter.id)),
              locale,
              title: `${chapterWords.title} · ${site.name}`,
              description: w.chapterDescription(chapterWords.summary, chapter.lessons.length),
              card: {
                kicker: stageText(stage, locale).title,
                title: chapterWords.title,
                summary: chapterWords.summary,
                meta: [w.lessonCount(chapter.lessons.length), w.minutes(chapter.lessons.reduce((sum, l) => sum + l.minutes, 0))],
              },
            },
            ...LESSONS.filter((l) => l.chapter === chapter).map(({ key, lesson }) => {
              const lessonWords = lessonText(key, lesson, locale)
              const level = levelText(lesson.level, locale)
              return {
                path: at(lessonPath(key)),
                locale,
                title: `${lessonWords.title} · ${site.name}`,
                description: w.lessonDescription(lessonWords.summary, chapterWords.title, level, lesson.minutes),
                card: {
                  kicker: w.lessonKicker(chapterWords.title, chapter.lessons.indexOf(lesson) + 1),
                  title: lessonWords.title,
                  summary: lessonWords.summary,
                  meta: [level, w.minutes(lesson.minutes)],
                },
              }
            }),
          ]
        }),
      ),
      ...(pages?.({ locale, at, t, site }) ?? []).map((p) => ({ ...p, locale })),
    ]
  }

  const ALL_PAGES = LOCALES.flatMap(pagesIn)
  const SITE_PAGES = ALL_PAGES.filter((p) => PUBLISHED[p.locale])
  const byPath = new Map(ALL_PAGES.map((p) => [p.path, p]))
  const notFoundTitle = (locale: Locale = DEFAULT_LOCALE) => `${words(locale).seo.notFound} · ${site.name}`
  const siteImage = (locale: Locale) => (locale === "en" && site.imageEn) || site.image
  const ogImagePath = (page: PageMeta) => (page.card ? `/og${page.path}.png` : siteImage(page.locale))

  /** The same page in every published language, for hreflang (only when there is more than one). */
  function alternates(page: PageMeta): string[] {
    if (published.length < 2) return []
    const base = stripLocale(page.path)
    const link = (lang: string, locale: Locale) => `<link rel="alternate" hreflang="${lang}" href="${esc(site.origin + withLocale(base, locale))}" />`
    return [...published.map((l) => link(LANG_TAG[l], l)), link("x-default", DEFAULT_LOCALE)]
  }

  return {
    site,
    curriculum,
    ALL_PAGES,
    SITE_PAGES,
    pageMeta(pathname) {
      const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname
      return byPath.get(path)
    },
    notFoundTitle,
    ogImagePath,
    /**
     * The built index.html, retitled for one page: language, title and description replaced, canonical URL,
     * language alternates and share-card tags added. No page → the 404 fallback: kept out of search.
     * `noindex`: a page that answers but isn't ready for search (a lesson still being written); it shares the
     * site's card, since its own isn't drawn.
     */
    pageHtml(html, page, opts = {}) {
      const locale = page?.locale ?? DEFAULT_LOCALE
      const title = page?.title ?? notFoundTitle(locale)
      const description = page?.description ?? home(locale).description
      const url = page && site.origin + page.path
      const tags = page
        ? [
            `<link rel="canonical" href="${esc(url!)}" />`,
            ...alternates(page),
            `<meta property="og:type" content="${stripLocale(page.path).startsWith("/learn/") ? "article" : "website"}" />`,
            `<meta property="og:site_name" content="${esc(site.name)}" />`,
            `<meta property="og:locale" content="${OG_LOCALE[locale]}" />`,
            `<meta property="og:url" content="${esc(url!)}" />`,
            `<meta property="og:title" content="${esc(title)}" />`,
            `<meta property="og:description" content="${esc(description)}" />`,
            `<meta property="og:image" content="${site.origin}${opts.noindex ? siteImage(locale) : ogImagePath(page)}" />`,
            `<meta property="og:image:width" content="1200" />`,
            `<meta property="og:image:height" content="630" />`,
            `<meta property="og:image:alt" content="${esc(page.card?.title ?? site.name)}" />`,
            `<meta name="twitter:card" content="summary_large_image" />`,
            ...(opts.noindex ? [`<meta name="robots" content="noindex" />`] : []),
          ]
        : [`<meta name="robots" content="noindex" />`]
      const swaps: [RegExp, string][] = [
        [/<html lang="[^"]*">/, `<html lang="${LANG_TAG[locale]}">`],
        [/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`],
        [/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(description)}" />`],
        [/\s*<\/head>/, `\n    ${tags.join("\n    ")}\n  </head>`],
      ]
      // each tag must be there exactly once, or every page would quietly ship the home page's
      return swaps.reduce((out, [re, tag]) => {
        if (out.match(new RegExp(re, "g"))?.length !== 1) {
          throw new Error(`pageHtml: index.html needs exactly one ${re} (jim-learn/kit seo.ts)`)
        }
        return out.replace(re, () => tag)
      }, html)
    },
    sitemapXml(list = SITE_PAGES) {
      const many = published.length > 1
      const urls = list.map((p) => {
        const others = many ? published.map((l) => `<xhtml:link rel="alternate" hreflang="${LANG_TAG[l]}" href="${esc(site.origin + withLocale(stripLocale(p.path), l))}" />`).join("") : ""
        return `  <url><loc>${esc(site.origin + p.path)}</loc>${others}</url>`
      })
      const ns = many ? ` xmlns:xhtml="http://www.w3.org/1999/xhtml"` : ""
      return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${ns}>\n${urls.join("\n")}\n</urlset>\n`
    },
  }
}
