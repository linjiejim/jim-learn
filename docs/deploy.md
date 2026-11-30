# 部署账号服务

账号服务部署在 Jim 个人的 Cloudflare 账号，域名 `account.jimlin.me`。不用 `*.workers.dev`：它在中国大陆基本打不开；`linjiejim.com` 的 DNS 在 DNSPod，Worker 挂不上去，所以用 Cloudflare 上的 `jimlin.me`。命令都在 `account/` 下跑（步骤也写在 `account/wrangler.toml` 开头）：

1. 登录个人账号。本机 wrangler 默认登录的是另一个账号，别切换它，给个人账号建一个命名登录并绑到仓库目录（wrangler 4.169 起支持，仍是实验功能）：`npx wrangler auth create personal`（已经建过就不用），再 `npx wrangler auth activate personal <本仓库根目录>`；`npx wrangler whoami` 可核对。不想用实验功能时，改用只授权个人账户的 API token（Workers Scripts、D1、Workers Routes 编辑，jimlin.me 的 Zone 读取），写进 `account/.env` 的 `CLOUDFLARE_API_TOKEN`（已忽略，不进 git，wrangler 会自动读）。
2. 部署：

   ```bash
   cd account
   npm ci
   npx wrangler deploy
   ```

   数据库 `jim-account` 已经建好（`database_id` 在 `wrangler.toml` 里）。只有 `migrations/` 新增了文件时，部署前再跑 `npx wrangler d1 migrations apply jim-account --remote`。

改了 `courses.ts` 的课程或地址，要部署一次登记才生效。

从零开始（新的 Cloudflare 账号）时，先 `npx wrangler d1 create jim-account` 把返回的 `database_id` 填进 `wrangler.toml`，再执行建表迁移，然后部署；首次部署会自动在 `jimlin.me` 下建好 `account` 的记录和证书。
