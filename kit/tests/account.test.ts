// @vitest-environment jsdom
/**
 * The account store loads jim-learn's client core only when it's needed, and never without an account center:
 * a course that hasn't configured one (or signs in its own way, like Turnery) doesn't ship it to every page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createAccountStore, createProgressStore } from "../src/index.ts"
import { KIT_TEXT } from "../src/text.ts"
import { curriculum } from "./fixture.tsx"

const core = vi.hoisted(() => {
  const made: { init: ReturnType<typeof vi.fn>; startLogin: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }[] = []
  const createAccountClient = vi.fn(() => {
    const client = {
      enabled: true,
      getState: () => ({ status: "guest" as const, user: null, syncState: "idle" as const }),
      subscribe: vi.fn(() => () => {}),
      init: vi.fn(async () => {}),
      startLogin: vi.fn(async () => {}),
      syncNow: vi.fn(async () => {}),
      signOut: vi.fn(async () => {}),
      accountCenterUrl: () => "https://account.example/",
      dispose: vi.fn(),
    }
    made.push(client)
    return client
  })
  return { made, createAccountClient, loaded: 0 }
})

vi.mock("../../client/src/index.ts", () => {
  core.loaded++
  return { createAccountClient: core.createAccountClient }
})

function store(base?: string) {
  return createAccountStore({
    base,
    app: "testwork",
    storagePrefix: "testwork",
    progress: createProgressStore({ storageKey: "testwork", curriculum }),
    words: () => KIT_TEXT.zh.account,
  })
}

beforeEach(() => {
  core.made.length = 0
  core.createAccountClient.mockClear()
})

afterEach(() => localStorage.clear())

describe("account store", () => {
  it("without an account center, never loads the client core and every call returns at once", async () => {
    const account = store("")
    await account.initAuth()
    await account.startLogin()
    await account.syncNow()
    await account.signOut()
    expect(core.loaded).toBe(0)
    expect(core.createAccountClient).not.toHaveBeenCalled()
    expect(account.isSyncEnabled()).toBe(false)
  })

  it("with one, loads the client core on first use and makes a single client for calls that overlap", async () => {
    const account = store("https://account.example")
    await Promise.all([account.initAuth(), account.initAuth(), account.startLogin()])
    expect(core.createAccountClient).toHaveBeenCalledTimes(1)
    expect(core.made[0].init).toHaveBeenCalledTimes(2)
    expect(core.made[0].startLogin).toHaveBeenCalledTimes(1)
  })

  it("drops a client that was still loading when a test reset the store, and makes a fresh one next time", async () => {
    const account = store("https://account.example")
    const first = account.initAuth()
    account.resetAuthForTest()
    await expect(first).rejects.toThrow(/reset/)
    expect(core.made[0].dispose).toHaveBeenCalled()
    await account.initAuth()
    expect(core.createAccountClient).toHaveBeenCalledTimes(2)
    expect(core.made[1].init).toHaveBeenCalledTimes(1)
  })
})
