/*
 * Sideways scrolling that shows itself. A wide table, a long formula or a schematic on a phone scrolls
 * inside its own box, and nothing on screen says so. watchEdgeFades marks each such box with the edges
 * that hide more content (data-fade="left right"); index.css fades those edges out.
 */
const SCROLLERS = ".table-wrap, .katex-display, [data-lab] .overflow-x-auto"

function mark(el: HTMLElement) {
  const max = el.scrollWidth - el.clientWidth
  const edges = max > 1 ? [el.scrollLeft > 1 && "left", el.scrollLeft < max - 1 && "right"].filter(Boolean).join(" ") : ""
  if (edges) el.dataset.fade = edges
  else delete el.dataset.fade
}

/** Keep the fades of every scroller under `root` current, including ones that render later. Returns the cleanup. */
export function watchEdgeFades(root: HTMLElement): () => void {
  if (typeof ResizeObserver === "undefined") return () => {}
  const seen = new Set<HTMLElement>()
  const resize = new ResizeObserver((entries) => entries.forEach((e) => mark(e.target as HTMLElement)))
  const scan = () => {
    // a long-lived root (the whole app's content) sees pages come and go: let go of what left the page
    for (const el of seen) {
      if (el.isConnected) continue
      seen.delete(el)
      resize.unobserve(el)
      if (el.firstElementChild) resize.unobserve(el.firstElementChild)
    }
    root.querySelectorAll<HTMLElement>(SCROLLERS).forEach((el) => {
      if (seen.has(el)) return
      seen.add(el)
      resize.observe(el)
      // the content may outgrow the box without the box changing size (a plot redrawn wider)
      if (el.firstElementChild) resize.observe(el.firstElementChild)
      mark(el)
    })
  }
  const onScroll = (e: Event) => {
    const el = e.target as HTMLElement
    if (seen.has(el)) mark(el)
  }
  const mutations = new MutationObserver(scan)
  mutations.observe(root, { childList: true, subtree: true })
  root.addEventListener("scroll", onScroll, { capture: true, passive: true })
  scan()
  return () => {
    resize.disconnect()
    mutations.disconnect()
    root.removeEventListener("scroll", onScroll, { capture: true })
  }
}
