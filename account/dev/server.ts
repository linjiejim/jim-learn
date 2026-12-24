#!/usr/bin/env node
/**
 * Zero-dependency local account service (Node 22.18+): the same handleRequest as the Cloudflare Worker, backed by
 * Node's built-in SQLite (node:sqlite) with the D1 migrations in account/migrations/. No Cloudflare account needed.
 *
 *   jim-learn-account              the local account center on http://127.0.0.1:8787, until Ctrl-C
 *   jim-learn-account vite         the same, plus `vite` with VITE_ACCOUNT_BASE pointing at it; stops with it
 *
 * Every course's `npm run dev:account` is the second form, so `npm run dev` stays purely local. When the port is
 * already taken by another local account service (a second course in dev:account), that one is reused: like the
 * real account center, one local account works across every course.
 *
 * In this repository: `npm run dev:account`. Optional env vars:
 *   PORT=8787
 *   DB_FILE=.account.sqlite                                                    # default: in the current directory
 *   APPS='{"ohmwork":{"name":"Ohmwork","origins":["http://localhost:5273"]}}'   # site registry (JSON)
 *   TUTOR_KEY=…  TUTOR_BASE_URL=…  TUTOR_MODEL=…  TUTOR_DAILY=10             # the tutor's trial (account/src/tutor.ts); off without TUTOR_KEY
 *
 * Without APPS every course in courses.ts is registered with its dev origins (localhost only).
 */
import { spawn, type ChildProcess } from "node:child_process"
import http from "node:http"
import path from "node:path"
import { accountApps } from "../../courses.ts"
import { handleRequest } from "../src/app.ts"
import type { Env } from "../src/types.ts"
import { createSqliteD1 } from "./sqlite-d1.ts"

/** Sent with every response, so a second dev:account can tell this service from something else on the port. */
const MARKER = "x-jim-learn-account"

const port = Number(process.env.PORT || 8787)
const base = `http://127.0.0.1:${port}`
const command = process.argv.slice(2)

function log(message: string) {
  console.log(`[account] ${message}`)
}

/** Starts the service; resolves false when the port is taken. */
function startService(): Promise<{ stop(): Promise<void> } | false> {
  const dbFile = path.resolve(process.env.DB_FILE || ".account.sqlite")
  const { db: DB, close: closeDb } = createSqliteD1(dbFile)
  const env: Env = {
    DB,
    APPS: process.env.APPS || accountApps(undefined, "devOrigins"),
    TUTOR_KEY: process.env.TUTOR_KEY,
    TUTOR_BASE_URL: process.env.TUTOR_BASE_URL,
    TUTOR_MODEL: process.env.TUTOR_MODEL,
    TUTOR_DAILY: process.env.TUTOR_DAILY,
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader(MARKER, "dev")
    try {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined
      // keep the host the browser used: the account center compares form Origins against it
      const fullUrl = new URL(req.url || "/", `http://${req.headers.host || `127.0.0.1:${port}`}`)
      const headers = new Headers()
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) v.forEach((item) => headers.append(k, item))
        else if (v !== undefined) headers.set(k, v)
      }
      const request = new Request(fullUrl, {
        method: req.method,
        headers,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
      })

      const response = await handleRequest(request, env)
      res.statusCode = response.status
      const cookies = response.headers.getSetCookie()
      response.headers.forEach((value, key) => {
        if (key.toLowerCase() !== "set-cookie") res.setHeader(key, value)
      })
      if (cookies.length > 0) res.setHeader("Set-Cookie", cookies)
      // written as it arrives: the tutor's trial streams its answer
      if (response.body) for await (const chunk of response.body) res.write(chunk)
      res.end()
    } catch (err) {
      console.error("[account]", err)
      res.statusCode = 500
      res.setHeader("Content-Type", "application/json")
      res.end(JSON.stringify({ error: "Internal Server Error" }))
    }
  })

  return new Promise((resolve, reject) => {
    server.once("error", (err: NodeJS.ErrnoException) => {
      closeDb()
      if (err.code === "EADDRINUSE") resolve(false)
      else reject(err)
    })
    server.listen(port, "127.0.0.1", () => {
      log(`account center on ${base} (sqlite: ${dbFile})`)
      if (!process.env.APPS) log(`apps: ${Object.keys(env.APPS as object).join(", ")} (set APPS to override)`)
      resolve({
        stop: () =>
          new Promise<void>((done) => {
            server.closeAllConnections()
            server.close(() => {
              closeDb()
              done()
            })
          }),
      })
    })
  })
}

/** Whether what holds the port is a local account service. */
async function isAccountServiceUp(): Promise<boolean> {
  try {
    const res = await fetch(`${base}/`, { signal: AbortSignal.timeout(2000) })
    return res.headers.get(MARKER) === "dev"
  } catch {
    return false
  }
}

async function main() {
  const service = await startService()
  if (!service) {
    if (command.length > 0 && (await isAccountServiceUp())) {
      log(`using the local account service already running on ${base}`)
    } else {
      console.error(`[account] port ${port} is taken by something else; set PORT to use another one`)
      process.exit(1)
    }
  }

  if (command.length === 0) {
    // standalone: run until stopped
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      process.on(signal, () => {
        void (service ? service.stop() : Promise.resolve()).then(() => process.exit(0))
      })
    }
    return
  }

  log(`starting \`${command.join(" ")}\` with VITE_ACCOUNT_BASE=${base}`)
  const child: ChildProcess = spawn(command[0]!, command.slice(1), {
    stdio: "inherit",
    env: { ...process.env, VITE_ACCOUNT_BASE: base },
    shell: process.platform === "win32",
  })
  const finish = (code: number) => {
    void (service ? service.stop() : Promise.resolve()).then(() => process.exit(code))
  }
  child.on("exit", (code, signal) => finish(code ?? (signal ? 1 : 0)))
  child.on("error", (err) => {
    console.error(`[account] could not start \`${command[0]}\`: ${err.message}`)
    finish(1)
  })
  // Ctrl-C reaches the child too (same process group); a plain kill reaches only us, so pass it on.
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      if (child.exitCode === null) child.kill(signal)
    })
  }
}

await main()
