-- 助教的试用额度：每个账号每天（北京时间）能用服务端的模型 key 问几次。只记次数，不记问了什么。
-- Local:  cd account && npx wrangler d1 migrations apply jim-account --local
-- Remote: cd account && npx wrangler d1 migrations apply jim-account --remote

CREATE TABLE IF NOT EXISTS tutor_usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- 北京时间的日期，如 2026-12-24
  day TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS idx_tutor_usage_day ON tutor_usage(day);
