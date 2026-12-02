import * as React from "react"
import { Check, CircleQuestionMark, X } from "lucide-react"
import { cn } from "../lib/utils.ts"
import { useKitText } from "../course.tsx"

/**
 * A one-question check after a concept. Wrong answers can be retried: a wrong
 * pick shows that option's hint (if any), a right one shows the explanation.
 * The icon plus the words say which it was (colour is never the only signal).
 * The options keep their order across retries, and the group is named by the
 * question, so a screen reader announces it on entering the options.
 */
export function Quiz({
  question,
  options,
  answer,
  explain,
  hints,
  kicker,
}: {
  question: React.ReactNode
  options: React.ReactNode[]
  /** Index of the correct option. */
  answer: number
  /** Why that answer is right. Shown once the learner picks it. */
  explain?: React.ReactNode
  /**
   * One nudge per option, in the same order as `options`, shown when that wrong option is picked.
   * Points at the mistake without giving the answer away. The correct option's entry is left empty.
   */
  hints?: React.ReactNode[]
  /** A small line above the question ("先猜一猜": asked before the explanation, not after). */
  kicker?: React.ReactNode
}) {
  const [picked, setPicked] = React.useState<number | null>(null)
  const name = React.useId()
  const questionId = `${name}-q`
  const { kit } = useKitText()
  const right = picked === answer
  const hint = picked != null && !right ? hints?.[picked] : null
  return (
    <div data-quiz className="not-prose my-6 rounded-lg border text-body">
      <div className="flex items-start gap-2 px-4 pt-3">
        <CircleQuestionMark aria-hidden className="mt-0.5 size-4 shrink-0 text-faint-foreground" />
        <div className="min-w-0 flex-1">
          {kicker && <p className="text-caption text-faint-foreground">{kicker}</p>}
          <p id={questionId} className="font-medium">
            {question}
          </p>
        </div>
      </div>
      <div role="radiogroup" aria-labelledby={questionId} className="flex flex-col gap-1.5 px-4 py-3">
        {options.map((opt, i) => {
          const chosen = picked === i
          const showRight = picked != null && i === answer && right
          const showWrong = chosen && !right
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={chosen}
              name={name}
              onClick={() => setPicked(i)}
              className={cn(
                "flex min-h-(--control-lg) items-center gap-2.5 rounded-md border px-3 py-1.5 text-left",
                "transition-colors duration-(--duration-fast) hover:bg-accent",
                showRight && "border-success bg-success-subtle hover:bg-success-subtle",
                showWrong && "border-destructive bg-destructive-subtle hover:bg-destructive-subtle",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border border-input text-caption font-medium text-muted-foreground [&_svg]:size-3.5",
                  showRight && "border-success bg-success text-background",
                  showWrong && "border-destructive bg-destructive text-background",
                )}
              >
                {showRight ? <Check /> : showWrong ? <X /> : String.fromCharCode(65 + i)}
              </span>
              <span className="min-w-0 flex-1">{opt}</span>
            </button>
          )
        })}
      </div>
      {picked != null && (
        <div aria-live="polite" className="border-t px-4 py-3 text-small">
          <span className={cn("font-medium", right ? "text-success" : "text-destructive")}>{right ? kit.quizRight : kit.quizWrong}</span>
          {right && explain && <span className="text-muted-foreground"> {explain}</span>}
          {hint && <span className="text-muted-foreground"> {hint}</span>}
        </div>
      )}
    </div>
  )
}
