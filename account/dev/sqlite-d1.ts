/**
 * Lightweight Cloudflare D1 adapter backed by Node 22's built-in node:sqlite.
 * Used by the local account service (dev/server.ts, file-backed SQLite) and by the test service
 * (testing/, :memory:), so every SQL statement, UNIQUE constraint, FK cascade and batch transaction
 * runs against real SQLite.
 */
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import type { D1DatabaseLike, D1PreparedStatementLike, D1Result } from "../src/types.ts"

interface SqliteStatement {
  all(...params: unknown[]): Record<string, unknown>[]
  run(...params: unknown[]): { changes?: number | bigint }
}

interface SqliteDatabase {
  exec(sql: string): void
  prepare(sql: string): SqliteStatement
  close(): void
}

// Loaded through require so bundlers and type checkers that don't know node:sqlite yet leave it alone.
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new (filename: string) => SqliteDatabase
}

/** account/migrations in this repository; dist/account/migrations in the installed package. */
const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "migrations")

interface Statement extends D1PreparedStatementLike {
  _sql: string
  _params: unknown[]
}

function executeStatement(sqlite: SqliteDatabase, sql: string, params: unknown[]): D1Result {
  const stmt = sqlite.prepare(sql)
  const isReturning = /\bRETURNING\b/i.test(sql)
  const isSelect = /^\s*(?:SELECT|PRAGMA|WITH)\b/i.test(sql)
  if (isSelect || isReturning) {
    const rows = stmt.all(...params).map((row) => ({ ...row }))
    return { results: rows, success: true, meta: { changes: rows.length } }
  }
  const info = stmt.run(...params)
  return { results: [], success: true, meta: { changes: Number(info.changes ?? 0) } }
}

/**
 * Opens a SQLite database (":memory:" or a file path), applies the migrations in order,
 * and returns a D1DatabaseLike plus a close() helper.
 */
export function createSqliteD1(filename = ":memory:"): { db: D1DatabaseLike; close(): void } {
  const sqlite = new DatabaseSync(filename)
  sqlite.exec("PRAGMA foreign_keys = ON;")
  if (filename !== ":memory:") {
    sqlite.exec("PRAGMA journal_mode = WAL;")
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
  for (const file of files) {
    // A file database keeps its tables across runs; the migrations create them IF NOT EXISTS.
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"))
  }

  function makeStatement(sql: string, params: unknown[] = []): Statement {
    return {
      _sql: sql,
      _params: params,
      bind(...values: unknown[]) {
        return makeStatement(sql, values)
      },
      async first<T>() {
        const res = executeStatement(sqlite, sql, params)
        return (res.results[0] as T | undefined) ?? null
      },
      async all<T>() {
        return executeStatement(sqlite, sql, params) as D1Result<T>
      },
      async run() {
        const res = executeStatement(sqlite, sql, params)
        return { results: [], success: true, meta: res.meta }
      },
    }
  }

  const db: D1DatabaseLike = {
    prepare(query) {
      return makeStatement(query)
    },
    async batch<T>(statements: D1PreparedStatementLike[]) {
      sqlite.exec("BEGIN")
      try {
        const out: D1Result<T>[] = []
        for (const s of statements as Statement[]) {
          out.push(executeStatement(sqlite, s._sql, s._params) as D1Result<T>)
        }
        sqlite.exec("COMMIT")
        return out
      } catch (err) {
        sqlite.exec("ROLLBACK")
        throw err
      }
    },
  }

  return {
    db,
    close() {
      sqlite.close()
    },
  }
}
