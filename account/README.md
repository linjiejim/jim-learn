# 账号服务（account.jimlin.me）

Jim 的各个站点共用的一套账号：用户名 + 密码，学习进度按站点分开存。Cloudflare Worker + D1，部署在 Jim 个人的 Cloudflare 账号。代码原来在 Ohmwork 仓库的 `worker/`，2026-11-30 连同历史搬到这里；域名、数据库和接口都没变，搬家对用户没有影响。

- **账号中心**（`https://account.jimlin.me`）：登录、注册、修改密码的页面都在这里，**密码只在这里输入**，站点永远拿不到。登录状态存在账号中心自己的 HttpOnly Cookie 里。
- **统一登录**：站点把访客送到账号中心，登录后带一次性凭证跳回站点，站点换成自己的会话。已经登录过账号中心的人，到别的站点点「登录」只需点一下「以 xxx 继续」，不用再输密码。
- **站点接口**（`/v1/*`）：站点用自己的 Bearer token 读写自己的进度，读不到别的站点的数据。

没有邮箱，忘记密码找不回来；注册页已经提示用户。以后要加 GitHub 等第三方登录，新增一张 `identities` 表即可，`users` 表的用户名和密码本来就允许为空。

## 接入一个新站点

1. 在仓库根目录的 `courses.ts` 加一项，`npm run registry` 重新生成 `wrangler.toml` 的登记段，然后部署（见仓库 README → 部署）。生成出来是这样：

   ```toml
   [vars.APPS.my-site]           # app id：小写字母开头，2–32 位小写字母、数字、连字符
   name = "我的站点"              # 账号中心页面上显示的名字
   origins = ["https://my-site.linjiejim.com"]
   ```

2. 站点前端用这个仓库的客户端核心（`jim-learn` 包，见仓库 README → 接入一个新站点），它实现了下面的流程。不用 JavaScript 的站点照下面自己实现。

### 登录流程（OAuth 授权码 + PKCE 的精简版）

1. 生成 `code_verifier`（43–128 位 URL 安全随机串）和 `state`（16–128 位），存进 `sessionStorage`；`code_challenge = base64url(SHA-256(code_verifier))`。
2. 整页跳转到

   ```
   https://account.jimlin.me/authorize?app=<app id>&redirect_uri=<当前页地址，不带 #>&state=<state>&code_challenge=<challenge>&code_challenge_method=S256
   ```

   `redirect_uri` 的来源必须在这个站点登记的 `origins` 里，否则账号中心直接拒绝，不会跳转。
3. 登录完成后跳回 `redirect_uri#acct_code=<code>&acct_state=<state>`。先核对 `acct_state` 和自己存的一致，不一致就丢掉（防止别人把他的登录凭证塞给你）。然后清掉地址里的 `#…`。
4. 60 秒内用凭证换会话：

   ```http
   POST /v1/token
   Content-Type: application/json

   {"app": "<app id>", "code": "<code>", "code_verifier": "<verifier>", "redirect_uri": "<第 2 步的 redirect_uri>"}
   ```

   返回 `{ token, user: { id, username, createdAt }, progress: { done, updatedAt } }`。凭证只能用一次。

### 站点接口

都带 `Authorization: Bearer <token>`；只能读写这个 token 所属站点的数据。

| 接口 | 作用 |
| --- | --- |
| `GET /v1/me` | 当前用户和这个站点的进度；会话用掉一半时自动续满 30 天 |
| `POST /v1/logout` | 注销这个站点的会话 |
| `GET /v1/progress` | 进度 `{ done: { <key>: <完成时间毫秒> }, updatedAt }` |
| `POST /v1/progress/merge` | `{ done }`：把本地进度并进去（取并集，同一项保留更早的时间），用于登录后第一次同步 |
| `PATCH /v1/progress` | `{ changes: { <key>: <时间> \| true \| null } }`：逐项设置或清除 |

进度的 key：小写字母或数字开头，最多 128 位小写字母、数字、`.` `_` `/` `-`；每个站点每人最多 1000 项。

退出登录时，站点先 `POST /v1/logout`，再整页跳到 `https://account.jimlin.me/logout?app=<app id>&return_to=<回到哪>`，把账号中心也退掉，免得公用电脑上的下一个人点「以 xxx 继续」。

## 本地运行

```bash
npm run dev:account          # 本仓库根目录：http://127.0.0.1:8787，SQLite 存在 .account.sqlite
npx jim-learn-account        # 课程仓库里（装了 jim-learn 之后）：同一个服务
npx jim-learn-account vite   # 同上，再带着 VITE_ACCOUNT_BASE 跑 vite；各门课的 npm run dev:account 就是这个
```

默认登记 `courses.ts` 里每门课的本地地址（`devOrigins`）；要别的就用环境变量 `APPS`（JSON）覆盖。`PORT`、`DB_FILE` 也可以改。

## 部署

步骤写在 `wrangler.toml` 开头和仓库 README → 部署。数据库建表脚本在 `migrations/`。
