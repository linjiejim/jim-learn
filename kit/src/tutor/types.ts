import type * as React from "react"
import type { Locale, Localized } from "../locale.ts"
import type { TutorText } from "./words.ts"

/*
 * The tutor (助教): a side panel where a reader asks a model about what they are reading, with a model account of
 * their own. A course turns it on with defineCourse `tutor`; everything heavy (the panel, markdown, the model
 * client) is in jim-learn/kit/tutor, which the course imports lazily and hands over as `load`. A course that
 * doesn't take it never resolves those dependencies.
 *
 * This file holds what both sides share: no imports that cost anything.
 */

/** A `## section` of the page. */
export interface Section {
  id: string
  text: string
}

/** A passage the reader picked to ask about. */
export interface Quote {
  id: string
  /** The passage as plain text, formulas as TeX between dollar signs. */
  text: string
  /** About 40 characters either side, to find the passage again after the text around it changes. */
  prefix: string
  suffix: string
  /** Picked from the page being read, or from one of the tutor's answers. */
  from: "page" | "answer"
  /** The page it was picked on: its site path (no language) and name. */
  path?: string
  title?: string
  section?: Section
}

/** What the reader is looking at when they ask. */
export interface PageContext {
  /** The site path, without language. */
  path: string
  title: string
  /** "basics/ohms-law" on a lesson page. */
  lesson?: string
  /** The section on screen. */
  section?: Section
}

/** A question about to be asked, for a course to say whether it is worth thinking hard about (TutorOptions.think). */
export interface Asking {
  /** What the reader has typed so far, or the question a part of the page asks for them. May be empty. */
  text: string
  /** The site path, without language. */
  path: string
  /** "basics/ohms-law" on a lesson page. */
  lesson?: string
  /** The tutor's last answer in this conversation. */
  previous?: string
}

/** Something to ask, offered before a conversation starts. */
export interface Suggestion {
  label: string
  prompt: string
}

/** A fenced block an answer can use, drawn by a component instead of shown as code: ```quiz, ```mermaid. */
export interface TutorBlock {
  /** One or two lines telling the model when to use the block and what goes inside. */
  describe: Localized<string>
  /** `done` turns true once the block's closing fence has arrived: draw a placeholder until then. */
  render: React.ComponentType<{ code: string; done: boolean }>
}

export interface TutorOptions {
  /** `() => import("jim-learn/kit/tutor")`: the panel and all behind it, fetched when the tutor is first opened. */
  load: () => Promise<TutorModule>
  /** What the course teaches, in a few words (「电子电路」/ "electronics"): the tutor's brief names it. */
  subject: Localized<string>
  /** More for the brief: the course's conventions, what to be careful about. */
  brief?: Localized<string>
  /**
   * Where each lesson's source is served: `${import.meta.env.BASE_URL}lesson-source`, with the `lessonSources()`
   * plugin of jim-learn/kit/vite in vite.config.ts writing the files. A question about a lesson takes its source
   * along (formulas as TeX, widgets by name, a quiz with its answer). Without it, and wherever the file can't be
   * had, the text on the page goes.
   */
  sources?: string
  /** `() => import("mermaid")`: answers can then draw flowcharts and sequence diagrams. Fetched when one appears. */
  mermaid?: () => Promise<unknown>
  /** Blocks of the course's own, beside the kit's (quiz, mermaid): a schematic, a plot. Keyed by the fence's name. */
  blocks?: Record<string, TutorBlock>
  /**
   * Questions the model answers noticeably better when it thinks first (Ohmwork: drawing a circuit). While `when`
   * holds for what the reader is about to ask, 深入思考 shows as a switch under the input with `note` beside it, on
   * unless the reader has turned it off for these questions; that choice is kept apart from the one for all the
   * others. `when` runs on every keystroke: a test of the text, not a computation.
   */
  think?: {
    when: (asking: Asking) => boolean
    /** A few words on why it is worth having on. */
    note: Localized<string>
  }
  /** What to offer on a page before a conversation starts. Nothing returned: the kit's own (words.ts). */
  suggest?: (page: PageContext, locale: Locale) => Suggestion[] | undefined
  /** Let the model's address and name be changed in settings: development, a stand-in on localhost. */
  customEndpoint?: boolean
  /** Changes to the tutor's own words (kit/src/tutor/words.ts), per language. */
  text?: Partial<Record<Locale, Partial<TutorText>>>
  /**
   * Offer the trial: a signed-in reader without a key of their own gets a few questions a day on the account
   * center's model key (jim-learn's account/src/tutor.ts). Needs the course's account center (accountBase), and
   * the trial switched on there; where it isn't, readers are simply asked for a key.
   */
  trial?: boolean
}

export interface TutorPanelProps {
  /** What the reader is looking at now. */
  page: PageContext
  /** The panel's own close button (the dock's ✕, the sheet's). */
  onClose: () => void
  /** The panel covers the page (a sheet): following a link in an answer closes it, so the page shows. */
  covering?: boolean
}

/** What `load` resolves to: jim-learn/kit/tutor. */
export interface TutorModule {
  TutorPanel: React.ComponentType<TutorPanelProps>
}
