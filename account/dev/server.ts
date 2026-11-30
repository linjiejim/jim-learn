#!/usr/bin/env node
/**
 * Zero-dependency local account service (Node 22.18+): the same handleRequest as the Cloudflare Worker, backed by
 * Node's built-in SQLite (node:sqlite) with the D1 migrations in account/migrations/. No Cloudflare account needed.
 *
 * In this repository: `npm run dev:account`. In a course: `npx jim-learn-account` (the package's bin).
 *
 * Optional env vars:
 *   PORT=8787
 *   DB_FILE=.account.sqlite                                                    # default: in the current directory
 *   APPS='{"ohmwork":{"name":"Ohmwork","origins":["http://localhost:5273"]}}'   # site registry (JSON)
 *
 * Without APPS every course in courses.ts is registered with its dev origins (localhost only).
 */
import http from "node:http"
import path from "node:path"
import { accountApps } from "../../courses.ts"
import { handleRequest } from "../src/app.ts"
import type { Env } from "../src/types.ts"
import { createSqliteD1 } from "./sqlite-d1.ts"

const dbFile = path.resolve(process.env.DB_FILE || ".account.sqlite")
const port = Number(process.env.PORT || 8787)

const { db: DB, close: closeDb } = createSqliteD1(dbFile)

const env: Env = {
  DB,
  APPS: process.env.APPS || accountApps(undefined, "devOrigins"),
}

const server = http.createServer(async (req, res) => {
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
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch (err) {
    console.error("[account]", err)
    res.statusCode = 500
    res.setHeader("Content-Type", "application/json")
    res.end(JSON.stringify({ error: "Internal Server Error" }))
  }
})

server.listen(port, "127.0.0.1", () => {
  console.log(`[account] listening on http://127.0.0.1:${port} (sqlite: ${dbFile})`)
  if (!process.env.APPS) console.log(`[account] apps: ${Object.keys(env.APPS as object).join(", ")} (set APPS to override)`)
})

process.on("SIGTERM", () => {
  server.close(() => {
    closeDb()
    process.exit(0)
  })
})
