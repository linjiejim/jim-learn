import * as React from "react"
import { Quiz } from "../lab/Quiz.tsx"
import { useAppearance } from "../lib/appearance.ts"
import { Dialog, DialogBody, DialogContent, DialogHeader } from "../ui/dialog.tsx"
import { Skeleton } from "../ui/skeleton.tsx"
import { useTutorText } from "./words.ts"
import { Markdown } from "./Markdown.tsx"
import type { TutorBlock } from "./types.ts"

/*
 * The blocks an answer can use beside plain markdown. Each is a fenced code block with a name; what is inside
 * is data, and the drawing is the page's own component. A model can't reach the page through them: a quiz is
 * JSON checked field by field, a diagram ends up as a picture (an <img>, where nothing in it can run).
 */

/** While a block is still arriving. */
function Pending({ label }: { label: string }) {
  return (
    <div className="my-3 rounded-lg border px-4 py-3" aria-busy="true">
      <p className="text-small text-muted-foreground">{label}</p>
      <Skeleton className="mt-2 h-4 w-3/4" />
      <Skeleton className="mt-2 h-4 w-1/2" />
    </div>
  )
}

/** What a block shows when its contents can't be drawn: the contents, as code. */
function AsCode({ code, note }: { code: string; note?: string }) {
  return (
    <div className="my-3">
      {note && <p className="mb-1 text-caption text-muted-foreground">{note}</p>}
      <div className="tutor-code">
        <pre>
          <code>{code}</code>
        </pre>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ quiz

interface QuizData {
  question: string
  options: string[]
  answer: number
  explain?: string
  hints?: string[]
}

/** The quiz in a block, or null when it isn't one (not JSON, a field missing, the answer out of range). */
export function parseQuiz(code: string): QuizData | null {
  let data: unknown
  try {
    data = JSON.parse(code)
  } catch {
    return null
  }
  if (!data || typeof data !== "object") return null
  const { question, options, answer, explain, hints } = data as Record<string, unknown>
  if (typeof question !== "string" || !question.trim()) return null
  if (!Array.isArray(options) || options.length < 2 || options.length > 6 || !options.every((o) => typeof o === "string" && o.trim())) return null
  if (typeof answer !== "number" || !Number.isInteger(answer) || answer < 0 || answer >= options.length) return null
  return {
    question,
    options: options as string[],
    answer,
    explain: typeof explain === "string" ? explain : undefined,
    hints: Array.isArray(hints) && hints.length === options.length && hints.every((h) => typeof h === "string") ? (hints as string[]) : undefined,
  }
}

function QuizBlock({ code, done }: { code: string; done: boolean }) {
  const t = useTutorText()
  const quiz = React.useMemo(() => (done ? parseQuiz(code) : null), [code, done])
  if (!done) return <Pending label={t.quizWriting} />
  if (!quiz) return <AsCode code={code} />
  const line = (text: string) => <Markdown inline text={text} />
  return <Quiz question={line(quiz.question)} options={quiz.options.map(line)} answer={quiz.answer} explain={quiz.explain ? line(quiz.explain) : undefined} hints={quiz.hints?.map((h) => (h ? line(h) : ""))} />
}

export const quizBlock: TutorBlock = {
  describe: {
    zh: '出选择题时用，一个代码块一道题。内容是 JSON：{"question":"题干","options":["选项一","选项二","选项三"],"answer":正确选项的序号（从 0 数起）,"explain":"选对后显示的讲解","hints":["选了这一项时给的提示，正确项留空字符串", …]}。题干和选项里可以写 $公式$，JSON 字符串里的反斜杠要写成两个。出完题不要在代码块外面写答案。',
    en: 'For a multiple-choice question, one per block. The contents are JSON: {"question":"…","options":["…","…","…"],"answer":<index of the right option, from 0>,"explain":"shown once the right option is picked","hints":["a nudge shown when this option is picked, empty for the right one", …]}. $formulas$ work in the question and options; write backslashes in JSON strings twice. Don\'t give the answer outside the block.',
  },
  render: QuizBlock,
}

// ------------------------------------------------------------------ mermaid

interface MermaidApi {
  initialize(config: Record<string, unknown>): void
  parse(text: string, options?: { suppressErrors?: boolean }): Promise<unknown>
  render(id: string, text: string): Promise<{ svg: string }>
}

let diagrams = 0

/**
 * The theme's colours as mermaid can take them. The tokens are oklch, which mermaid's colour maths doesn't
 * read, so each is painted on a canvas and read back as sRGB. Null where there is no canvas (then mermaid's own
 * neutral or dark theme is used).
 */
function themeColours(): Record<string, string> | null {
  try {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) return null
    const style = getComputedStyle(document.documentElement)
    const solid = (name: string) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = style.getPropertyValue(name).trim()
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
      return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`
    }
    return {
      background: solid("--background"),
      primaryColor: solid("--muted"),
      primaryTextColor: solid("--foreground"),
      primaryBorderColor: solid("--input"),
      lineColor: solid("--muted-foreground"),
      secondaryColor: solid("--sunken"),
      tertiaryColor: solid("--background"),
      textColor: solid("--foreground"),
    }
  } catch {
    return null
  }
}

/**
 * A diagram, drawn by mermaid and shown as a picture. As an <img> the SVG is inert: no script in it runs and
 * nothing in it is fetched, whatever the model wrote. HTML labels are off for the same reason (an image can't
 * hold them reliably), and the fonts are the system's, which is what an image can use.
 *
 * In the panel the whole diagram shows, shrunk to the column when it is wider. A click opens it large (one and
 * a half times its drawn size, scrolling when that is more than the window holds).
 */
function MermaidBlock({ code, done, load }: { code: string; done: boolean; load: () => Promise<unknown> }) {
  const t = useTutorText()
  const { resolved } = useAppearance()
  const [picture, setPicture] = React.useState<{ src: string; width: number } | "failed" | null>(null)
  React.useEffect(() => {
    if (!done) return
    let gone = false
    const id = `tutor-diagram-${++diagrams}`
    void (async () => {
      try {
        const mod = (await load()) as { default?: MermaidApi } & Partial<MermaidApi>
        const mermaid = (mod.default ?? mod) as MermaidApi
        const colours = themeColours()
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          // a diagram that fails is shown as its text here, never as mermaid's own error picture in the page
          suppressErrorRendering: true,
          htmlLabels: false,
          flowchart: { htmlLabels: false },
          fontFamily: "system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif",
          ...(colours ? { theme: "base", themeVariables: { darkMode: resolved === "dark", fontSize: "14px", ...colours } } : { theme: resolved === "dark" ? "dark" : "neutral" }),
        })
        if ((await mermaid.parse(code, { suppressErrors: true })) === false) throw new Error("not a diagram")
        const { svg } = await mermaid.render(id, code)
        if (gone) return
        const width = Number(/viewBox="[\d.\s-]*?\s([\d.]+)\s[\d.]+"/.exec(svg)?.[1] ?? 0)
        setPicture({ src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, width })
      } catch {
        // mermaid draws in a scratch element at the end of the page and can leave it there when it fails
        document.getElementById(id)?.remove()
        document.getElementById(`d${id}`)?.remove()
        if (!gone) setPicture("failed")
      }
    })()
    return () => {
      gone = true
    }
  }, [code, done, load, resolved])
  const [large, setLarge] = React.useState(false)
  if (!done || picture === null) return <Pending label={t.diagramDrawing} />
  if (picture === "failed") return <AsCode code={code} note={t.diagramFailed} />
  return (
    <figure className="my-3 rounded-lg border bg-background">
      <button type="button" aria-label={t.diagramZoom} title={t.diagramZoom} onClick={() => setLarge(true)} className="block w-full cursor-zoom-in rounded-lg p-3">
        <img src={picture.src} alt={code} className="mx-auto block h-auto max-w-full" style={picture.width ? { width: picture.width } : undefined} />
      </button>
      <Dialog open={large} onOpenChange={setLarge}>
        <DialogContent size="lg" className="sm:max-w-[min(96vw,1100px)]">
          <DialogHeader title={t.diagram} />
          <DialogBody className="pb-5">
            <div className="max-h-[75dvh] overflow-auto rounded-lg border bg-background p-4">
              <img src={picture.src} alt={code} className="mx-auto block h-auto max-w-none" style={picture.width ? { width: Math.round(picture.width * 1.5) } : undefined} />
            </div>
          </DialogBody>
        </DialogContent>
      </Dialog>
    </figure>
  )
}

/** The mermaid block for a course that hands over `() => import("mermaid")` (TutorOptions.mermaid). */
export function mermaidBlock(load: () => Promise<unknown>): TutorBlock {
  return {
    describe: {
      zh: "流程、先后顺序、状态变化用图更清楚时用，内容是 mermaid。只用 flowchart、sequenceDiagram、stateDiagram-v2；显示它的栏很窄，流程图用 TD（从上到下），一行不超过三个节点；节点文字用双引号括起来，里面不要再出现双引号和 HTML。能用一两句话说清的不要画图。",
      en: "For a flow, a sequence or a state machine that a picture shows better, written in mermaid. Only flowchart, sequenceDiagram and stateDiagram-v2; the column it shows in is narrow, so lay flowcharts out top to bottom (TD), three nodes a row at most; put node text in double quotes, with no double quotes or HTML inside. Don't draw what a sentence or two says as well.",
    },
    render: (props) => <MermaidBlock {...props} load={load} />,
  }
}
