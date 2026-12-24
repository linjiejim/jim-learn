/*
 * The layout checks, run inside the page (jim-learn-audit hands each to the browser with page.evaluate, so they must
 * be self-contained: no imports, no outer variables). They walk the lessons and the chapters by pushing their
 * addresses into the running app, like a click in the sidebar would.
 */
export interface AuditResult {
  key: string
  widgets: number
  draft: boolean
  issues: string[]
}

export async function auditLessons(keys: string[]): Promise<AuditResult[]> {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  function check(lab: Element, title: string, issues: Set<string>) {
    const lr = lab.getBoundingClientRect()
    if (/NaN|undefined/.test((lab as HTMLElement).innerText)) issues.add(`[${title}] NaN/undefined in text`)
    for (const svg of lab.querySelectorAll("svg")) {
      const sr = svg.getBoundingClientRect()
      if (sr.width < 30) continue
      const texts = [...svg.querySelectorAll("text")]
        .filter((t) => t.textContent?.trim() && getComputedStyle(t).opacity !== "0")
        .map((t) => ({ t: (t.textContent ?? "").trim().slice(0, 18), r: t.getBoundingClientRect() }))
        .filter((x) => x.r.width > 0)
      for (const x of texts) {
        if (x.r.left < sr.left - 3 || x.r.right > sr.right + 3 || x.r.top < sr.top - 3 || x.r.bottom > sr.bottom + 3) issues.add(`[${title}] text outside svg: "${x.t}"`)
      }
      for (let i = 0; i < texts.length; i++)
        for (let j = i + 1; j < texts.length; j++) {
          const a = texts[i].r
          const b = texts[j].r
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
          if (w > 2 && h > 3 && w * h > Math.min(a.width * a.height, b.width * b.height) * 0.15) issues.add(`[${title}] overlap: "${texts[i].t}" × "${texts[j].t}"`)
        }
    }
    // a plot's own labels (markers, reference lines) must not sit on a plotted line or a dot
    for (const svg of lab.querySelectorAll("svg[data-plot]")) {
      const strokes = [...svg.querySelectorAll<SVGPathElement>("path")].filter((p) => p.getAttribute("stroke") && p.getAttribute("fill") === "none")
      const dots = [...svg.querySelectorAll("circle")].map((c) => c.getBoundingClientRect())
      // lines are clipped to the plot frame: what lies beyond it isn't drawn
      const clip = svg.querySelector("clipPath rect")
      const ctmSvg = (svg as SVGSVGElement).getScreenCTM()
      const frame = clip && ctmSvg ? (() => {
        const n = (a: string) => Number(clip.getAttribute(a))
        const p0 = new DOMPoint(n("x"), n("y")).matrixTransform(ctmSvg)
        const p1 = new DOMPoint(n("x") + n("width"), n("y") + n("height")).matrixTransform(ctmSvg)
        return { l: p0.x, t: p0.y, r: p1.x, b: p1.y }
      })() : null
      const drawn = (x: number, y: number) => !frame || (x >= frame.l && x <= frame.r && y >= frame.t && y <= frame.b)
      for (const t of svg.querySelectorAll("text")) {
        const r = t.getBoundingClientRect()
        if (!r.width || !t.textContent?.trim()) continue
        const inR = (x: number, y: number) => x > r.left + 1 && x < r.right - 1 && y > r.top + 2 && y < r.bottom - 2
        let on: string | null = null
        for (const p of strokes) {
          const len = p.getTotalLength()
          const ctm = p.getScreenCTM()
          if (!ctm) continue
          for (let s = 0; s <= len && !on; s += 3) {
            const pt = p.getPointAtLength(s).matrixTransform(ctm)
            if (inR(pt.x, pt.y) && drawn(pt.x, pt.y)) on = "a line"
          }
          if (on) break
        }
        on ??= dots.some((d) => d.right > r.left + 1 && d.left < r.right - 1 && d.bottom > r.top + 2 && d.top < r.bottom - 2) ? "a dot" : null
        if (on) issues.add(`[${title}] label on ${on}: "${t.textContent.trim().slice(0, 18)}"`)
      }
    }
    for (const el of lab.querySelectorAll("*")) {
      const r = el.getBoundingClientRect()
      // KaTeX draws a root's tail as a very long SVG path clipped by its own .hide-tail span: not a real overflow
      if (r.width && r.right > lr.right + 2 && !el.closest(".overflow-x-auto, .katex .hide-tail")) {
        issues.add(`[${title}] overflows card: <${el.tagName.toLowerCase()}>`)
        break
      }
    }
  }
  const out: AuditResult[] = []
  for (const key of keys) {
    const path = `/learn/${key}`
    history.pushState({}, "", path)
    dispatchEvent(new PopStateEvent("popstate"))
    // wait for this lesson's page (the previous one's widgets are still in the DOM for a moment), then for its body
    const here = () => location.pathname === path && document.querySelector(`[data-lesson="${key}"]`)
    for (let i = 0; i < 60 && !here(); i++) await sleep(50)
    if (!here()) {
      out.push({ key, widgets: 0, draft: false, issues: ["the page never opened"] })
      continue
    }
    const draft = () => !!document.querySelector(`[data-lesson="${key}"] [data-draft]`)
    for (let i = 0; i < 60 && !document.querySelector("article.lesson [data-lab]") && !draft(); i++) await sleep(100)
    if (draft()) {
      out.push({ key, widgets: 0, draft: true, issues: [] })
      continue
    }
    await sleep(300)
    const issues = new Set<string>()
    const labs = [...document.querySelectorAll("article.lesson [data-lab]")]
    if (!labs.length) issues.add("no widget rendered")
    for (const lab of labs) {
      const title = lab.querySelector("figcaption")?.textContent ?? "?"
      check(lab, title, issues)
      for (const opt of lab.querySelectorAll<HTMLElement>("[role=radio], [role=switch]")) {
        opt.click()
        await sleep(60)
        check(lab, `${title} · ${opt.textContent?.trim() || opt.getAttribute("aria-label") || "switch"}`, issues)
      }
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) issues.add("page scrolls sideways")
    out.push({ key, widgets: labs.length, draft: false, issues: [...issues] })
  }
  return out
}

/**
 * The chapter pages: every drawing on the cards has come, keeps its words apart from each other, and stays inside its
 * canvas (what runs off it is cut away); the page doesn't scroll sideways.
 */
export async function auditChapters(ids: string[]): Promise<{ id: string; drawings: number; issues: string[] }[]> {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const out: { id: string; drawings: number; issues: string[] }[] = []
  for (const id of ids) {
    const path = `/learn/${id}`
    history.pushState({}, "", path)
    dispatchEvent(new PopStateEvent("popstate"))
    // this chapter's cards (the previous page is still in the DOM for a moment), then their drawings; a chapter without
    // drawings has no canvases
    const cards = () => [...document.querySelectorAll<HTMLElement>("main ol > li")].filter((li) => li.querySelector(`a[href*="${path}/"]`))
    for (let i = 0; i < 60 && !cards().length; i++) await sleep(50)
    const canvases = () => cards().flatMap((card) => [...card.querySelectorAll<SVGSVGElement>("svg[data-art]")])
    for (let i = 0; i < 60 && canvases().some((svg) => !svg.childElementCount); i++) await sleep(50)
    await document.fonts.ready
    const issues = new Set<string>()
    if (!cards().length) issues.add("the page never opened")
    for (const card of cards()) {
      const svg = card.querySelector<SVGSVGElement>("svg[data-art]")
      if (!svg) continue
      const lesson = card.querySelector("a")!.getAttribute("href")!.split("/").pop()
      if (!svg.childElementCount) issues.add(`[${lesson}] the drawing never came`)
      const edge = svg.getBoundingClientRect()
      const outside = (r: DOMRect) => r.left < edge.left - 1 || r.right > edge.right + 1 || r.top < edge.top - 1 || r.bottom > edge.bottom + 1
      for (const el of svg.querySelectorAll<SVGGraphicsElement>("path, rect, circle, ellipse, line, polyline, polygon, text")) {
        if (el.closest("defs, clipPath, mask, pattern, [clip-path], [mask]")) continue
        const r = el.getBoundingClientRect()
        if ((r.width || r.height) && outside(r)) issues.add(`[${lesson}] outside the canvas: ${el.tagName === "text" ? `"${el.textContent}"` : `<${el.tagName}>`}`)
      }
      const words = [...svg.querySelectorAll("text")].map((el) => ({ text: el.textContent ?? "", r: el.getBoundingClientRect() })).filter((w) => w.text.trim())
      words.forEach((a, i) => {
        for (const b of words.slice(i + 1)) {
          const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
          const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
          if (w > 2 && h > 3 && w * h > Math.min(a.r.width * a.r.height, b.r.width * b.r.height) * 0.15) issues.add(`[${lesson}] overlap: "${a.text}" × "${b.text}"`)
        }
      })
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) issues.add("page scrolls sideways")
    out.push({ id, drawings: canvases().length, issues: [...issues] })
  }
  return out
}
