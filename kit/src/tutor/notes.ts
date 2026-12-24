import * as React from "react"
import { DEFAULT_LOCALE, type Locale } from "../locale.ts"
import type { Section } from "./types.ts"

/*
 * Notes: passages the reader marked while reading, each with an optional remark, to come back to or to ask the
 * tutor about later, one by one or all at once. Kept in localStorage beside the course's progress (they are a
 * few hundred bytes each, and the page needs them the moment it draws: highlights are part of the page, the
 * tutor's panel may never be opened).
 *
 * A note remembers its words and about 40 characters either side, never a place in the DOM: page.ts finds the
 * words again on every visit, and a note whose words are gone is kept and marked, not dropped.
 */

export interface Note {
  id: string
  /** The page it was made on: the site path, without language. */
  path: string
  /** That page's name, for a list of notes from several pages. */
  title: string
  /** The language the page was in: its words are only there in that language. Chinese when left out. */
  locale?: Locale
  text: string
  prefix: string
  suffix: string
  section?: Section
  /** What the reader wrote about it. */
  remark?: string
  /** When it was put to the tutor (alone or with others). Unset: still waiting. */
  asked?: number
  at: number
}

/** Notes kept; past it the oldest go. */
export const MAX_NOTES = 500
/** Asked together, at most this many at once: more makes for an answer too long to be read. */
export const BATCH_MAX = 8

export interface NotesStore {
  all(): Note[]
  /** A page's notes in a language, oldest first. */
  on(path: string, locale?: Locale): Note[]
  add(note: Omit<Note, "id" | "at">): Note
  update(id: string, patch: Partial<Pick<Note, "remark" | "asked">>): void
  remove(id: string): void
  subscribe(listener: () => void): () => void
  useNotes(): Note[]
}

/** The language a note was made in. */
export const noteLocale = (note: Pick<Note, "locale">): Locale => note.locale ?? DEFAULT_LOCALE

function valid(note: unknown): note is Note {
  const n = note as Partial<Note> | null
  return !!n && typeof n.id === "string" && typeof n.path === "string" && typeof n.text === "string" && typeof n.prefix === "string" && typeof n.suffix === "string" && typeof n.at === "number"
}

export function createNotes(storageKey: string): NotesStore {
  const key = `${storageKey}:tutor-notes`
  const read = (): Note[] => {
    try {
      const kept = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown
      return Array.isArray(kept) ? kept.filter(valid) : []
    } catch {
      return []
    }
  }
  let notes: Note[] | null = null
  const listeners = new Set<() => void>()
  const get = () => (notes ??= read())
  const set = (next: Note[]) => {
    notes = next.slice(-MAX_NOTES)
    try {
      localStorage.setItem(key, JSON.stringify(notes))
    } catch {
      /* private mode or a full disk: for this visit */
    }
    listeners.forEach((l) => l())
  }
  // another tab changed them
  let watching = false
  const watch = () => {
    if (watching || typeof window === "undefined") return
    watching = true
    window.addEventListener("storage", (e) => {
      if (e.key !== key) return
      notes = null
      listeners.forEach((l) => l())
    })
  }
  const subscribe = (listener: () => void) => {
    watch()
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }
  let made = 0
  return {
    all: get,
    on: (path, locale = DEFAULT_LOCALE) => get().filter((n) => n.path === path && noteLocale(n) === locale),
    add(note) {
      const full: Note = { ...note, id: `n${Date.now().toString(36)}${(++made).toString(36)}`, at: Date.now() }
      set([...get(), full])
      return full
    },
    update: (id, patch) => set(get().map((n) => (n.id === id ? { ...n, ...patch } : n))),
    remove: (id) => set(get().filter((n) => n.id !== id)),
    subscribe,
    useNotes: () => React.useSyncExternalStore(subscribe, get, get),
  }
}

/** A page's notes as markdown, in the order given: for the clipboard. */
export function notesMarkdown(title: string, notes: Note[]): string {
  const lines = [`# ${title}`, ""]
  for (const n of notes) {
    lines.push(...n.text.split("\n").map((l) => `> ${l}`))
    if (n.remark) lines.push("", n.remark)
    lines.push("")
  }
  return lines.join("\n").trimEnd() + "\n"
}
