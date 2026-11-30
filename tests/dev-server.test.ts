/**
 * The local account service as courses run it (`npm run dev:account` → `jim-learn-account vite`): it starts, hands
 * the command its address in VITE_ACCOUNT_BASE, stops with it, and a second one on the same port reuses the first.
 */
import { spawn } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it } from "vitest"

const SERVER = fileURLToPath(new URL("../account/dev/server.ts", import.meta.url))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "jim-learn-dev-"))
const running: ReturnType<typeof spawn>[] = []

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo
      s.close(() => resolve(port))
    })
  })
}

/** Runs jim-learn-account with these arguments; resolves with its exit code and everything it printed. */
function run(args: string[], env: Record<string, string>) {
  const child = spawn(process.execPath, [SERVER, ...args], {
    env: { ...process.env, ...env, NODE_NO_WARNINGS: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  })
  running.push(child)
  let out = ""
  child.stdout.on("data", (d) => (out += d))
  child.stderr.on("data", (d) => (out += d))
  const done = new Promise<{ code: number | null; out: string }>((resolve) => child.on("exit", (code) => resolve({ code, out })))
  return { child, done, output: () => out }
}

/** A command that asks the account center for its home page and prints what it got. */
const probe = [
  process.execPath,
  "-e",
  "const b = process.env.VITE_ACCOUNT_BASE; fetch(b + '/').then(r => console.log('probe', b, r.status))",
]

afterEach(() => {
  while (running.length > 0) running.pop()?.kill("SIGKILL")
})

describe("jim-learn-account", () => {
  it("runs a command against the local account center and stops with it", async () => {
    const port = await freePort()
    const { done } = run(probe, { PORT: String(port), DB_FILE: path.join(tmp, "a.sqlite") })
    const { code, out } = await done
    expect(out).toContain(`probe http://127.0.0.1:${port} 200`)
    expect(code).toBe(0)
    // stopped: nothing listens there any more
    await expect(fetch(`http://127.0.0.1:${port}/`)).rejects.toThrow()
  })

  it("reuses a local account service already on the port, and refuses a port held by something else", async () => {
    const port = await freePort()
    const standalone = run([], { PORT: String(port), DB_FILE: path.join(tmp, "b.sqlite") })
    await expect.poll(() => standalone.output(), { timeout: 5000 }).toContain("account center on")

    const second = await run(probe, { PORT: String(port), DB_FILE: path.join(tmp, "c.sqlite") }).done
    expect(second.out).toContain("using the local account service already running")
    expect(second.out).toContain(`probe http://127.0.0.1:${port} 200`)
    expect(second.code).toBe(0)
    // the first one is still serving
    expect((await fetch(`http://127.0.0.1:${port}/`)).headers.get("x-jim-learn-account")).toBe("dev")

    const blocker = net.createServer().listen(0, "127.0.0.1")
    await new Promise((r) => blocker.once("listening", r))
    const taken = (blocker.address() as net.AddressInfo).port
    const refused = await run(probe, { PORT: String(taken), DB_FILE: path.join(tmp, "d.sqlite") }).done
    blocker.close()
    expect(refused.code).toBe(1)
    expect(refused.out).toContain(`port ${taken} is taken`)
  })
})
