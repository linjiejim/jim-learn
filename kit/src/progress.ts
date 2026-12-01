import * as React from "react"
import type { Chapter, Curriculum, LessonRef } from "./curriculum.ts"

/*
 * Which lessons the learner has finished. Kept in localStorage on this device under `<storageKey>:done`
 * ({ "basics/ohms-law": <time it was done> }); when signed in, the account store hands it to jim-learn's
 * client, which mirrors changes to the account center and merges across devices without delaying local
 * interaction. Lesson keys are the account's keys as they are.
 */
export type DoneMap = Record<string, number>

export interface Progress {
  isDone(key: string): boolean
  /** Lessons done, of `total`. */
  count: number
  total: number
  /** Lessons whose text is written: what a course being written can offer. */
  written: number
  chapterCount(chapter: Chapter): number
  /** The first unfinished lesson that has its text, in course order; the first lesson when everything is done. */
  next: LessonRef
  started: boolean
}

export interface ProgressStore {
  /** The localStorage key. */
  key: string
  setLessonDone(key: string, done: boolean): void
  readDoneSnapshot(): DoneMap
  /** Replace local progress from the server without re-emitting local change events. */
  replaceProgress(done: DoneMap): void
  /** The learner marked a lesson done (a time) or took it back (null), on this device. */
  onLocalProgressChange(cb: (key: string, value: number | null) => void): () => void
  useProgress(): Progress
}

export function createProgressStore({ storageKey, curriculum, isWritten = () => true }: { storageKey: string; curriculum: Curriculum; isWritten?: (key: string) => boolean }): ProgressStore {
  const KEY = `${storageKey}:done`
  const { LESSONS } = curriculum
  let cache: DoneMap | null = null
  let cacheRaw: string | null = null
  const listeners = new Set<() => void>()
  const changeListeners = new Set<(key: string, value: number | null) => void>()

  function read(): DoneMap {
    let raw: string | null = null
    try {
      raw = localStorage.getItem(KEY)
    } catch {
      return cache ?? {}
    }
    if (cache && raw === cacheRaw) return cache
    cacheRaw = raw
    try {
      const parsed = JSON.parse(raw ?? "{}")
      cache = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as DoneMap) : {}
    } catch {
      cache = {}
    }
    return cache
  }

  function write(next: DoneMap) {
    const serialized = JSON.stringify(next)
    cache = next
    cacheRaw = serialized
    try {
      localStorage.setItem(KEY, serialized)
    } catch {
      // storage full or blocked: progress just lasts for this visit
    }
    listeners.forEach((l) => l())
  }

  function subscribe(cb: () => void) {
    listeners.add(cb)
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY || e.key === null) {
        cache = null
        cacheRaw = null
        cb()
      }
    }
    window.addEventListener("storage", onStorage)
    return () => {
      listeners.delete(cb)
      window.removeEventListener("storage", onStorage)
    }
  }

  return {
    key: KEY,
    setLessonDone(key, done) {
      const next = { ...read() }
      const value = done ? Date.now() : null
      if (value !== null) next[key] = value
      else delete next[key]
      write(next)
      changeListeners.forEach((l) => l(key, value))
    },
    readDoneSnapshot: () => ({ ...read() }),
    replaceProgress: (done) => write({ ...done }),
    onLocalProgressChange(cb) {
      changeListeners.add(cb)
      return () => {
        changeListeners.delete(cb)
      }
    },
    useProgress() {
      const done = React.useSyncExternalStore(subscribe, read, read)
      return React.useMemo(() => {
        const isDone = (key: string) => key in done
        const count = LESSONS.filter((l) => isDone(l.key)).length
        const chapterCount = (chapter: Chapter) => chapter.lessons.filter((l) => isDone(`${chapter.id}/${l.slug}`)).length
        const written = LESSONS.filter((l) => isWritten(l.key))
        const next = written.find((l) => !isDone(l.key)) ?? written[0] ?? LESSONS[0]
        return { isDone, count, total: LESSONS.length, written: written.length, chapterCount, next, started: count > 0 }
      }, [done])
    },
  }
}
