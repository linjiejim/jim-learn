#!/usr/bin/env node
/*
 * jim-learn-audit: the layout check, run from the course root against its dev server. For every written lesson,
 * at a desktop and a phone width, each widget is checked in its first state and after picking every segmented
 * option and flipping every switch: SVG text overlapping other text, text drawn outside its SVG, a plot's label
 * sitting on a plotted line or a dot, content overflowing the card, NaN in the text, and the page scrolling sideways.
 *
 *   jim-learn-audit [--url http://localhost:5283] [--prefix queueing/] [--width 1280,390]
 *
 * Exits 1 when anything is found. Needs Google Chrome.
 */
import path from "node:path"
import { pathToFileURL } from "node:url"
import { auditLessons } from "../src/audit.ts"
import { loadSite, opt, root } from "./course.ts"

const args = process.argv.slice(2)
const site = await loadSite()
const base = opt(args, "url") ?? `http://localhost:${site.devPort}`
const prefix = opt(args, "prefix", "")!
const widths = opt(args, "width", "1280,390")!.split(",").map(Number)
const { curriculum } = (await import(pathToFileURL(path.join(root, "src/curriculum/curriculum.ts")).href)) as { curriculum?: { LESSONS: { key: string }[] }; LESSONS?: { key: string }[] }
const lessons = (curriculum?.LESSONS ?? []).map((l) => l.key).filter((k) => k.startsWith(prefix))

const { chromium } = await import("playwright-core")
const browser = await chromium.launch({ channel: "chrome" })
let found = 0
try {
  for (const width of widths) {
    const phone = width < 768
    const page = await browser.newPage({ viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone })
    await page.goto(base + "/")
    await page.waitForSelector("main, h1")
    // one lesson at a time: the dev server may reload the page under us (Vite optimizing a dependency it just met
    // in a lesson's chunk); then wait for the page to come back and check that lesson again
    const results = []
    for (const key of lessons) {
      for (let attempt = 1; ; attempt++) {
        try {
          results.push(...(await page.evaluate(auditLessons, [key])))
          break
        } catch (e) {
          if (attempt >= 3 || !/context was destroyed|navigation/i.test(String(e))) throw e
          await page.waitForLoadState("load")
          await page.waitForSelector("main, h1")
        }
      }
    }
    for (const r of results) {
      if (r.issues.length) found += r.issues.length
      console.log(`${width}px  ${r.key}  ${r.draft ? "not written yet, skipped" : `${r.widgets} widgets${r.issues.length ? "" : "  ok"}`}`)
      for (const issue of r.issues) console.log(`    ${issue}`)
    }
    await page.close()
  }
} finally {
  await browser.close()
}
console.log(found ? `${found} issue(s)` : "no issues")
process.exit(found ? 1 : 0)
