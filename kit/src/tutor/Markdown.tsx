import * as React from "react"
import ReactMarkdown, { type Components } from "react-markdown"
import rehypeKatex from "rehype-katex"
import remarkCjkFriendly from "remark-cjk-friendly"
import remarkGfm from "remark-gfm"
import remarkMath from "remark-math"
import { CopyButton } from "../ui/copy-button.tsx"
import { Skeleton } from "../ui/skeleton.tsx"
import { useLocalePath } from "../course.tsx"
import { useTutorText } from "./words.ts"
import { Link } from "../router.ts"
import { closeOpen, normalizeMath, splitBlocks, tidy } from "./md.ts"
import type { TutorBlock } from "./types.ts"

/*
 * An answer, drawn. What a model writes is not to be trusted with the page (the reader's key lives in this
 * origin), so:
 *
 * - no HTML: react-markdown shows tags as text, and nothing here adds rehype-raw;
 * - no images: an address in an answer could carry the conversation away in its query string, so a picture is
 *   shown as a link the reader may or may not follow;
 * - links keep to http(s), the course's own pages and the sections of the page being read;
 * - rich pieces come as named code blocks (```quiz, ```mermaid, a course's own) that carry data, drawn by
 *   components that belong to the page (TutorBlock).
 *
 * Formulas are KaTeX, as in the lessons. 「**加粗：**后面」needs remark-cjk-friendly: CommonMark alone doesn't
 * close bold next to full-width punctuation.
 *
 * Nothing in an answer is drawn as an error. While it is being written, what is only half there is held back
 * (md.ts: a formula shows a placeholder, a named block its own). A formula KaTeX can't read once it is whole
 * shows as its source, in the text's colour (errorColor; tutor.css sets it in the code face), not in red.
 */

export interface TutorEnv {
  blocks: Record<string, TutorBlock>
  /** A link to the page or the course was followed: a sheet covering the page closes. */
  onNavigate?: () => void
}

export const TutorEnvContext = React.createContext<TutorEnv>({ blocks: {} })

/** True while the block being drawn ends in a code fence that hasn't closed yet (the answer is still arriving). */
const OpenFence = React.createContext(false)

const remark = [remarkGfm, remarkMath, remarkCjkFriendly]
const rehype: [typeof rehypeKatex, { throwOnError: boolean; strict: boolean; errorColor: string }][] = [[rehypeKatex, { throwOnError: false, strict: false, errorColor: "currentColor" }]]

function Anchor({ href = "", children }: { href?: string; children?: React.ReactNode }) {
  const to = useLocalePath()
  const { onNavigate } = React.useContext(TutorEnvContext)
  if (href.startsWith("#")) {
    return (
      <a
        href={href}
        onClick={(e) => {
          e.preventDefault()
          const id = decodeURIComponent(href.slice(1))
          // the kit's headings are their text with spaces as hyphens; a model may write either
          const target = document.getElementById(id) ?? document.getElementById(id.replace(/\s+/g, "-"))
          if (!target) return
          onNavigate?.()
          target.scrollIntoView({ behavior: "smooth", block: "start" })
        }}
      >
        {children}
      </a>
    )
  }
  if (href.startsWith("/") && !href.startsWith("//")) {
    return (
      <Link to={to(href)} onClick={onNavigate}>
        {children}
      </Link>
    )
  }
  if (/^https?:\/\//.test(href)) {
    return (
      <a href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    )
  }
  return <>{children}</>
}

function Picture({ src, alt }: { src?: string; alt?: string }) {
  const t = useTutorText()
  const label = t.image(alt ?? "")
  if (typeof src !== "string" || !/^https?:\/\//.test(src)) return <span>{label}</span>
  return (
    <a href={src} target="_blank" rel="noreferrer">
      {label}
    </a>
  )
}

function textOf(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(textOf).join("")
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return textOf(node.props.children)
  return ""
}

/** A fenced block: one of the named blocks the page draws, else code with a copy button. */
function Pre({ children }: { children?: React.ReactNode }) {
  const { blocks } = React.useContext(TutorEnvContext)
  const open = React.useContext(OpenFence)
  const code = React.Children.toArray(children).find((c) => React.isValidElement(c)) as React.ReactElement<{ className?: string; children?: React.ReactNode }> | undefined
  const name = /language-([\w-]+)/.exec(code?.props.className ?? "")?.[1]
  const text = textOf(code?.props.children).replace(/\n$/, "")
  const block = name ? blocks[name] : undefined
  if (block) return <block.render code={text} done={!open} />
  return (
    <div className="tutor-code">
      <pre>
        <code>{text}</code>
      </pre>
      {!open && text && <CopyButton iconOnly value={text} className="absolute right-1 top-1 text-muted-foreground" />}
    </div>
  )
}

const components: Components = {
  a: ({ href, children }) => <Anchor href={href}>{children}</Anchor>,
  img: ({ src, alt }) => <Picture src={typeof src === "string" ? src : undefined} alt={alt} />,
  pre: ({ children }) => <Pre>{children}</Pre>,
  table: ({ children }) => (
    <div className="table-wrap">
      <table>{children}</table>
    </div>
  ),
}

/** A line of markdown inside something else (a quiz's question and options): no paragraph around it. */
const inlineComponents: Components = { ...components, p: ({ children }) => <>{children}</> }

const Block = React.memo(function Block({ source, inline }: { source: string; inline?: boolean }) {
  return (
    <ReactMarkdown remarkPlugins={remark} rehypePlugins={rehype} components={inline ? inlineComponents : components}>
      {source}
    </ReactMarkdown>
  )
})

/** Where a formula set apart is being written: it is drawn once it is whole. */
function FormulaPending() {
  const t = useTutorText()
  return (
    <div className="my-3 flex justify-center py-1" role="status" aria-label={t.formulaWriting}>
      <Skeleton className="h-6 w-40 max-w-full" />
    </div>
  )
}

/**
 * Markdown from the model. `streaming`: the text is still arriving, so the last block is drawn as far as it can
 * be (closeOpen). `inline`: one line, without the paragraph.
 */
export function Markdown({ text, streaming, inline, className }: { text: string; streaming?: boolean; inline?: boolean; className?: string }) {
  const blocks = React.useMemo(() => splitBlocks(tidy(text)), [text])
  if (inline) return <Block source={normalizeMath(text)} inline />
  return (
    <div className={className ? `tutor-md ${className}` : "tutor-md"}>
      {blocks.map((source, i) => {
        if (!streaming || i < blocks.length - 1) return <Block key={i} source={source} />
        const closed = closeOpen(source)
        return (
          <OpenFence.Provider key={i} value={closed.fence}>
            {closed.text.trim() && <Block source={closed.text} />}
            {closed.formula && <FormulaPending />}
          </OpenFence.Provider>
        )
      })}
    </div>
  )
}
