/*
 * jim-learn/kit/og: share images, drawn in the installed Google Chrome (headless, through playwright-core).
 * `jim-learn-og` runs these for a course; a course with special needs can call them from its own script.
 *
 *   drawCards       public/og/<page path>.png, 1200 × 630, one per page from one template; no dev server needed
 *   drawSiteImages  public/og.png (the home page's opening) and public/apple-touch-icon.png, from the running dev
 *                   server
 *   drawReadme      docs/images/home-*.png and chapters-*.png, what the README shows, from the running dev server
 *
 * The card template is the series' design: change it here, bump OG_TEMPLATE (seo.ts), and every course's
 * `npm test` asks for a redraw. Node only. The colours below are an image's, drawn outside the theme.
 */
import fs from "node:fs"
import { dirname, join } from "node:path"
import { createElement, type ComponentType } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { isDraftPage } from "./drafts.ts"
import { OG_TEMPLATE, type PageMeta, type Seo } from "./seo.ts"
import { stripLocale, withLocale } from "./locale.ts"
import { publishedOf, type SiteConfig } from "./site-config.ts"

type Icon = ComponentType<{ size?: number; strokeWidth?: number; color?: string; absoluteStrokeWidth?: boolean }>

const LEVEL_TONE: Record<string, string> = { 入门: "#1a7f37", 基础: "#0969da", 进阶: "#8a5c00", Beginner: "#1a7f37", Core: "#0969da", Advanced: "#8a5c00" }
const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

async function chrome() {
  const { chromium } = await import("playwright-core")
  return chromium.launch({ channel: "chrome" })
}

function interBase64(root: string) {
  const file = join(root, "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2")
  return fs.existsSync(file) ? fs.readFileSync(file).toString("base64") : ""
}

function cardHtml(page: PageMeta, site: SiteConfig, icon: Icon | undefined, inter: string) {
  const { kicker, title, summary, meta = [] } = page.card!
  const art = icon ? renderToStaticMarkup(createElement(icon, { size: 360, strokeWidth: 1.1, color: "#e4e4e4", absoluteStrokeWidth: false })) : ""
  const chips = meta.map((m) => (LEVEL_TONE[m] ? `<span class="level" style="--tone:${LEVEL_TONE[m]}">${esc(m)}</span>` : `<span>${esc(m)}</span>`)).join('<span class="dot">·</span>')
  return `<!doctype html><html lang="${page.locale === "en" ? "en" : "zh-CN"}"><head><meta charset="utf-8"><style>
${inter ? `@font-face { font-family: "Inter Variable"; font-weight: 100 900; src: url(data:font/woff2;base64,${inter}) format("woff2"); }` : ""}
* { box-sizing: border-box; margin: 0; }
html, body { width: 1200px; height: 630px; }
body {
  position: relative; overflow: hidden; background: #fff; color: #1a1a1a;
  font-family: "Inter Variable", -apple-system, "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", sans-serif;
  font-feature-settings: "cv11", "ss01"; -webkit-font-smoothing: antialiased;
}
/* engineering paper, fading out towards the text */
.grid {
  position: absolute; inset: 0;
  background-image: radial-gradient(circle, #d9d9d9 1.4px, transparent 1.6px);
  background-size: 28px 28px; background-position: 14px 14px;
  -webkit-mask-image: linear-gradient(100deg, transparent 38%, #000 78%);
}
.icon { position: absolute; right: 72px; top: 128px; line-height: 0; }
.trace { position: absolute; left: 0; right: 0; bottom: 118px; height: 2px; background: linear-gradient(90deg, transparent, #ededed 20%, #ededed 80%, transparent); }
.frame { position: relative; height: 100%; padding: 64px 80px 60px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 14px; font-size: 30px; font-weight: 600; letter-spacing: -0.01em; }
main { margin-top: auto; margin-bottom: auto; max-width: 760px; }
.kicker { font-size: 28px; color: #6b6b6b; margin-bottom: 18px; }
h1 { font-size: 80px; line-height: 1.12; font-weight: 650; letter-spacing: -0.02em; }
.summary {
  margin-top: 22px; font-size: 32px; line-height: 1.45; color: #5c5c5c;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
footer { display: flex; align-items: center; justify-content: space-between; font-size: 26px; color: #6b6b6b; }
.meta { display: flex; align-items: center; gap: 14px; }
.dot { color: #b0b0b0; }
.level { color: var(--tone); background: color-mix(in oklab, var(--tone) 9%, #fff); padding: 4px 14px; border-radius: 8px; font-weight: 500; }
</style></head><body>
<div class="grid"></div>
<div class="icon">${art}</div>
<div class="trace"></div>
<div class="frame">
  <header class="brand"><svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#1a1a1a"/><path d="${site.mark}" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>${esc(site.name)}</header>
  <main>
    <div class="kicker">${esc(kicker)}</div>
    <h1>${esc(title)}</h1>
    ${summary ? `<p class="summary">${esc(summary)}</p>` : ""}
  </main>
  <footer><div class="meta">${chips}</div><div>${esc(new URL(site.origin).host)}</div></footer>
</div>
</body></html>`
}

export interface DrawCardsOptions {
  /** The course root: cards go to <root>/public/og. */
  root: string
  seo: Seo
  /** The faint picture on the right for pages outside the curriculum, by path without language ("/glossary"). Chapters and lessons use their chapter's icon. */
  icons?: Record<string, Icon>
  /** Redraw every card, not only those whose words changed. */
  all?: boolean
  log?: (line: string) => void
}

/**
 * Draw every page's share card from one template. public/og/manifest.json records what each card says, so a
 * course's test (staleOgCards) fails when a title or summary changes and its card wasn't redrawn. Only changed
 * cards are redrawn; a lesson still being written gets none (it shares the site's card).
 */
export async function drawCards({ root, seo, icons = {}, all = false, log = console.log }: DrawCardsOptions) {
  const pub = join(root, "public")
  const manifestFile = join(pub, "og", "manifest.json")
  const chapters = seo.curriculum.CHAPTERS
  const iconFor = (fullPath: string): Icon | undefined => {
    const path = stripLocale(fullPath)
    const chapter = chapters.find((c) => path === `/learn/${c.id}` || path.startsWith(`/learn/${c.id}/`))
    return (chapter?.icon as Icon | undefined) ?? icons[path]
  }
  const old = fs.existsSync(manifestFile) ? (JSON.parse(fs.readFileSync(manifestFile, "utf8")) as { template: number; cards: Record<string, unknown> }) : { template: 0, cards: {} }
  const pages = seo.SITE_PAGES.filter((p) => p.card && !isDraftPage(root, p.path))
  const stale = pages.filter((p) => all || old.template !== OG_TEMPLATE || JSON.stringify(old.cards[p.path]) !== JSON.stringify(p.card) || !fs.existsSync(join(pub, seo.ogImagePath(p))))
  if (stale.length) {
    const inter = interBase64(root)
    const browser = await chrome()
    try {
      const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
      for (const p of stale) {
        await page.setContent(cardHtml(p, seo.site, iconFor(p.path), inter), { waitUntil: "load" })
        await page.evaluate(() => document.fonts.ready)
        // long titles step down until they fit two lines
        await page.evaluate(() => {
          const h1 = document.querySelector("h1")!
          let size = 80
          while (size > 52 && h1.getBoundingClientRect().height > size * 1.12 * 2 + 2) h1.style.fontSize = `${(size -= 4)}px`
        })
        const out = join(pub, seo.ogImagePath(p))
        fs.mkdirSync(dirname(out), { recursive: true })
        await page.screenshot({ path: out })
        log(seo.ogImagePath(p))
      }
    } finally {
      await browser.close()
    }
  }
  // drop cards whose page is gone (or went back to being a draft)
  const keep = new Set(pages.map((p) => seo.ogImagePath(p)))
  for (const path of Object.keys(old.cards)) {
    const file = `/og${path}.png`
    if (!keep.has(file) && fs.existsSync(join(pub, file))) {
      fs.rmSync(join(pub, file))
      log(`removed ${file}`)
    }
  }
  const manifest = { template: OG_TEMPLATE, cards: Object.fromEntries(pages.map((p) => [p.path, p.card])) }
  fs.mkdirSync(dirname(manifestFile), { recursive: true })
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 1) + "\n")
  log(`${stale.length} drawn, ${pages.length} cards`)
  return { drawn: stale.length, total: pages.length }
}

/**
 * The home page as a stranger opening the link sees it: a first visit, nothing moving, its opening's own code and the
 * fonts there. Needs the dev server at `url`.
 */
async function openHome(browser: Awaited<ReturnType<typeof chrome>>, address: string, { width, height, theme = "light", scale = 1 }: { width: number; height: number; theme?: "light" | "dark"; scale?: number }) {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme, reducedMotion: "reduce", deviceScaleFactor: scale, locale: /\/en\/?$/.test(address) ? "en-US" : "zh-CN" })
  await page.goto(address)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  const opening = page.locator('[data-home="opening"]')
  await opening.waitFor()
  // the opening is fetched on its own: until then a skeleton keeps its place
  await opening.locator("button, svg, canvas").first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(600)
  return page
}

/**
 * The site's share card (public/og.png; public/og-en.png too when English is published), the home page's opening in
 * light with nothing in the bar but the brand, and the home-screen icon (public/apple-touch-icon.png, the mark full
 * bleed; iOS rounds the corners). Needs the dev server at `url`.
 */
export async function drawSiteImages({ root, site, url = `http://localhost:${site.devPort}`, log = console.log }: { root: string; site: SiteConfig; url?: string; log?: (line: string) => void }) {
  const pub = join(root, "public")
  const browser = await chrome()
  try {
    const shots: [string, string][] = [["/", site.image]]
    if (publishedOf(site).en && site.imageEn) shots.push([withLocale("/", "en"), site.imageEn])
    for (const [path, file] of shots) {
      const page = await openHome(browser, url + path, { width: 1200, height: 630 })
      // the picture, not the page: no buttons in the bar, and the opening shrunk to what is left under it
      await page.addStyleTag({ content: '[data-home="bar"] :is(a, button) { visibility: hidden }' })
      await page.evaluate(() => {
        const opening = document.querySelector('[data-home="opening"]') as HTMLElement
        opening.style.padding = "0"
        const room = window.innerHeight - opening.getBoundingClientRect().top - 28
        const fit = Math.min(1, room / opening.offsetHeight)
        opening.style.zoom = String(fit)
        // what it takes once shrunk: a picture with a width of its own doesn't follow the rest
        opening.style.marginTop = `${(room - opening.getBoundingClientRect().height) / 2 / fit}px`
      })
      await page.waitForTimeout(400)
      await page.screenshot({ path: join(pub, file) })
      log(join(pub, file))
      await page.close()
    }
    const icon = await browser.newPage({ viewport: { width: 180, height: 180 } })
    await icon.setContent(`<body style="margin:0;background:#1a1a1a"><svg viewBox="-1.5 -1.5 27 27" width="180" height="180"><path d="${site.mark}" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></body>`)
    await icon.screenshot({ path: join(pub, "apple-touch-icon.png") })
    log(join(pub, "apple-touch-icon.png"))
  } finally {
    await browser.close()
  }
}

/**
 * What the README shows of the site, under docs/images: `home` (the opening, bar and all) and `chapters` (the first
 * three rows of cards, the pointer on one of them), each in light and dark for <picture>; a course with English
 * published gets a set per language, `home-zh-light.png`. Needs the dev server at `url`.
 */
export async function drawReadme({ root, site, url = `http://localhost:${site.devPort}`, log = console.log }: { root: string; site: SiteConfig; url?: string; log?: (line: string) => void }) {
  const dir = join(root, "docs/images")
  fs.mkdirSync(dir, { recursive: true })
  const both = publishedOf(site).en
  const browser = await chrome()
  try {
    for (const locale of both ? (["zh", "en"] as const) : (["zh"] as const))
      for (const theme of ["light", "dark"] as const) {
        const name = (what: string) => join(dir, `${what}${both ? `-${locale}` : ""}-${theme}.png`)
        const page = await openHome(browser, url + withLocale("/", locale), { width: 1280, height: 1000, theme, scale: 1.5 })
        const opening = (await page.locator('[data-home="opening"]').boundingBox())!
        await page.screenshot({ path: name("home"), clip: { x: 0, y: 0, width: 1280, height: Math.min(1000, opening.y + opening.height + 48) } })
        log(name("home"))
        // the page scrolls inside the shell: a window tall enough shows the cards without scrolling
        await page.setViewportSize({ width: 1280, height: 2600 })
        const cards = page.locator('[data-home="chapters"]')
        await page.waitForFunction(() => [...document.querySelectorAll("[data-home=chapters] svg[data-art]")].slice(0, 9).every((svg) => svg.childElementCount))
        const count = await cards.locator("a").count()
        await cards.locator("a").nth(Math.min(4, count - 1)).hover()
        await page.waitForTimeout(1200)
        const box = (await cards.boundingBox())!
        const last = (await cards.locator("li").nth(Math.min(8, count - 1)).boundingBox())!
        await page.screenshot({ path: name("chapters"), clip: { x: box.x - 24, y: box.y - 16, width: box.width + 48, height: last.y + last.height - box.y + 24 } })
        log(name("chapters"))
        await page.close()
      }
  } finally {
    await browser.close()
  }
}
