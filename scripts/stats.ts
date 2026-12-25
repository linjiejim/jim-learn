/*
 * How many readers there are and how much the tutor is used, from the account center's database. Reads only, and
 * only totals: no names, no ids.
 *
 *   npm run stats -- --profile personal      the live database, through account/'s wrangler (arguments go to it)
 *   npm run stats -- --db .account.sqlite    a local account service's file
 *
 * What each number means is in docs/tutor.md (使用统计).
 */
import { spawnSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

type Row = Record<string, string | number | null>
interface Table {
  title: string
  sql: string
}

const DAYS = 14
/** Dates in Beijing, as the tables keep them. */
const SINCE = `date('now', '+8 hours', '-${DAYS - 1} days')`
/** The same moment for the progress table's milliseconds: midnight in Beijing. */
const SINCE_MS = `(CAST(strftime('%s', ${SINCE}) AS INTEGER) - 8 * 3600) * 1000`
const WEEK_MS = "(CAST(strftime('%s', 'now') AS INTEGER) - 7 * 86400) * 1000"

const pick = (event: string, column: "times" | "people") => `SUM(CASE WHEN event = '${event}' THEN ${column} ELSE 0 END)`

export const TABLES: readonly Table[] = [
  {
    title: "注册用户",
    sql: `SELECT COUNT(*) AS "总数", COALESCE(SUM(created_at >= ${WEEK_MS}), 0) AS "近 7 天新增" FROM users`,
  },
  {
    title: "各课的登录读者（学完过至少一课）",
    sql: `SELECT app AS "课程", COUNT(DISTINCT user_id) AS "累计",
      COUNT(DISTINCT CASE WHEN completed_at >= ${WEEK_MS} THEN user_id END) AS "近 7 天"
      FROM progress GROUP BY app ORDER BY 2 DESC`,
  },
  {
    title: `助教，近 ${DAYS} 天（次数 / 人数）`,
    sql: `SELECT day AS "日期", app AS "课程",
      ${pick("open", "times")} || ' / ' || ${pick("open", "people")} AS "打开",
      ${pick("trial", "times")} || ' / ' || ${pick("trial", "people")} AS "试用提问",
      ${pick("own", "times")} || ' / ' || ${pick("own", "people")} AS "自己的 key 提问",
      ${pick("trial_failed", "times")} AS "试用失败"
      FROM tutor_daily WHERE day >= ${SINCE} GROUP BY day, app ORDER BY day DESC, app`,
  },
  {
    title: `要不要推广，近 ${DAYS} 天（只算登录读者和试用）`,
    sql: `SELECT p.app AS "课程", COUNT(*) AS "在学", COUNT(r.user_id) AS "其中问过助教",
      ROUND(100.0 * COUNT(r.user_id) / COUNT(*), 1) || '%' AS "占比",
      COALESCE(SUM(r.days > 1), 0) AS "隔天又来问"
      FROM (SELECT DISTINCT app, user_id FROM progress WHERE completed_at >= ${SINCE_MS}) p
      LEFT JOIN tutor_readers r ON r.user_id = p.user_id AND r.app = p.app AND r.last_day >= ${SINCE}
      GROUP BY p.app ORDER BY 2 DESC`,
  },
]

/** wrangler's --json output: an array with one result per statement, sometimes after lines of its own. */
export function parseWrangler(output: string): Row[][] {
  const start = output.search(/^\[\s*$/m)
  if (start < 0) throw new Error(output.trim() || "wrangler gave no answer")
  return (JSON.parse(output.slice(start)) as { results: Row[] }[]).map((r) => r.results)
}

/** Chinese characters take two columns in a terminal. */
const width = (text: string) => [...text].reduce((n, ch) => n + (/[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1), 0)

export function format(title: string, rows: Row[]): string {
  if (rows.length === 0) return `${title}\n  还没有数据`
  const heads = Object.keys(rows[0])
  const lines = [heads, ...rows.map((r) => heads.map((h) => String(r[h] ?? "")))]
  const widths = heads.map((_, i) => Math.max(...lines.map((l) => width(l[i]))))
  return [title, ...lines.map((l) => `  ${l.map((cell, i) => cell + " ".repeat(widths[i] - width(cell))).join("   ")}`.trimEnd())].join("\n")
}

async function read(args: string[]): Promise<Row[][]> {
  const at = args.indexOf("--db")
  if (at >= 0) {
    const { createSqliteD1 } = await import("../account/dev/sqlite-d1.ts")
    const { db, close } = createSqliteD1(path.resolve(args[at + 1] ?? ".account.sqlite"))
    try {
      const out: Row[][] = []
      for (const t of TABLES) out.push((await db.prepare(t.sql).all<Row>()).results)
      return out
    } finally {
      close()
    }
  }
  const account = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "account")
  const sql = TABLES.map((t) => t.sql.replace(/\s+/g, " ")).join("; ")
  const run = spawnSync(path.join(account, "node_modules/.bin/wrangler"), ["d1", "execute", "jim-account", "--remote", "--json", "--command", sql, ...args], {
    cwd: account,
    encoding: "utf8",
    // wrangler asks questions on a terminal; here nobody would see them
    stdio: ["ignore", "pipe", "pipe"],
  })
  if (run.error) throw new Error(`${run.error.message}\n先在 account/ 里 npm ci 装好 wrangler`)
  if (run.status !== 0) throw new Error(`${run.stdout}\n${run.stderr}`.trim())
  return parseWrangler(run.stdout)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const tables = await read(process.argv.slice(2))
    console.log(TABLES.map((t, i) => format(t.title, tables[i])).join("\n\n"))
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
