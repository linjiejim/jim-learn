#!/usr/bin/env node
/*
 * jim-learn-og: a course's share images, from the course root. Uses the installed Google Chrome, headless.
 *
 *   jim-learn-og cards [--all]    public/og/<page>.png for every page with a card (src/site/seo.ts); only changed
 *                                 ones unless --all. No dev server needed. Commit the PNGs and public/og/manifest.json.
 *   jim-learn-og site [--url …]   public/og.png and public/apple-touch-icon.png from the running dev server
 *                                 (default http://localhost:<devPort>). Re-run after changing the home page or the mark.
 *   jim-learn-og readme [--url …] docs/images/home-*.png and chapters-*.png for the README, light and dark, from the
 *                                 running dev server. Re-run after changing the home page.
 */
import { drawCards, drawReadme, drawSiteImages } from "../src/og.ts"
import { loadSeo, loadSite, opt, root } from "./course.ts"

const [cmd, ...args] = process.argv.slice(2)
if (cmd === "cards") {
  const { seo, icons } = await loadSeo()
  await drawCards({ root, seo, icons, all: args.includes("--all") })
} else if (cmd === "site") {
  const site = await loadSite()
  await drawSiteImages({ root, site, url: opt(args, "url") ?? process.env.OG_DEV_URL })
} else if (cmd === "readme") {
  const site = await loadSite()
  await drawReadme({ root, site, url: opt(args, "url") ?? process.env.OG_DEV_URL })
} else {
  console.error("usage: jim-learn-og cards [--all] | site | readme [--url http://localhost:5283]")
  process.exit(cmd ? 1 : 0)
}
