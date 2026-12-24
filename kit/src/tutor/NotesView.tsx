import * as React from "react"
import { MessageCircleQuestionMark, Trash2 } from "lucide-react"
import { Badge } from "../ui/badge.tsx"
import { Button, IconButton } from "../ui/button.tsx"
import { CopyButton } from "../ui/copy-button.tsx"
import { cn } from "../lib/utils.ts"
import { useTutorText } from "./words.ts"
import type { TutorDesk } from "./desk.ts"
import { notesMarkdown, type Note } from "./notes.ts"
import { Passage } from "./Passage.tsx"
import type { PageContext } from "./types.ts"

/*
 * 笔记: the passages marked on this page, in reading order. Each shows its words (a click goes back to them on
 * the page), the reader's remark (edited in place), and whether it has been asked. 一起问 puts every one still
 * waiting to the tutor in a single question. A note whose words are no longer on the page stays, at the end,
 * marked 原文已修改.
 */

/** A page's notes in reading order (as the page found them), the ones it couldn't find last, oldest first. */
export function inReadingOrder(notes: Note[], marks: Record<string, number | null>): Note[] {
  const place = (n: Note) => marks[n.id] ?? Number.MAX_SAFE_INTEGER
  return [...notes].sort((a, b) => place(a) - place(b) || a.at - b.at)
}

function NoteCard({ note, missing, shown, busy, desk, onAsk }: { note: Note; missing: boolean; shown: boolean; busy: boolean; desk: TutorDesk; onAsk: () => void }) {
  const t = useTutorText()
  const [remark, setRemark] = React.useState(note.remark ?? "")
  // the remark may be set from the bar on the page while this card is up
  React.useEffect(() => setRemark(note.remark ?? ""), [note.remark])
  const card = React.useRef<HTMLLIElement>(null)
  React.useEffect(() => {
    if (shown) card.current?.scrollIntoView({ block: "nearest" })
  }, [shown])
  const keep = () => {
    const next = remark.trim()
    if (next !== (note.remark ?? "")) desk.notes.update(note.id, { remark: next || undefined })
  }
  return (
    <li ref={card} className={cn("flex flex-col gap-2 rounded-lg border p-3 transition-colors duration-(--duration-fast)", shown && "border-input bg-sunken")}>
      <button
        type="button"
        disabled={missing}
        title={missing ? undefined : t.showInPage}
        onClick={() => desk.reveal(note.id)}
        className="border-l-2 border-input pl-2 text-left text-small text-muted-foreground enabled:hover:text-foreground"
      >
        <span className="line-clamp-3">
          <Passage text={note.text} />
        </span>
      </button>
      <textarea
        rows={1}
        value={remark}
        onChange={(e) => setRemark(e.target.value)}
        onBlur={keep}
        placeholder={t.remarkPlaceholder}
        aria-label={t.remark}
        maxLength={500}
        className="field-sizing-content block w-full resize-none bg-transparent text-body text-foreground outline-none placeholder:text-faint-foreground"
      />
      <div className="-mb-1 -mr-1 flex items-center gap-1">
        {missing && <Badge tone="warning">{t.orphan}</Badge>}
        {note.asked !== undefined && <Badge tone="neutral">{t.asked}</Badge>}
        <span className="flex-1" />
        <Button variant="ghost" size="sm" disabled={busy} onClick={onAsk}>
          <MessageCircleQuestionMark />
          {t.askNote}
        </Button>
        <IconButton label={t.deleteNote} size="icon-sm" className="text-faint-foreground" onClick={() => desk.notes.remove(note.id)}>
          <Trash2 />
        </IconButton>
      </div>
    </li>
  )
}

export function NotesView({ desk, page, notes, busy, onAsk }: { desk: TutorDesk; page: PageContext; /** This page's notes, in reading order. */ notes: Note[]; /** An answer is arriving: asking waits. */ busy: boolean; onAsk: (notes: Note[]) => void }) {
  const t = useTutorText()
  const d = desk.useDesk()
  const waiting = notes.filter((n) => n.asked === undefined)
  if (notes.length === 0) return <p className="text-body text-muted-foreground">{t.notesEmpty}</p>
  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-(--control-sm) items-center gap-1">
        {waiting.length > 1 && (
          <Button variant="primary" size="sm" disabled={busy} onClick={() => onAsk(waiting)}>
            {t.askAll(waiting.length)}
          </Button>
        )}
        <span className="flex-1" />
        <CopyButton iconOnly label={t.copyNotes} value={notesMarkdown(page.title, notes)} className="text-muted-foreground" />
      </div>
      <ul className="flex flex-col gap-2">
        {notes.map((note) => (
          <NoteCard key={note.id} note={note} missing={d.marks[note.id] === null} shown={d.shown?.id === note.id} busy={busy} desk={desk} onAsk={() => onAsk([note])} />
        ))}
      </ul>
    </div>
  )
}
