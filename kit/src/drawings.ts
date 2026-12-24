import type * as React from "react"

/*
 * The drawings on the chapter page's cards (docs/kit.md → 示意图): one file per chapter, src/art/<chapter id>.tsx,
 * whose default export is { <lesson slug>: what goes inside the 320 × 180 canvas }. A chapter's file is fetched when
 * its page opens, so no drawing is in what the first page downloads.
 */

/** A chapter's drawings by lesson slug: SVG content for a 320 × 180 canvas (jim-learn/kit/art has the parts). */
export type ChapterArt = Record<string, React.ReactNode>

export interface Drawings {
  /** The chapters that have a file, by id. */
  chapters: string[]
  has(chapterId: string): boolean
  /** A chapter's drawings if they are already here. */
  get(chapterId: string): ChapterArt | undefined
  /** Fetch a chapter's drawings. Undefined when there is no file, or it can't be fetched (the next call tries again). */
  load(chapterId: string): Promise<ChapterArt | undefined>
}

/** `files`: import.meta.glob("/src/art/*.tsx"), the file's name is the chapter's id. */
export function createDrawings(files: Record<string, () => Promise<{ default: ChapterArt }>> = {}): Drawings {
  const loaders = new Map(Object.entries(files).map(([file, load]) => [file.slice(file.lastIndexOf("/") + 1).replace(/\.tsx$/, ""), load]))
  const here = new Map<string, ChapterArt>()
  return {
    chapters: [...loaders.keys()],
    has: (id) => loaders.has(id),
    get: (id) => here.get(id),
    async load(id) {
      const load = loaders.get(id)
      if (!load || here.has(id)) return here.get(id)
      try {
        here.set(id, (await load()).default)
      } catch {
        // offline, or a deploy replaced the file: the cards show without their drawings
      }
      return here.get(id)
    },
  }
}
