#!/usr/bin/env node
/*
 * jim-learn-films: the lesson-film pipeline every course shares, run from the course root.
 *
 *   jim-learn-films build src/films/<chapter>/<lesson> [...]   voice + effects → audio.mp3 and timing.json
 *   jim-learn-films voices                                      MiniMax's Chinese system voices (free call)
 *   jim-learn-films say "一句话" --voice ID --out /tmp/a.mp3     one line, to try a voice
 *   jim-learn-films frames <chapter>/<lesson> [--step 2] [--t 1,2] [--w 480] [--cols 4] [--dark] [--url …]
 *                                                               contact sheet of a film's frames, and checks
 *   jim-learn-films path                                        the folder with the Python modules (minimax.py…)
 *
 * build / voices / say need python3 with numpy and ffmpeg, and MINIMAX_API_KEY in the environment
 * (set -a; source ~/.config/letpot-film/minimax.env; set +a). Lines are cached in .cache/films of the course.
 * frames needs the course's dev server and Google Chrome.
 */
import { spawnSync } from "node:child_process"
import { mkdirSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { loadSite, opt, root } from "./course.ts"

const py = join(dirname(fileURLToPath(import.meta.url)), "..", "films")
const [cmd, ...args] = process.argv.slice(2)

function python(script: string, rest: string[]) {
  const r = spawnSync("python3", [join(py, script), ...rest], { stdio: "inherit", env: { ...process.env, FILM_ROOT: root } })
  process.exit(r.status ?? 1)
}

async function frames() {
  const key = args.find((a) => !a.startsWith("--") && !/^[\d.,]+$/.test(a) && a.includes("/"))
  if (!key) {
    console.error("usage: jim-learn-films frames <chapter>/<lesson> [--step 2] [--t 1,2] [--w 480] [--cols 4] [--dark] [--url http://localhost:5283]")
    process.exit(1)
  }
  const dark = args.includes("--dark")
  const w = Number(opt(args, "w", "480"))
  const cols = Number(opt(args, "cols", "4"))
  const query = new URLSearchParams({ w: String(w), cols: String(cols) })
  const t = opt(args, "t")
  if (t) query.set("t", t)
  else query.set("step", opt(args, "step", "2")!)
  const base = opt(args, "url") ?? process.env.FILM_DEV_URL ?? `http://localhost:${(await loadSite()).devPort}`
  const outDir = join(root, ".cache", "films", "frames")
  mkdirSync(outDir, { recursive: true })
  const out = join(outDir, `${key.replace("/", "-")}${t ? "-closeup" : ""}${dark ? "-dark" : ""}.png`)
  const { chromium } = await import("playwright-core")
  const browser = await chromium.launch({ channel: "chrome" })
  try {
    const page = await browser.newPage({ viewport: { width: cols * (w + 12) + 24, height: 600 }, colorScheme: dark ? "dark" : "light", deviceScaleFactor: 1 })
    const errors: string[] = []
    page.on("pageerror", (e) => errors.push(e.message))
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()))
    await page.goto(`${base}/dev/film/${key}?${query}`)
    await page.waitForSelector("body[data-ready]", { timeout: 20000 })
    await page.screenshot({ path: out, fullPage: true })
    const issues = await page.evaluate(() => (window as unknown as { __filmAudit: () => { t: number; issue: string }[] }).__filmAudit())
    console.log(out)
    for (const e of errors) console.log(`error: ${e}`)
    const byIssue = new Map<string, number[]>()
    for (const { t, issue } of issues) byIssue.set(issue, [...(byIssue.get(issue) ?? []), t])
    if (!byIssue.size && !errors.length) console.log("no issues")
    for (const [issue, ts] of byIssue) console.log(`${issue}  at ${ts.join(", ")} s`)
  } finally {
    await browser.close()
  }
}

switch (cmd) {
  case "build":
    python("build.py", args)
    break
  case "voices":
    python("minimax.py", ["voices", ...args])
    break
  case "say":
    python("minimax.py", ["say", ...args])
    break
  case "frames":
    await frames()
    break
  case "path":
    console.log(py)
    break
  default:
    console.error("usage: jim-learn-films build <film dir>… | voices | say <text> --voice ID --out FILE | frames <chapter>/<lesson> | path")
    process.exit(cmd ? 1 : 0)
}
