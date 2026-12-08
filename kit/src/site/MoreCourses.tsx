import { ArrowUpRight } from "lucide-react"
import { COURSES, type Course } from "../../../courses.ts"
import { Badge } from "../ui/badge.tsx"
import { Section } from "../ui/page.tsx"
import { cn } from "../lib/utils.ts"
import { useCourse, useKitText, useLocale } from "../course.tsx"

/**
 * The other courses in the series, from the registry (courses.ts), at the end of the home page. A live course is a
 * link to its site (its English home on an English page, when it has one); one being built is shown, not linked.
 * The course itself is left out by its account id, so every course can render the same section.
 */
export function MoreCourses({ courses = COURSES, className }: { courses?: readonly Course[]; className?: string }) {
  const { site } = useCourse()
  const locale = useLocale()
  const t = useKitText()
  const others = courses.filter((c) => c.id !== site.accountApp)
  if (others.length === 0) return null
  return (
    <Section title={t.more.title} className={className}>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {others.map((c) => {
          const live = c.status === "live"
          const body = (
            <>
              <div className="flex items-start gap-2">
                {/* the subtitle drops under the name as a whole when the card is narrow, never word by word */}
                <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                  <h3 className={cn("text-heading font-semibold", !live && "text-muted-foreground")}>{c.name}</h3>
                  <span className="whitespace-nowrap text-small text-muted-foreground">{locale === "en" ? c.subtitleEn : c.subtitle}</span>
                </div>
                {live ? <ArrowUpRight aria-hidden className="mt-1 size-4 shrink-0 text-faint-foreground" /> : <Badge className="shrink-0">{t.more.building}</Badge>}
              </div>
              <p className={cn("mt-1.5 text-small", live ? "text-muted-foreground" : "text-faint-foreground")}>{locale === "en" ? c.summaryEn : c.summary}</p>
            </>
          )
          return (
            <li key={c.id} className="flex">
              {live ? (
                <a
                  href={(locale === "en" && c.urlEn) || c.url}
                  className="w-full rounded-lg border p-4 transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent"
                >
                  {body}
                </a>
              ) : (
                <div className="w-full rounded-lg border border-dashed p-4">{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
