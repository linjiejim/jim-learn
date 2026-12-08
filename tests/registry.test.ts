/**
 * The course registry (courses.ts): valid, in step with account/wrangler.toml, and read by the account service
 * the way wrangler would hand it over. The hub lists every course from it.
 */
import fs from "node:fs"
import { describe, expect, it } from "vitest"
import { loadApps } from "../account/src/apps.ts"
import { accountApps, COURSES, type Course } from "../courses.ts"
import { renderCourses } from "../hub/render.ts"
import { renderRegistry, validateCourses, WRANGLER_TOML, withRegistry } from "../scripts/registry.ts"

describe("course registry", () => {
  it("is valid", () => {
    expect(validateCourses(COURSES)).toEqual([])
  })

  it("is what account/wrangler.toml registers (npm run registry)", () => {
    const toml = fs.readFileSync(WRANGLER_TOML, "utf8")
    expect(withRegistry(toml, COURSES)).toBe(toml)
    expect(toml).toContain(renderRegistry(COURSES))
  })

  it("registers production origins only; localhost is for the local account service", () => {
    const prod = loadApps(accountApps())
    const dev = loadApps(accountApps(COURSES, "devOrigins"))
    expect([...prod.keys()]).toEqual(COURSES.map((c) => c.id))
    for (const app of prod.values()) expect(app.origins.every((o) => o.startsWith("https://"))).toBe(true)
    for (const app of dev.values()) expect(app.origins.every((o) => /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o))).toBe(true)
  })

  it("catches the mistakes a new entry tends to have", () => {
    const base: Course = { ...COURSES[0]!, id: "newcourse" }
    expect(validateCourses([...COURSES, { ...base, id: "ohmwork" }]).join("\n")).toMatch(/used twice/)
    expect(validateCourses([{ ...base, id: "account" }]).join("\n")).toMatch(/not "account"/)
    expect(validateCourses([{ ...base, origins: ["https://x.example/"] }]).join("\n")).toMatch(/bare https origin/)
    expect(validateCourses([{ ...base, origins: ["http://localhost:5273"] }]).join("\n")).toMatch(/bare https origin/)
    expect(validateCourses([{ ...base, devOrigins: ["https://ohmwork.linjiejim.com"] }]).join("\n")).toMatch(/localhost/)
  })
})

describe("README", () => {
  it("lists every course: live ones link to their site, the rest are marked 建设中 and link nowhere", () => {
    const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8")
    for (const c of COURSES) {
      const line = readme.split("\n").find((l) => l.includes(`**${c.name}**`) || l.includes(`**[${c.name}](`))
      expect(line, `README lists ${c.name}`).toBeTruthy()
      if (c.status === "live") expect(line).toContain(`[${c.name}](${c.url})`)
      else {
        expect(line).toContain("建设中")
        expect(line).not.toContain("](http")
      }
    }
  })

  it("points only at docs that exist", () => {
    const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8")
    const links = [...readme.matchAll(/\]\((docs\/[^)#]+)/g)].map((m) => m[1]!)
    expect(links.length).toBeGreaterThan(0)
    for (const l of links) expect(fs.existsSync(new URL(`../${l}`, import.meta.url)), l).toBe(true)
  })
})

describe("course hub", () => {
  it("lists every course; live ones show their cover and link to the site, the rest neither", () => {
    const html = renderCourses(COURSES)
    for (const c of COURSES) {
      expect(html).toContain(`>${c.name}</h2>`)
      const live = c.status === "live"
      expect(html.includes(`/covers/${c.id}.png`)).toBe(live)
      if (live) expect(fs.existsSync(new URL(`../hub/public/covers/${c.id}.png`, import.meta.url)), `hub/public/covers/${c.id}.png`).toBe(true)
      expect(html.includes(`href="${c.url}"`)).toBe(live)
    }
  })
})
