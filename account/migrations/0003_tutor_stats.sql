-- 助教的使用统计，只记次数，不记问了什么、答了什么。写入在 src/tutor-stats.ts，查看用仓库根目录的 npm run stats。
-- 和 0002 的 tutor_usage 分开：那张表管每人每天的额度，只留 7 天；这里管统计，长期保留。
-- 只加新表，不动已有的表：先执行这一步、后部署 Worker，中间旧代码照常工作。
-- Local:  cd account && npx wrangler d1 migrations apply jim-account --local
-- Remote: cd account && npx wrangler d1 migrations apply jim-account --remote

-- 每天、每门课、每种事件一行。里面没有任何账号信息。
CREATE TABLE IF NOT EXISTS tutor_daily (
  -- 北京时间的日期，如 2026-12-25
  day TEXT NOT NULL,
  -- 哪门课，和 sessions.app 相同，如 ohmwork
  app TEXT NOT NULL,
  -- open 打开助教；own 用自己的 key 问；trial 用试用额度问；trial_failed 试用时模型没答上
  event TEXT NOT NULL,
  -- 次数
  times INTEGER NOT NULL,
  -- 人数：trial 按账号算；open 和 own 按浏览器算（同一个浏览器一天算一个）；trial_failed 不算人数，恒为 0
  people INTEGER NOT NULL,
  PRIMARY KEY (day, app, event)
);

-- 每个账号在每门课用试用额度提问的情况，一人一课一行：看有多少人问过、有多少人隔天又来问。
-- 用自己 key 的读者不在这里：那些提问不经过账号中心，只在 tutor_daily 里有个总数。
CREATE TABLE IF NOT EXISTS tutor_readers (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  app TEXT NOT NULL,
  -- 第一次、最近一次提问的日期（北京时间）
  first_day TEXT NOT NULL,
  last_day TEXT NOT NULL,
  -- 有几天问过
  days INTEGER NOT NULL,
  -- 一共问了几次
  questions INTEGER NOT NULL,
  PRIMARY KEY (user_id, app)
);

-- 把 tutor_usage 里还没过期的几天补进来。那时只有 Ohmwork 有助教，所以都算它的。
-- 统计表里已经有数据就什么都不做：本地账号服务每次启动都会把这些文件重跑一遍。
INSERT INTO tutor_readers (user_id, app, first_day, last_day, days, questions)
  SELECT user_id, 'ohmwork', MIN(day), MAX(day), COUNT(*), SUM(count)
  FROM tutor_usage WHERE count > 0 AND NOT EXISTS (SELECT 1 FROM tutor_daily)
  GROUP BY user_id;
INSERT INTO tutor_daily (day, app, event, times, people)
  SELECT day, 'ohmwork', 'trial', SUM(count), COUNT(*)
  FROM tutor_usage WHERE count > 0 AND NOT EXISTS (SELECT 1 FROM tutor_daily)
  GROUP BY day;
