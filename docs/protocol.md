# 协议

各门课共用的一套账号：用户名 + 密码，学习进度按课分开存。Cloudflare Worker + D1，部署在 Jim 个人的 Cloudflare 账号，域名 `account.jimlin.me`。代码原来在 Ohmwork 仓库的 `worker/`，2026-11-30 连同历史搬到这里（`account/`）；域名、数据库和接口都没变，搬家对用户没有影响。

- **账号中心**（`https://account.jimlin.me`）：登录、注册、修改密码的页面都在这里，**密码只在这里输入**，课程网站永远拿不到。登录状态存在账号中心自己的 HttpOnly Cookie 里。
- **统一登录**：课程网站把访客送到账号中心，登录后带一次性凭证跳回网站，网站换成自己的会话。已经登录过账号中心的人，到别的课点「登录」只需点一下「以 xxx 继续」，不用再输密码。
- **站点接口**（`/v1/*`）：网站用自己的 Bearer token 读写自己的进度，读不到别的课的数据。

没有邮箱，忘记密码找不回来；注册页已经提示用户。以后要加 GitHub 等第三方登录，新增一张 `identities` 表即可，`users` 表的用户名和密码本来就允许为空。

用 JavaScript 的课程直接用客户端核心（[接入一个新站点](integrate.md)），它实现了下面的流程；不用 JavaScript 的照下面自己实现。

## 站点登记

每门课在账号中心有一段登记，从仓库根目录的 `courses.ts` 生成到 `account/wrangler.toml`：

```toml
[vars.APPS.my-site]           # app id：小写字母开头，2–32 位小写字母、数字、连字符
name = "我的站点"              # 账号中心页面上显示的名字
origins = ["https://my-site.linjiejim.com"]
```

`origins` 是允许接收登录凭证、调用 `/v1` 接口的来源，只放线上地址。

## 登录流程（OAuth 授权码 + PKCE 的精简版）

1. 生成 `code_verifier`（43–128 位 URL 安全随机串）和 `state`（16–128 位），存进 `sessionStorage`；`code_challenge = base64url(SHA-256(code_verifier))`。
2. 整页跳转到

   ```
   https://account.jimlin.me/authorize?app=<app id>&redirect_uri=<当前页地址，不带 #>&state=<state>&code_challenge=<challenge>&code_challenge_method=S256
   ```

   `redirect_uri` 的来源必须在这门课登记的 `origins` 里，否则账号中心直接拒绝，不会跳转。
3. 登录完成后跳回 `redirect_uri#acct_code=<code>&acct_state=<state>`。先核对 `acct_state` 和自己存的一致，不一致就丢掉（防止别人把他的登录凭证塞给你）。然后清掉地址里的 `#…`。
4. 60 秒内用凭证换会话：

   ```http
   POST /v1/token
   Content-Type: application/json

   {"app": "<app id>", "code": "<code>", "code_verifier": "<verifier>", "redirect_uri": "<第 2 步的 redirect_uri>"}
   ```

   返回 `{ token, user: { id, username, createdAt }, progress: { done, updatedAt } }`。凭证只能用一次。

## 站点接口

都带 `Authorization: Bearer <token>`；只能读写这个 token 所属那门课的数据。

| 接口 | 作用 |
| --- | --- |
| `GET /v1/me` | 当前用户和这门课的进度；会话用掉一半时自动续满 30 天 |
| `POST /v1/logout` | 注销这门课的会话 |
| `GET /v1/progress` | 进度 `{ done: { <key>: <完成时间毫秒> }, updatedAt }` |
| `POST /v1/progress/merge` | `{ done }`：把本地进度并进去（取并集，同一项保留更早的时间），用于登录后第一次同步 |
| `PATCH /v1/progress` | `{ changes: { <key>: <时间> \| true \| null } }`：逐项设置或清除 |

进度的 key：小写字母或数字开头，最多 128 位小写字母、数字、`.` `_` `/` `-`；每门课每人最多 1000 项。

## 助教的试用额度

课程的[助教](tutor.md)平时用读者自己的模型 key，从浏览器直接发给模型服务，不经过这里。没有 key 的读者登录后可以试用：每人每天若干次，问题经这里转给模型。只有设了 `TUTOR_KEY` 才开（[怎么开](deploy.md#助教的试用额度)）。同样带 `Authorization: Bearer <token>`。

| 接口 | 作用 |
| --- | --- |
| `GET /v1/tutor` | `{ available, limit, used, remaining, resetAt }`：试用开没开，今天（北京时间）用了几次、还剩几次，什么时候重置 |
| `POST /v1/tutor/chat/completions` | `{ messages, thinking? }`，格式同 OpenAI 的 chat completions；回答以 `text/event-stream` 流式返回，响应头 `X-Tutor-Remaining` 是剩余次数 |

- 请求里只认 `messages`（最多 40 条、共 6 万字符，最后一条必须是 `user`）和 `thinking: { type: "enabled" }`。用哪个模型、回答最长多少，由服务端定，请求里写了也不算。
- 计数在问模型之前，一条语句完成，并发也超不过上限；模型没答上（连不上、报错）会把这一次还回去。同一账号一分钟最多 6 次。
- 拒绝时返回 `{ error: { code, message } }`：`tutor_quota`（429，今天的次数用完了）、`tutor_budget`（429，那把 key 在服务商的花费上限到了，对所有人暂停）、`tutor_busy`（429）、`tutor_off`（503，没开试用）、`tutor_bad_request`（400）、`tutor_too_long`（413）、`tutor_unreachable` / `tutor_failed`（502）。
- 只记次数，不存问题和回答：每个账号每天问了几次（`tutor_usage` 表，管额度），以及按课程的使用统计（[统计](tutor.md#使用统计)）。

### 使用次数上报

`POST /v1/tutor/events`，请求体 `{ event: "open" | "own", first: boolean }`，不用登录。是哪门课由 `Origin` 决定，没登记的来源返回 403；`first` 表示这个浏览器今天第一次报这个事件。成功返回 204。同一个 IP 十分钟最多 120 次，超过返回 429。

## 退出登录

先 `POST /v1/logout`，再整页跳到 `https://account.jimlin.me/logout?app=<app id>&return_to=<回到哪>`，把账号中心也退掉，免得公用电脑上的下一个人点「以 xxx 继续」。
