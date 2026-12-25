import type { D1DatabaseLike } from "./types.ts"

/*
 * How much the courses' tutor is used, as counts: never what was asked or answered.
 *
 * - tutor_daily: per day, course and event, how many times and by how many people. Nothing in it is about anyone.
 * - tutor_readers: per account and course, on how many days and how often the trial was asked. It answers "how
 *   many readers asked" and "how many came back another day"; it goes when the account goes.
 *
 * The trial is counted here because it passes through here (tutor.ts). Opening the panel, and asking with a key
 * of the reader's own (which goes from the browser straight to the model's service), are reported by the page:
 *
 *   POST /v1/tutor/events  { event: "open" | "own", first: boolean }
 *
 * without signing in and without anything that says who: the course is the page's origin, and `first` is the
 * browser saying it hasn't sent this event yet today. Such a count can be inflated by whoever cares to; it is
 * for deciding what to build, nothing is granted or billed by it.
 */

/** What a page may report. */
export type PageEvent = "open" | "own"
export type TutorEvent = PageEvent | "trial" | "trial_failed"

export const isPageEvent = (raw: unknown): raw is PageEvent => raw === "open" || raw === "own"

const COUNT = `INSERT INTO tutor_daily (day, app, event, times, people) VALUES (?, ?, ?, 1, ?)
  ON CONFLICT(day, app, event) DO UPDATE SET times = times + 1, people = people + excluded.people`

/** One more of `event` today; `first` adds a person too. */
export async function countEvent(db: D1DatabaseLike, day: string, app: string, event: TutorEvent, first: boolean): Promise<void> {
  await db.prepare(COUNT).bind(day, app, event, first ? 1 : 0).run()
}

/** One more question answered on the trial, by this account. */
export async function countTrial(db: D1DatabaseLike, day: string, app: string, userId: string): Promise<void> {
  await db.batch([
    // before the reader's own row is brought up to today: until then it says whether this is their first today
    db
      .prepare(
        `INSERT INTO tutor_daily (day, app, event, times, people)
         VALUES (?, ?, 'trial', 1, (SELECT COUNT(*) = 0 FROM tutor_readers WHERE user_id = ? AND app = ? AND last_day = ?))
         ON CONFLICT(day, app, event) DO UPDATE SET times = times + 1, people = people + excluded.people`,
      )
      .bind(day, app, userId, app, day),
    db
      .prepare(
        `INSERT INTO tutor_readers (user_id, app, first_day, last_day, days, questions) VALUES (?, ?, ?, ?, 1, 1)
         ON CONFLICT(user_id, app) DO UPDATE SET
           days = days + (last_day <> excluded.last_day), last_day = excluded.last_day, questions = questions + 1`,
      )
      .bind(userId, app, day, day),
  ])
}
