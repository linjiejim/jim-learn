import type { Locale } from "./locale.ts"

/*
 * A course's glossary: every term it uses, a sentence or two each, with the lesson that teaches it. The data is
 * the course's (src/site/glossary-data.ts); the page (<GlossaryPage>) and the ⌘K terms are the kit's.
 * Plain TypeScript: the build reads it too.
 */
export interface GlossaryEntry {
  term: string
  /** English name or what the abbreviation stands for. */
  en?: string
  /** One or two plain sentences. */
  text: string
  /** The same in English. Missing while the course has no English: the Chinese shows. */
  textEn?: string
  /** Lesson key ("basics/ohms-law") where it is taught. */
  lesson?: string
}

/**
 * An entry's words in a language. In English the English name leads and the Chinese term (or the
 * abbreviation) sits beside it; in Chinese it is the other way round.
 */
export function glossaryText(entry: GlossaryEntry, locale: Locale): { term: string; alt?: string; text: string } {
  if (locale === "en") return { term: entry.en ?? entry.term, alt: entry.en ? entry.term : undefined, text: entry.textEn ?? entry.text }
  return { term: entry.term, alt: entry.en, text: entry.text }
}
