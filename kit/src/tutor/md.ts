/*
 * Getting a model's markdown ready to draw, while it is still arriving.
 *
 * - Models write formulas as \( … \) and \[ … \] about as often as with dollar signs; the page's markdown only
 *   knows dollars. And a formula of its own usually comes as one line, `$$I = V / R$$`, which markdown reads as
 *   a formula inside a sentence: it is set apart and centred only with the dollars on lines of their own.
 * - An answer streams in. Drawing the whole text again on every chunk makes long answers crawl, so it is cut
 *   into top-level blocks: finished ones are drawn once, only the last is drawn again.
 * - The last block is usually cut mid-thought: a code fence, a formula or a bold run not closed yet. Left open,
 *   the rest of the answer flashes as code or as raw stars until the closing mark arrives. They are closed here.
 */

const FENCE = /^ {0,3}(`{3,}|~{3,})/

/** Runs `change` over the text outside code (fenced blocks and `inline spans`). */
function outsideCode(text: string, change: (prose: string) => string): string {
  const lines = text.split("\n")
  const out: string[] = []
  let prose: string[] = []
  let fence: string | null = null
  const flush = () => {
    if (!prose.length) return
    // inline code: left as it is
    out.push(
      prose
        .join("\n")
        .split(/(`+[^`\n]*`+)/)
        .map((part, i) => (i % 2 ? part : change(part)))
        .join(""),
    )
    prose = []
  }
  for (const line of lines) {
    const m = line.match(FENCE)
    if (fence) {
      out.push(line)
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && line.trim() === m[1]) fence = null
    } else if (m) {
      flush()
      fence = m[1]
      out.push(line)
    } else prose.push(line)
  }
  flush()
  return out.join("\n")
}

/**
 * A named block whose contents start on the fence's own line (```quiz: {"question": …}), as a model sometimes
 * writes it: markdown takes everything after the name as a note about the block and its body as empty. The
 * contents go to the next line, where they belong. Only for contents that open with a brace: the blocks the
 * page draws carry JSON, and a real note after a language's name (```js title="a.js") doesn't start with one.
 */
export function normalizeFences(text: string): string {
  if (!text.includes("```")) return text
  let fence: string | null = null
  return text
    .split("\n")
    .map((line) => {
      const m = line.match(FENCE)
      if (fence) {
        if (m && m[1][0] === fence[0] && m[1].length >= fence.length && line.trim() === m[1]) fence = null
        return line
      }
      if (!m) return line
      fence = m[1]
      const body = line.match(/^( {0,3}`{3,}[A-Za-z][\w-]*)[:：]?[ \t]+(\{.*)$/)
      return body ? `${body[1]}\n${body[2]}` : line
    })
    .join("\n")
}

/** A formula set apart: the dollars on lines of their own, an empty line either side. */
const apart = (tex: string) => `\n\n$$\n${tex.trim()}\n$$\n\n`

/**
 * \( x \) → $x$, \[ x \] → a formula set apart, and so is a line that is nothing but one `$$x$$` (how models
 * usually write a formula of its own: markdown would read it as a formula inside a sentence). All outside code.
 */
export function normalizeMath(text: string): string {
  if (!text.includes("\\(") && !text.includes("\\[") && !text.includes("$$")) return text
  return outsideCode(text, (prose) =>
    prose
      .replace(/\\\[([\s\S]+?)\\\]/g, (_, tex: string) => apart(tex))
      .replace(/\\\(([\s\S]+?)\\\)/g, (_, tex: string) => `$${tex.trim()}$`)
      .replace(/^[ \t]*\$\$([^\n]*\S[^\n]*)\$\$[ \t]*$/gm, (line: string, tex: string) => (tex.includes("$$") ? line : apart(tex)))
      // the empty lines added around formulas, where there were some already
      .replace(/\n{3,}/g, "\n\n"),
  )
}

/** A model's markdown as the page's markdown reads it: named blocks and formulas written the way it expects. */
export function tidy(text: string): string {
  return normalizeMath(normalizeFences(text))
}

/**
 * The text as top-level blocks, split at blank lines that are outside code fences, display formulas and lists
 * (a list with blank lines between its items stays one block, so its numbering holds).
 */
export function splitBlocks(text: string): string[] {
  const blocks: string[] = []
  let current: string[] = []
  let fence: string | null = null
  let math = false
  const lines = text.split("\n")
  const isListLine = (line: string) => /^ {0,3}(?:[-*+]|\d+[.)])\s/.test(line)
  const continuesList = (from: number) => {
    // a blank line inside a list: the next text is another item, or indented under one
    if (!current.some(isListLine)) return false
    for (let j = from; j < lines.length; j++) {
      if (lines[j].trim() === "") continue
      return isListLine(lines[j]) || /^\s{2,}\S/.test(lines[j])
    }
    return false
  }
  lines.forEach((line, i) => {
    const m = line.match(FENCE)
    if (fence) {
      current.push(line)
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && line.trim() === m[1]) fence = null
      return
    }
    if (m) {
      fence = m[1]
      current.push(line)
      return
    }
    if (line.trim() === "$$") math = !math
    else if (!math && /^\s*\$\$(?!.*\$\$\s*$)/.test(line)) math = true
    else if (math && /\$\$\s*$/.test(line)) math = false
    if (line.trim() === "" && !math && !continuesList(i + 1)) {
      if (current.length) blocks.push(current.join("\n"))
      current = []
      return
    }
    current.push(line)
  })
  if (current.length) blocks.push(current.join("\n"))
  return blocks
}

/** What is still open at the end of a block that is being written: `fence` says a code block is. */
export function closeOpen(block: string): { text: string; fence: boolean } {
  let fence: string | null = null
  let math = false
  for (const line of block.split("\n")) {
    const m = line.match(FENCE)
    if (fence) {
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && line.trim() === m[1]) fence = null
      continue
    }
    if (m) {
      fence = m[1]
      continue
    }
    const marks = line.match(/\$\$/g)?.length ?? 0
    if (marks % 2) math = !math
  }
  if (fence) return { text: `${block}\n${fence}`, fence: true }
  if (math) return { text: `${block}\n$$`, fence: false }
  // a bold run or an inline formula cut off in the last line
  const last = block.slice(block.lastIndexOf("\n") + 1)
  const plain = last.replace(/`[^`]*`/g, "")
  let tail = ""
  if ((plain.replace(/\$\$/g, "").match(/(?<!\\)\$/g)?.length ?? 0) % 2) tail += "$"
  if ((plain.match(/\*\*/g)?.length ?? 0) % 2) tail += "**"
  return { text: block + tail, fence: false }
}

/** The fenced blocks in a text that carry `name` (```quiz), closed ones only: for tests and for counting. */
export function fenced(text: string, name: string): string[] {
  const found: string[] = []
  const re = new RegExp("^ {0,3}```" + name + "[^\\n]*\\n([\\s\\S]*?)\\n {0,3}```\\s*$", "gm")
  for (const m of text.matchAll(re)) found.push(m[1])
  return found
}
