import * as React from "react"
import { Tex } from "../lab/Tex.tsx"

/*
 * A passage picked from the page (or from an answer), shown again: above the input, in the question it was asked
 * with, in a note. It is kept as plain text with its formulas as TeX between dollar signs (page.ts), which is
 * what the model reads; a reader can't be expected to read `\frac{V}{R}`, so the formulas are set again here.
 *
 * Only the formulas are interpreted. The rest is the page's own words, shown as they are: running them through
 * markdown would turn a stray `*` or `_` in a sentence into emphasis.
 */
const FORMULA = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g

export function Passage({ text }: { text: string }) {
  const parts = React.useMemo(() => text.split(FORMULA), [text])
  return (
    <>
      {parts.map((part, i) =>
        // split() with one capturing group: the odd entries are the formulas
        i % 2 === 0 ? part : <Tex key={i}>{part.startsWith("$$") ? part.slice(2, -2).trim() : part.slice(1, -1).trim()}</Tex>,
      )}
    </>
  )
}
