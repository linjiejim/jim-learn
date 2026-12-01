import * as React from "react"
import { Lightbulb } from "lucide-react"
import type { MDXComponents } from "mdx/types"
import { Callout } from "./ui/callout.tsx"
import { Quiz } from "./lab/Quiz.tsx"
import { useLocalePath } from "./course.tsx"
import { Link } from "./router.ts"

/*
 * What lesson MDX can use without importing: <Note>, <Tip>, <Warn>, <Figure>, <Quiz>, plus whatever the course
 * adds (defineCourse `mdx`). Plain markdown elements are styled by `.lesson` in the kit's course.css.
 */

function Aside({ tone, icon, title, children }: { tone: "info" | "neutral" | "warning"; icon?: React.ReactNode; title?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Callout tone={tone} icon={icon} className="lesson-aside my-5 px-4 py-3 text-body">
      {title && <p className="font-medium">{title}</p>}
      {children}
    </Callout>
  )
}

/** An aside worth knowing: an analogy, background, "why it is so". */
export function Note(props: { title?: React.ReactNode; children: React.ReactNode }) {
  return <Aside tone="info" {...props} />
}

/** Practical advice: rules of thumb, typical values. */
export function Tip(props: { title?: React.ReactNode; children: React.ReactNode }) {
  return <Aside tone="neutral" icon={<Lightbulb />} {...props} />
}

/** A common mistake or a safety matter. */
export function Warn(props: { title?: React.ReactNode; children: React.ReactNode }) {
  return <Aside tone="warning" {...props} />
}

/** A static picture (a schematic, a flow map, a plot) with a caption. */
export function Figure({ caption, children }: { caption?: React.ReactNode; children: React.ReactNode }) {
  return (
    <figure className="not-prose my-6">
      <div className="overflow-x-auto rounded-lg border bg-sunken px-4 py-4">{children}</div>
      {caption && <figcaption className="mt-2 text-center text-caption text-muted-foreground">{caption}</figcaption>}
    </figure>
  )
}

/** Sections register here so a page can list them ("本页内容", see toc.tsx). */
export const TocContext = React.createContext<{ register: (id: string, text: string) => () => void } | null>(null)

/** A page that links to its sections by fixed ids (/reference#latency) maps a heading's text to its id here. */
export const HeadingIdContext = React.createContext<(text: string) => string | undefined>(() => undefined)

function textOf(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return ""
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(textOf).join("")
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return textOf(node.props.children)
  return ""
}

function H2({ children, ...props }: React.ComponentProps<"h2">) {
  const text = textOf(children)
  const id = React.useContext(HeadingIdContext)(text) ?? text.replace(/\s+/g, "-")
  const toc = React.useContext(TocContext)
  React.useEffect(() => toc?.register(id, text), [toc, id, text])
  return (
    <h2 id={id} {...props}>
      {children}
    </h2>
  )
}

function Anchor({ href = "", children, ...props }: React.ComponentProps<"a">) {
  // lessons link to each other as /learn/…; an English lesson's links stay in English
  const to = useLocalePath()
  if (href.startsWith("/")) return <Link to={to(href)}>{children}</Link>
  const external = /^https?:/.test(href)
  return (
    <a href={href} {...(external ? { target: "_blank", rel: "noreferrer" } : {})} {...props}>
      {children}
    </a>
  )
}

/** The kit's MDX components. A course's own come on top (defineCourse `mdx`): useMdxComponents() merges them. */
export const mdxComponents: MDXComponents = {
  h2: H2,
  a: Anchor,
  table: (props) => (
    <div className="table-wrap">
      <table {...props} />
    </div>
  ),
  Note,
  Tip,
  Warn,
  Figure,
  Quiz,
}
