/*
 * The course hub's content, rendered from courses.ts at build time (vite.config.ts puts it into index.html).
 * Static HTML only: the page has no data to load and nothing to sign in to.
 */
import type { Course } from "../courses.ts"

const STATUS: Record<Course["status"], { label: string; tone: string }> = {
  live: { label: "已上线", tone: "bg-success-subtle text-success" },
  building: { label: "建设中", tone: "bg-warning-subtle text-warning" },
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
}

const host = (url: string) => new URL(url).host

const ARROW =
  '<svg aria-hidden="true" class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>'

/** One card: cover (once live), title with status, what it teaches, one sentence, where it lives. A live course is one big link. */
export function renderCourse(c: Course): string {
  const status = STATUS[c.status]
  const live = c.status === "live"
  // A course being built has no share card yet: an empty panel of the same size keeps the grid even.
  const cover = live
    ? `<img src="/covers/${escapeHtml(c.id)}.png" alt="" width="1200" height="630" loading="lazy"
        class="aspect-[1200/630] w-full border-b bg-sunken object-cover" />`
    : `<div aria-hidden="true" class="aspect-[1200/630] w-full border-b bg-sunken"></div>`
  const body = `
      ${cover}
      <div class="flex flex-1 flex-col gap-1 p-(--space-card)">
        <div class="flex items-center gap-2">
          <h2 class="min-w-0 flex-1 truncate text-heading font-semibold">${escapeHtml(c.name)}</h2>
          <span class="inline-flex h-5 shrink-0 items-center rounded-sm px-1.5 text-caption font-medium ${status.tone}">${status.label}</span>
        </div>
        <p class="text-small text-muted-foreground">${escapeHtml(c.subtitle)} · ${escapeHtml(c.subtitleEn)}</p>
        <p class="mt-2 flex-1 text-body">${escapeHtml(c.summary)}</p>
        <p class="mt-3 flex items-center gap-1 text-small ${live ? "text-foreground" : "text-faint-foreground"}">${
          live ? `${escapeHtml(host(c.url))}${ARROW}` : "上线后从这里进入"
        }</p>
      </div>`
  return live
    ? `<li class="flex"><a href="${escapeHtml(c.url)}" class="flex w-full flex-col overflow-hidden rounded-lg border bg-card transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">${body}
    </a></li>`
    : `<li class="flex"><div class="flex w-full flex-col overflow-hidden rounded-lg border bg-card">${body}
    </div></li>`
}

/** The card grid for every course, in registry order. */
export function renderCourses(courses: readonly Course[]): string {
  return `<ul class="grid gap-(--space-card)" style="grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr))">
    ${courses.map(renderCourse).join("\n    ")}
  </ul>`
}
