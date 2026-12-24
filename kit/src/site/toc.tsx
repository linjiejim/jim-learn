import * as React from "react"
import { ListTree } from "lucide-react"
import { Button } from "../ui/button.tsx"
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover.tsx"
import { cn } from "../lib/utils.ts"
import { useKitText } from "../course.tsx"
import type { TocContext } from "../mdx.tsx"

/*
 * "本页内容": the ## sections of a long page. Beside it on wide screens (TocAside), behind one quiet button on
 * narrower ones (TocButton). A page provides `api` through TocContext; every ## heading in its MDX registers
 * itself (mdx.tsx H2). Lesson pages and a course's reference page share it.
 */
export type TocItem = { id: string; text: string }

export function useToc() {
  const [toc, setToc] = React.useState<TocItem[]>([])
  const api = React.useMemo<React.ContextType<typeof TocContext>>(
    () => ({
      register: (id: string, text: string) => {
        setToc((items) => (items.some((i) => i.id === id) ? items : [...items, { id, text }]))
        return () => setToc((items) => items.filter((i) => i.id !== id))
      },
    }),
    [],
  )
  return { toc, api }
}

/** The sections as jump links. */
export function TocList({ items, onPick }: { items: TocItem[]; onPick?: () => void }) {
  return (
    <ul className="flex flex-col gap-0.5 border-l">
      {items.map((item) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            onClick={(e) => {
              e.preventDefault()
              onPick?.()
              document.getElementById(item.id)?.scrollIntoView({ behavior: "smooth", block: "start" })
            }}
            className={cn("-ml-px block border-l border-transparent py-1 pl-3 text-small text-muted-foreground", "transition-colors duration-(--duration-fast) hover:border-input hover:text-foreground")}
          >
            {item.text}
          </a>
        </li>
      ))}
    </ul>
  )
}

/** The column beside the text, from xl up. Put it after the page, inside a centred flex row. */
export function TocAside({ toc }: { toc: TocItem[] }) {
  const t = useKitText()
  if (toc.length <= 1) return null
  return (
    // group-data-[tutor=docked]: a panel docked beside the page takes this column's room, and the button form below shows instead
    <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 overflow-y-auto px-4 pt-24 xl:block group-data-[tutor=docked]/tutor:hidden!">
      <div className="mb-2 text-caption font-medium text-faint-foreground">{t.lesson.contents}</div>
      <TocList items={toc} />
    </aside>
  )
}

/** Narrower than xl there is no contents column: the same list behind one quiet button, at the end of the page's meta row. */
export function TocButton({ toc, className }: { toc: TocItem[]; className?: string }) {
  const t = useKitText()
  const [open, setOpen] = React.useState(false)
  const picked = React.useRef(false)
  if (toc.length <= 1) return null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className={cn("-mr-2.5 ml-auto text-muted-foreground xl:hidden group-data-[tutor=docked]/tutor:inline-flex!", className)}>
          <ListTree />
          {t.lesson.contents}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={12}
        className="w-64 p-2 pl-3"
        // after a pick, focus going back to the button would scroll the page back up to it
        onCloseAutoFocus={(e) => {
          if (picked.current) e.preventDefault()
          picked.current = false
        }}
      >
        <TocList
          items={toc}
          onPick={() => {
            picked.current = true
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
