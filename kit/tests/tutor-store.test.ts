/**
 * What the tutor keeps in the browser: the key only ever encrypted, the choice of model, the conversations,
 * and the reader's notes.
 */
import "fake-indexeddb/auto"
import { beforeEach, describe, expect, it } from "vitest"
import { MAX_THREADS, memoryShelf, newId, TutorStore, type TutorThread } from "../src/tutor/store.ts"

const KEY = "sk-test-0123456789abcdef"

const thread = (i: number, scope = "/learn/basics/first"): TutorThread => ({ id: newId(), scope, title: `对话 ${i}`, createdAt: i, updatedAt: i, messages: [{ id: `m${i}`, role: "user", text: "问", at: i }] })

describe("the key", () => {
  it("is kept sealed: nothing on the shelf holds it in the clear", async () => {
    const shelf = memoryShelf()
    const store = await TutorStore.open("testwork", shelf)
    expect(store.keeps).toBe(true)
    await store.choose({ preset: "deepseek" }, KEY)
    const kept = (await shelf.get("settings", "models")) as { models: Record<string, { sealed: { iv: Uint8Array; data: ArrayBuffer }; tail: string }> }
    const entry = kept.models.deepseek
    expect(entry.tail).toBe(KEY.slice(-4))
    expect(new TextDecoder().decode(entry.sealed.data)).not.toContain("sk-test")
    expect(JSON.stringify(kept)).not.toContain(KEY)
    expect(await store.setup()).toEqual({ preset: "deepseek", hasKey: true, tail: KEY.slice(-4) })
    expect((await store.current())?.key).toBe(KEY)
  })

  it("comes back on the next visit, from the same shelf", async () => {
    const shelf = memoryShelf()
    await (await TutorStore.open("testwork", shelf)).choose({ preset: "deepseek", model: "m2" }, KEY)
    const again = await TutorStore.open("testwork", shelf)
    expect(await again.current()).toEqual({ choice: { preset: "deepseek", model: "m2" }, key: KEY })
  })

  it("doesn't open under another course's name", async () => {
    const shelf = memoryShelf()
    await (await TutorStore.open("testwork", shelf)).choose({ preset: "deepseek" }, KEY)
    const other = await TutorStore.open("otherwork", shelf)
    expect((await other.current())?.key).toBeNull()
  })

  it("stays when only the model changes, and goes when forgotten", async () => {
    const store = await TutorStore.open("testwork", memoryShelf())
    await store.choose({ preset: "deepseek" }, KEY)
    await store.choose({ preset: "deepseek", baseUrl: "http://127.0.0.1:8799" })
    expect(await store.current()).toEqual({ choice: { preset: "deepseek", baseUrl: "http://127.0.0.1:8799" }, key: KEY })
    await store.forget()
    expect(await store.setup()).toBeNull()
    expect(await store.current()).toBeNull()
  })

  it("survives a real IndexedDB round trip, the browser's own key included", async () => {
    const first = await TutorStore.open("idbwork")
    expect(first.keeps).toBe(true)
    await first.choose({ preset: "deepseek" }, KEY)
    const second = await TutorStore.open("idbwork")
    expect((await second.current())?.key).toBe(KEY)
  })
})

describe("conversations", () => {
  let store: TutorStore
  beforeEach(async () => {
    store = await TutorStore.open("testwork", memoryShelf())
  })

  it("are listed newest first, a page's own on request", async () => {
    const a = thread(1)
    const b = thread(2, "/learn/waves/sine")
    const c = thread(3)
    for (const t of [a, b, c]) await store.saveThread(t)
    expect((await store.threads()).map((t) => t.title)).toEqual(["对话 3", "对话 2", "对话 1"])
    expect((await store.threads("/learn/basics/first")).map((t) => t.title)).toEqual(["对话 3", "对话 1"])
    expect((await store.latest("/learn/basics/first"))?.id).toBe(c.id)
    expect(await store.latest("/nowhere")).toBeNull()
  })

  it("can be deleted, and the oldest go past the limit", async () => {
    const first = thread(0)
    await store.saveThread(first)
    for (let i = 1; i <= MAX_THREADS; i++) await store.saveThread(thread(i))
    expect(await store.threads()).toHaveLength(MAX_THREADS)
    expect(await store.thread(first.id)).toBeNull()
    const [newest] = await store.threads()
    await store.deleteThread(newest.id)
    expect(await store.thread(newest.id)).toBeNull()
  })

  it("remembers small choices", async () => {
    expect(await store.flag("think")).toBe(false)
    await store.setFlag("think", true)
    expect(await store.flag("think")).toBe(true)
  })
})
