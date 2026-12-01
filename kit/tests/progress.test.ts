// @vitest-environment jsdom
/**
 * Local progress: stored under <storageKey>:done, changes reported for sync, replaced from the server without
 * reporting back, and "continue" skipping lessons not written yet.
 */
import { afterEach, describe, expect, it } from "vitest"
import { renderHook, act, cleanup } from "@testing-library/react"
import { createProgressStore } from "../src/index.ts"
import { curriculum } from "./fixture.tsx"

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe("progress", () => {
  it("keeps what is done under the course's key and reports each change once", () => {
    const store = createProgressStore({ storageKey: "testwork", curriculum })
    const seen: [string, number | null][] = []
    const off = store.onLocalProgressChange((k, v) => seen.push([k, v]))
    store.setLessonDone("basics/first", true)
    store.setLessonDone("basics/first", false)
    store.replaceProgress({ "waves/sine": 1 })
    off()
    expect(seen.map(([k, v]) => [k, v === null ? null : "time"])).toEqual([
      ["basics/first", "time"],
      ["basics/first", null],
    ])
    expect(JSON.parse(localStorage.getItem("testwork:done")!)).toEqual({ "waves/sine": 1 })
  })

  it("continues at the first written lesson not done, and counts only written ones as on offer", () => {
    const store = createProgressStore({ storageKey: "testwork", curriculum, isWritten: (k) => k !== "basics/second" })
    const { result } = renderHook(() => store.useProgress())
    expect(result.current.next.key).toBe("basics/first")
    act(() => store.setLessonDone("basics/first", true))
    expect(result.current.next.key).toBe("waves/sine")
    expect(result.current).toMatchObject({ count: 1, total: 4, written: 3, started: true })
    expect(result.current.chapterCount(curriculum.CHAPTERS[0])).toBe(1)
  })
})
