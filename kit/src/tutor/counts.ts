import type { Course } from "../course.tsx"

/*
 * How much the tutor is used, told to the account center as bare counts: "opened" and "asked with a key of the
 * reader's own", which nobody but this browser knows of. What is sent is the event's name and whether this
 * browser sends it for the first time today; not the page, the question, the reader or anything to tell one
 * browser from another (account/src/tutor-stats.ts). The trial isn't reported here: the account center counts
 * it itself, since those questions go through it.
 *
 * A course without an account center sends nothing. A count that can't be delivered is dropped: the tutor never
 * waits for it and never shows that it failed.
 */

export type TutorCount = "open" | "own"

/** The day each event was last counted, by storage key. Where nothing can be stored it is held as long as the page lasts. */
const held = new Map<string, string>()
const lastDay = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key) ?? held.get(key) ?? null
    } catch {
      return held.get(key) ?? null
    }
  },
  set(key: string, day: string) {
    try {
      localStorage.setItem(key, day)
    } catch {
      held.set(key, day)
    }
  },
}

/** The date in Beijing, the account center's day. */
const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10)

export async function countTutor(course: Course, event: TutorCount, fetcher: typeof fetch = fetch): Promise<void> {
  if (!course.account.isSyncEnabled()) return
  const key = `${course.site.storageKey}:tutor-counted-${event}`
  const day = today()
  try {
    const res = await fetcher(`${course.account.base()}/v1/tutor/events`, {
      method: "POST",
      // a string body is text/plain: the browser asks no permission first (no preflight)
      body: JSON.stringify({ event, first: lastDay.get(key) !== day }),
      // asking and then leaving the page still counts
      keepalive: true,
      credentials: "omit",
    })
    if (res.ok) lastDay.set(key, day)
  } catch {
    /* offline, or blocked by an extension: nothing to do about it */
  }
}
