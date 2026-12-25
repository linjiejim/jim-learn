import * as React from "react"
import { createNotes, type NotesStore } from "./notes.ts"
import type { Quote, TutorOptions } from "./types.ts"

/*
 * The tutor's desk: whether the panel is open and on which tab, the passages waiting above the input, a
 * question on its way in, and what the page and the panel tell each other about notes (where each one is on the
 * page, which one to show). It is the one thing the page (the shell's entry, the selection bar, the highlights,
 * a widget's "ask about this") and the panel share, so it lives outside React and outside the panel's chunk:
 * asking and marking work before the panel has loaded.
 */

/** A question sent from the page: the panel takes it and sends it. */
export interface Ask {
  id: number
  text: string
  quotes: Quote[]
  /** Think hard about it, or don't, whatever the reader's switch says. */
  think?: boolean
}

export type TutorTab = "chat" | "notes"

export interface DeskState {
  open: boolean
  tab: TutorTab
  /** Passages the reader picked, shown above the input until sent or removed. */
  quotes: Quote[]
  ask: Ask | null
  /** Bumped whenever the input should take the cursor (the panel opened, a passage was added). */
  focus: number
  /**
   * Where each of the page's notes is, as the page found them: its place in reading order, or null when its
   * words are no longer there. Notes of other pages aren't in it.
   */
  marks: Record<string, number | null>
  /** The panel asks the page to show a note (scroll to it, light it up). `n` makes a repeat a new request. */
  reveal: { id: string; n: number } | null
  /** The page asks the panel to show a note (its highlight was clicked). */
  shown: { id: string; n: number } | null
}

/** A question may carry this many passages; a passage this many characters. */
export const MAX_QUOTES = 5
export const QUOTE_MIN = 2
export const QUOTE_MAX = 1000

export interface TutorDesk {
  options: TutorOptions
  notes: NotesStore
  useDesk(): DeskState
  getState(): DeskState
  /** For a caller that may have no desk (the shell of a course without a tutor) and so can't call the hook. */
  subscribe(listener: () => void): () => void
  open(): void
  /** Open again what was open when the reader left. Not the reader opening it, so it isn't counted as that. */
  reopen(): void
  /** The reader has opened the panel since this was last called (the panel counts it, counts.ts). */
  takeOpened(): boolean
  close(): void
  toggle(): void
  setTab(tab: TutorTab): void
  /** Put a passage above the input and open the panel. False when there are already MAX_QUOTES. */
  quote(quote: Quote): boolean
  removeQuote(id: string): void
  clearQuotes(): void
  /**
   * Ask right away: opens the panel, which sends it. `think` settles 深入思考 for this question (a widget that knows
   * its question is a small one, or one worth the wait); left out, it goes by the reader's switch.
   */
  ask(text: string, quotes?: Quote[], opts?: { think?: boolean }): void
  /** The panel takes the question waiting, once. */
  takeAsk(): Ask | null
  /** The page: where the notes are now. */
  setMarks(marks: Record<string, number | null>): void
  /** The panel: show this note on the page. */
  reveal(id: string): void
  /** The page: show this note in the panel (opens it on 笔记). */
  showNote(id: string): void
  /** Was the panel open when the reader left? (docked layouts reopen it; the sheet on a phone never does) */
  wasOpen(): boolean
}

export function createTutorDesk(options: TutorOptions, storageKey: string): TutorDesk {
  const key = `${storageKey}:tutor-open`
  let state: DeskState = { open: false, tab: "chat", quotes: [], ask: null, focus: 0, marks: {}, reveal: null, shown: null }
  let serial = 0
  let opened = false
  const listeners = new Set<() => void>()
  const set = (next: Partial<DeskState>) => {
    state = { ...state, ...next }
    listeners.forEach((l) => l())
  }
  const remember = (open: boolean) => {
    try {
      if (open) localStorage.setItem(key, "1")
      else localStorage.removeItem(key)
    } catch {
      /* private mode: for this visit */
    }
  }
  const show = (more: Partial<DeskState> = {}) => {
    if (!state.open) opened = true
    remember(true)
    set({ open: true, focus: state.focus + 1, ...more })
  }
  const subscribe = (l: () => void) => {
    listeners.add(l)
    return () => void listeners.delete(l)
  }
  return {
    options,
    notes: createNotes(storageKey),
    subscribe,
    useDesk: () => React.useSyncExternalStore(subscribe, () => state, () => state),
    getState: () => state,
    open: () => show(),
    reopen: () => set({ open: true, focus: state.focus + 1 }),
    takeOpened() {
      const was = opened
      opened = false
      return was
    },
    close: () => {
      remember(false)
      set({ open: false })
    },
    toggle() {
      if (state.open) this.close()
      else show()
    },
    setTab: (tab) => set({ tab }),
    quote(quote) {
      if (state.quotes.length >= MAX_QUOTES) {
        show({ tab: "chat" })
        return false
      }
      show({ tab: "chat", quotes: [...state.quotes, quote] })
      return true
    },
    removeQuote: (id) => set({ quotes: state.quotes.filter((q) => q.id !== id) }),
    clearQuotes: () => set({ quotes: [] }),
    ask: (text, quotes = [], opts = {}) => show({ tab: "chat", ask: { id: ++serial, text, quotes, think: opts.think } }),
    takeAsk() {
      const ask = state.ask
      if (ask) set({ ask: null })
      return ask
    },
    setMarks(marks) {
      const was = state.marks
      const ids = Object.keys(marks)
      if (ids.length === Object.keys(was).length && ids.every((id) => was[id] === marks[id])) return
      set({ marks })
    },
    reveal: (id) => set({ reveal: { id, n: ++serial } }),
    showNote: (id) => show({ tab: "notes", shown: { id, n: ++serial } }),
    wasOpen() {
      try {
        return localStorage.getItem(key) === "1"
      } catch {
        return false
      }
    },
  }
}
