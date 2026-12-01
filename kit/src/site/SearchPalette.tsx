import { BookA } from "lucide-react"
import { CommandGroup, CommandItem, CommandPalette } from "../ui/command-palette.tsx"
import { useCourse, useKitText, useLocale, useLocalePath } from "../course.tsx"
import { glossaryText } from "../glossary.ts"
import type { Locale } from "../locale.ts"
import { useNavigate } from "../router.ts"
import type { NavPage, SearchGroup } from "./Shell.tsx"

/*
 * ⌘K: the lessons, the course's pages, its own groups and the glossary. A chunk of its own (with cmdk), which the
 * shell loads when the reader first opens search, or while the browser is idle; never for a course that brings its
 * own search (Turnery).
 */

export interface SearchPaletteProps {
  pages: NavPage[]
  search?: (locale: Locale) => SearchGroup[]
  glossaryPath?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function SearchPalette({ pages, search, glossaryPath, open, onOpenChange }: SearchPaletteProps) {
  const navigate = useNavigate()
  const locale = useLocale()
  const to = useLocalePath()
  const t = useKitText()
  const course = useCourse()
  const { LESSONS, chapterText, lessonText, lessonPath } = course.curriculum
  return (
    <CommandPalette open={open} onOpenChange={onOpenChange} placeholder={t.search.placeholder} label={t.search.label}>
      <CommandGroup heading={t.search.lessons}>
        {LESSONS.map(({ key, lesson, chapter }) => {
          const words = lessonText(key, lesson, locale)
          const chapterTitle = chapterText(chapter, locale).title
          // both languages' words match, so a Chinese reader typing "ohm" or an English one typing 欧姆 still lands
          const keywords = [...new Set([...(lesson.keywords ?? []), ...(words.keywords ?? []), lesson.title, chapterTitle, words.summary])]
          return (
            <CommandItem
              key={key}
              value={`${words.title} ${key}`}
              icon={<chapter.icon />}
              hint={course.isWritten(key) ? chapterTitle : `${chapterTitle} · ${t.lesson.draft}`}
              keywords={keywords}
              onSelect={() => navigate(to(lessonPath(key)))}
            >
              {words.title}
            </CommandItem>
          )
        })}
      </CommandGroup>
      <CommandGroup heading={t.search.pages}>
        {pages.map((p) => (
          <CommandItem
            key={p.path ?? p.href}
            value={`page ${p.label}`}
            icon={<p.icon />}
            keywords={p.keywords}
            onSelect={() => (p.href !== undefined ? window.open(p.href, "_blank", "noreferrer") : navigate(to(p.path)))}
          >
            {p.label}
          </CommandItem>
        ))}
      </CommandGroup>
      {(search?.(locale) ?? []).map((group) => (
        <CommandGroup key={group.heading} heading={group.heading}>
          {group.items.map((item) => (
            <CommandItem key={item.value} value={item.value} icon={item.icon} hint={item.hint} keywords={item.keywords} onSelect={() => navigate(to(item.to))}>
              {item.label}
            </CommandItem>
          ))}
        </CommandGroup>
      ))}
      {course.glossary.length > 0 && (
        <CommandGroup heading={t.search.terms}>
          {course.glossary.map((g) => {
            const words = glossaryText(g, locale)
            return (
              <CommandItem key={g.term} value={`term ${g.term} ${g.en ?? ""}`} icon={<BookA />} hint={words.alt} keywords={[g.term, ...(g.en ? [g.en] : [])]} onSelect={() => navigate(to(`${glossaryPath ?? "/glossary"}?q=${encodeURIComponent(words.term)}`))}>
                {words.term}
              </CommandItem>
            )
          })}
        </CommandGroup>
      )}
    </CommandPalette>
  )
}
