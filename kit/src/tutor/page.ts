import { QUOTE_MAX, QUOTE_MIN } from "./desk.ts"
import type { Quote, Section } from "./types.ts"

/*
 * Reading the page for the tutor: the text of a passage the reader selected, the section on screen, the whole
 * page as plain text, and finding a passage again later (a highlight is kept as its words, not as a place in
 * the DOM). All from the DOM, so it works on any page of a course, not only lessons.
 *
 * Formulas are KaTeX: its HTML repeats every symbol (once for screen readers, once for the eye), so a formula
 * is always read whole, as the TeX kept in its annotation. A widget (a lab card) is named, not read: its
 * controls and numbers mean little as loose text.
 */

/** Left out of what the tutor reads and of what can be picked. */
const SKIP = "script, style, noscript, template, button, select, input, textarea, svg, canvas, audio, video, nav, [aria-hidden='true'], [data-tutor-skip], .sr-only"
const BLOCK = /^(P|DIV|SECTION|ARTICLE|ASIDE|HEADER|FOOTER|MAIN|H[1-6]|LI|UL|OL|TR|TABLE|BLOCKQUOTE|PRE|FIGURE|FIGCAPTION|DL|DT|DD|BR|HR)$/

function texOf(katex: Element): string {
  const tex = katex.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim()
  return tex ?? katex.textContent ?? ""
}

/**
 * A run of the page's text and where it came from: a text node (its characters map one to one), an element read
 * as a whole (a formula, a widget's name), or nothing (the line break after a block).
 */
interface Piece {
  text: string
  node: Node | null
  whole: boolean
}

function piecesOf(root: Node): Piece[] {
  const out: Piece[] = []
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      out.push({ text: n.nodeValue ?? "", node: n, whole: false })
      return
    }
    if (n.nodeType !== 1 && n.nodeType !== 11) return
    if (n.nodeType === 1) {
      const el = n as Element
      if (el.matches(".katex-display")) return void out.push({ text: `\n$$${texOf(el)}$$\n`, node: el, whole: true })
      if (el.matches(".katex")) return void out.push({ text: `$${texOf(el)}$`, node: el, whole: true })
      if (el.matches("[data-lab]")) {
        const name = el.querySelector("figcaption")?.textContent?.trim()
        return void out.push({ text: name ? `\n[${name}]\n` : "\n", node: el, whole: true })
      }
      if (el.matches(SKIP)) return
    }
    n.childNodes.forEach(walk)
    if (n.nodeType === 1) {
      const tag = (n as Element).tagName
      if (BLOCK.test(tag)) out.push({ text: "\n", node: null, whole: false })
      else if (tag === "TD" || tag === "TH") out.push({ text: "\t", node: null, whole: false })
    }
  }
  walk(root)
  return out
}

/** A node's text as a reader would copy it: formulas as TeX, a widget by its name, blocks on their own lines. */
export function toPlain(node: Node): string {
  return piecesOf(node)
    .map((p) => p.text)
    .join("")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** The page's text for the model, cut at `max` characters (on a line end where one is near). */
export function pageText(root: Element, max = 12000): string {
  const text = toPlain(root)
  if (text.length <= max) return text
  const cut = text.lastIndexOf("\n", max)
  return `${text.slice(0, cut > max * 0.8 ? cut : max)}\n…`
}

/**
 * The section the reader is in: the last `## heading` that has passed the upper part of the window. Undefined
 * above the first one, and on pages without sections.
 */
export function currentSection(root: ParentNode = document): Section | undefined {
  const line = (typeof window === "undefined" ? 0 : window.innerHeight) * 0.4
  let found: Section | undefined
  for (const h of root.querySelectorAll<HTMLElement>("h2[id]")) {
    if (h.getBoundingClientRect().top > line) break
    found = { id: h.id, text: h.textContent?.trim() ?? "" }
  }
  return found
}

/** The section a place in the page belongs to: the last `## heading` before it. */
export function sectionBefore(root: ParentNode, range: Range): Section | undefined {
  let found: Section | undefined
  for (const h of root.querySelectorAll<HTMLElement>("h2[id]")) {
    if (range.comparePoint(h, 0) > 0) break
    found = { id: h.id, text: h.textContent?.trim() ?? "" }
  }
  return found
}

const within = (node: Node | null, selector: string): Element | null => (node?.nodeType === 1 ? (node as Element) : (node?.parentElement ?? null))?.closest(selector) ?? null

/**
 * The range grown so that no formula is cut in two. A formula the selection only touches (a triple click selects
 * a paragraph up to the very start of whatever follows it) is left out, not pulled in.
 */
function wholeFormulas(range: Range): Range {
  const r = range.cloneRange()
  const formulaAt = (node: Node) => {
    const el = within(node, ".katex-display, .katex")
    return el ? (el.closest(".katex-display") ?? el) : null
  }
  const to = formulaAt(r.endContainer)
  if (to) {
    const inside = document.createRange()
    inside.selectNodeContents(to)
    inside.setEnd(r.endContainer, r.endOffset)
    if (inside.toString() === "") r.setEndBefore(to)
    else r.setEndAfter(to)
  }
  const from = formulaAt(r.startContainer)
  if (from) {
    const inside = document.createRange()
    inside.selectNodeContents(from)
    inside.setStart(r.startContainer, r.startOffset)
    if (inside.toString() === "") r.setStartAfter(from)
    else r.setStartBefore(from)
  }
  return r
}

export interface Picked {
  text: string
  prefix: string
  suffix: string
  /** Where the bar goes: the passage's first and last line on screen. */
  first: DOMRect
  last: DOMRect
  /** The passage in the page, formulas whole. */
  range: Range
}

/** How much text either side of a passage is kept to find it again. */
export const AROUND = 40

/**
 * The passage a selection covers, when it lies inside `root` and is worth asking about: null for an empty
 * selection, one that reaches outside, one inside a control or a widget, and one too short or too long.
 */
export function pickedPassage(selection: Selection | null, root: Element): Picked | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const raw = selection.getRangeAt(0)
  if (!root.contains(raw.commonAncestorContainer)) return null
  if (within(raw.startContainer, "[data-lab], [data-tutor-skip], input, textarea, [contenteditable='true']")) return null
  const range = wholeFormulas(raw)
  if (range.collapsed) return null
  const text = toPlain(range.cloneContents())
  if (text.length < QUOTE_MIN || text.length > QUOTE_MAX) return null
  const before = document.createRange()
  before.selectNodeContents(root)
  before.setEnd(range.startContainer, range.startOffset)
  const after = document.createRange()
  after.selectNodeContents(root)
  after.setStart(range.endContainer, range.endOffset)
  const rects = typeof range.getClientRects === "function" ? [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0) : []
  const box = typeof range.getBoundingClientRect === "function" ? range.getBoundingClientRect() : ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 } as DOMRect)
  return {
    text,
    prefix: toPlain(before.cloneContents()).slice(-AROUND),
    suffix: toPlain(after.cloneContents()).slice(0, AROUND),
    first: rects[0] ?? box,
    last: rects[rects.length - 1] ?? box,
    range,
  }
}

let quotes = 0

/** A picked passage as the quote the desk keeps. */
export function quoteOf(picked: Pick<Picked, "text" | "prefix" | "suffix">, from: Quote["from"], page?: { path: string; title: string; section?: Section }): Quote {
  return { id: `q${Date.now().toString(36)}${++quotes}`, text: picked.text, prefix: picked.prefix, suffix: picked.suffix, from, path: page?.path, title: page?.title, section: page?.section }
}

// ------------------------------------------------------------------ finding a passage again

/*
 * A highlight is kept as its words plus about 40 characters either side (the anchor of jim-uiux's annotation
 * pattern, and of the W3C's text-quote selector), never as a DOM position: lessons get edited, and the page is
 * drawn by React, which owns its nodes. To find the words again, the page is read into one string with all
 * whitespace runs folded to a single space, remembering for each character which node it came from.
 */

const fold = (text: string) => text.replace(/\s+/g, " ").trim()

/** One character of the page's folded text: the piece it came from, and its offset in that piece's node. */
interface Spot {
  piece: number
  offset: number
}

export interface PageIndex {
  text: string
  /** Looks a passage up: the range it covers now, or null when its words are no longer on the page. */
  locate(passage: { text: string; prefix: string; suffix: string }): Range | null
}

export function indexPage(root: Element): PageIndex {
  const pieces = piecesOf(root)
  const chars: string[] = []
  const spots: Spot[] = []
  let space = true // leading whitespace is dropped, as fold() trims
  pieces.forEach((piece, i) => {
    for (let offset = 0; offset < piece.text.length; offset++) {
      const ch = piece.text[offset]
      if (/\s/.test(ch)) {
        if (space) continue
        space = true
        chars.push(" ")
      } else {
        space = false
        chars.push(ch)
      }
      spots.push({ piece: i, offset })
    }
  })
  const text = chars.join("")
  const edge = (at: number, end: boolean): [Node, number] | null => {
    // a space between blocks belongs to no node: step to the nearest character that does
    for (let i = at; i >= 0 && i < spots.length; i += end ? -1 : 1) {
      const spot = spots[i]
      const piece = pieces[spot.piece]
      if (!piece.node) continue
      if (piece.whole) {
        const parent = piece.node.parentNode
        if (!parent) return null
        const index = Array.prototype.indexOf.call(parent.childNodes, piece.node) as number
        return [parent, index + (end ? 1 : 0)]
      }
      return [piece.node, spot.offset + (end ? 1 : 0)]
    }
    return null
  }
  return {
    text,
    locate(passage) {
      const want = fold(passage.text)
      if (!want) return null
      const before = fold(passage.prefix)
      const after = fold(passage.suffix)
      let best = -1
      let bestScore = -1
      for (let at = text.indexOf(want); at >= 0; at = text.indexOf(want, at + 1)) {
        // how much of the text around it is still the same: counted from the passage outwards
        let score = 0
        const lead = text.slice(Math.max(0, at - before.length - 1), at).trimEnd()
        for (let k = 1; k <= Math.min(lead.length, before.length) && lead[lead.length - k] === before[before.length - k]; k++) score++
        const trail = text.slice(at + want.length, at + want.length + after.length + 1).trimStart()
        for (let k = 0; k < Math.min(trail.length, after.length) && trail[k] === after[k]; k++) score++
        if (score > bestScore) {
          best = at
          bestScore = score
        }
      }
      if (best < 0) return null
      const start = edge(best, false)
      const end = edge(best + want.length - 1, true)
      if (!start || !end) return null
      const range = document.createRange()
      try {
        range.setStart(start[0], start[1])
        range.setEnd(end[0], end[1])
      } catch {
        return null
      }
      return range.collapsed ? null : range
    },
  }
}
