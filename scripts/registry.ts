/*
 * Keeps the site registry in account/wrangler.toml in step with courses.ts.
 *
 *   node scripts/registry.ts           rewrite the generated block in account/wrangler.toml
 *   node scripts/registry.ts --check   fail if courses.ts is invalid or the block is out of date (CI)
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { COURSES, type Course } from "../courses.ts"

export const WRANGLER_TOML = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "account", "wrangler.toml")
export const BEGIN = "# >>> registry (generated from courses.ts by `npm run registry`; edit courses.ts, not this block)"
export const END = "# <<< registry"

/** The same rule as the account service (account/src/apps.ts); "account" is the account center's own. */
const APP_ID_RE = /^[a-z][a-z0-9-]{1,31}$/

function isOrigin(raw: string, protocols: string[]): boolean {
  try {
    const u = new URL(raw)
    return protocols.includes(u.protocol) && u.origin === raw
  } catch {
    return false
  }
}

/** Every problem with the registry, as sentences; empty when it is fine. */
export function validateCourses(courses: readonly Course[]): string[] {
  const problems: string[] = []
  const seen = new Set<string>()
  for (const c of courses) {
    const at = `course "${c.id}"`
    if (!APP_ID_RE.test(c.id) || c.id === "account") problems.push(`${at}: id must be 2–32 lowercase letters, digits or -, starting with a letter, and not "account"`)
    if (seen.has(c.id)) problems.push(`${at}: id is used twice`)
    seen.add(c.id)
    if (!c.name.trim()) problems.push(`${at}: name is empty`)
    if (!c.subtitle.trim() || !c.subtitleEn.trim()) problems.push(`${at}: subtitle and subtitleEn are required`)
    if (!c.summary.trim() || !c.summaryEn.trim()) problems.push(`${at}: summary and summaryEn are required`)
    if (c.status !== "live" && c.status !== "building") problems.push(`${at}: status must be "live" or "building"`)
    if (!isOrigin(new URL(c.url).origin, ["https:"])) problems.push(`${at}: url must be https`)
    if (c.origins.length === 0) problems.push(`${at}: needs at least one origin`)
    for (const o of c.origins) {
      if (!isOrigin(o, ["https:"])) problems.push(`${at}: origin ${o} must be a bare https origin (no path, no trailing slash)`)
    }
    for (const o of c.devOrigins) {
      const host = isOrigin(o, ["http:", "https:"]) ? new URL(o).hostname : ""
      if (host !== "localhost" && host !== "127.0.0.1") problems.push(`${at}: dev origin ${o} must be a bare localhost or 127.0.0.1 origin`)
    }
    if (!c.origins.includes(new URL(c.url).origin)) problems.push(`${at}: its url's origin should be one of its origins`)
    if (c.urlEn !== undefined && !c.origins.includes(new URL(c.urlEn).origin)) problems.push(`${at}: its urlEn's origin should be one of its origins`)
  }
  return problems
}

const tomlString = (s: string) => JSON.stringify(s)

/** The [vars.APPS] tables for wrangler.toml: production origins only. */
export function renderRegistry(courses: readonly Course[]): string {
  const blocks = courses.map((c) =>
    [`[vars.APPS.${c.id}]`, `name = ${tomlString(c.name)}`, `origins = [${c.origins.map(tomlString).join(", ")}]`].join("\n"),
  )
  return [BEGIN, blocks.join("\n\n"), END].join("\n")
}

/** wrangler.toml with its generated block replaced; throws when the markers are missing. */
export function withRegistry(toml: string, courses: readonly Course[]): string {
  const start = toml.indexOf(BEGIN)
  const end = toml.indexOf(END)
  if (start < 0 || end < start) throw new Error(`account/wrangler.toml has no "${BEGIN}" … "${END}" block`)
  return toml.slice(0, start) + renderRegistry(courses) + toml.slice(end + END.length)
}

function main(argv: string[]) {
  const problems = validateCourses(COURSES)
  if (problems.length > 0) {
    console.error(`courses.ts:\n${problems.map((p) => `  - ${p}`).join("\n")}`)
    process.exit(1)
  }
  const current = fs.readFileSync(WRANGLER_TOML, "utf8")
  const next = withRegistry(current, COURSES)
  if (argv.includes("--check")) {
    if (next !== current) {
      console.error("account/wrangler.toml is out of date with courses.ts: run `npm run registry` and commit it.")
      process.exit(1)
    }
    console.log(`registry ok: ${COURSES.map((c) => c.id).join(", ")}`)
    return
  }
  if (next === current) console.log("account/wrangler.toml already up to date")
  else {
    fs.writeFileSync(WRANGLER_TOML, next)
    console.log(`account/wrangler.toml: registered ${COURSES.map((c) => c.id).join(", ")}`)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2))
