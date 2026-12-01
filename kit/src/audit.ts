/*
 * The layout check, run inside the page (jim-learn-audit hands it to the browser with page.evaluate, so it must be
 * self-contained: no imports, no outer variables). It walks the lessons by pushing their addresses into the
 * running app, like a click in the sidebar would.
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
