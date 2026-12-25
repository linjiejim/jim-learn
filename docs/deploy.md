# 部署账号服务

账号服务部署在 Jim 个人的 Cloudflare 账号，域名 `account.jimlin.me`。不用 `*.workers.dev`：它在中国大陆基本打不开；`linjiejim.com` 的 DNS 在 DNSPod，Worker 挂不上去，所以用 Cloudflare 上的 `jimlin.me`。命令都在 `account/` 下跑（步骤也写在 `account/wrangler.toml` 开头）：

1. 登录个人账号。本机 wrangler 默认登录的是另一个账号，别切换它，给个人账号建一个命名登录并绑到仓库目录（wrangler 4.169 起支持，仍是实验功能）：`npx wrangler auth create personal`（已经建过就不用），再 `npx wrangler auth activate personal <本仓库根目录>`；`npx wrangler whoami` 可核对，`npx wrangler auth list` 能看到它绑在哪些目录。没绑、或在别的检出（工作树）里跑时，每条命令末尾加 `--profile personal` 也一样。看到「There doesn't seem to be a Worker called "jim-account"」就是用错了账号：答 n，别新建。不想用实验功能时，改用只授权个人账户的 API token（Workers Scripts、D1、Workers Routes 编辑，jimlin.me 的 Zone 读取），写进 `account/.env` 的 `CLOUDFLARE_API_TOKEN`（已忽略，不进 git，wrangler 会自动读）。
2. 部署：

   ```bash
   cd account
   npm ci
   npx wrangler deploy
   ```

   数据库 `jim-account` 已经建好（`database_id` 在 `wrangler.toml` 里）。只有 `migrations/` 新增了文件时，部署前再跑 `npx wrangler d1 migrations apply jim-account --remote`。

改了 `courses.ts` 的课程或地址，要部署一次登记才生效。

## 助教的试用额度

默认是关着的。要开：

1. 在 OpenRouter 建一把专门给试用用的 key，**在 OpenRouter 后台给它设花费上限**。这个上限就是试用最多花掉的钱，服务端出任何问题都越不过它。
2. 建表（只有第一次）：`npx wrangler d1 migrations apply jim-account --remote`，会执行 `migrations/0002_tutor.sql`，新增一张 `tutor_usage` 表，不动已有的表。改库前先备份：`npx wrangler d1 export jim-account --remote --output .wrangler/backups/jim-account-$(date +%F).sql`（先 `mkdir -p .wrangler/backups`）。备份里有全部用户的账号和登录会话，只放在 `account/.wrangler/` 下：这个目录不进 git，本仓库是公开的。
3. 存密钥：`npx wrangler secret put TUTOR_KEY`，粘贴那把 key。密钥不写进 `wrangler.toml`，也不进 git。
4. 部署：`npx wrangler deploy`。
5. 课程那边在 `defineCourse` 的 `tutor` 里写 `trial: true`，重新发布。

模型、服务商地址、每人每天的次数有默认值（`deepseek/deepseek-v4.1-flash`、OpenRouter、10 次），要改就在 `wrangler.toml` 的 `[vars]` 里设 `TUTOR_MODEL`、`TUTOR_BASE_URL`、`TUTOR_DAILY`（文件里有注释掉的示例）。

关掉试用：`npx wrangler secret delete TUTOR_KEY`。课程页会回到只让读者填自己的 key。

## 助教的使用统计

`migrations/0003_tutor_stats.sql` 新增 `tutor_daily` 和 `tutor_readers` 两张表，并把 `tutor_usage` 里还没过期的几天补进来，不动已有的表。顺序是先备份、再迁移、马上部署 Worker：迁移之后、部署之前的提问不会进统计，额度照常。部署后课程升级到 0.5.0，页面才开始上报「打开」和「用自己的 key 提问」。

看数字用仓库根目录的 `npm run stats`，每个数字的意思见[使用统计](tutor.md#使用统计)。

## 换到新的 Cloudflare 账号

先 `npx wrangler d1 create jim-account` 把返回的 `database_id` 填进 `wrangler.toml`，再执行建表迁移，然后部署；首次部署会自动在 `jimlin.me` 下建好 `account` 的记录和证书。
