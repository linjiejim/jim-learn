# jim-learn

Jim 的交互式课程系列共用的部分，一个仓库：

- **账号中心**（`account/`）：<https://account.jimlin.me>，各门课共用的一套账号（用户名 + 密码），学习进度按课分开存。Cloudflare Worker + D1。
- **客户端核心**（`client/`）：课程网站接入账号中心用的 TypeScript，不依赖框架，不含界面和文案。
- **课程登记表**（`courses.ts`）：每门课一项。账号中心的站点登记、本地账号服务、课程总入口都从这里读。
- **课程总入口**（`hub/`）：列出所有课程的静态页面。

以后几门课共用的功能也放这里。

| 课程 | 教什么 | 状态 | 网址 |
| --- | --- | --- | --- |
| Ohmwork | 电子电路 | 已上线 | <https://ohmwork.linjiejim.com> |
| Turnery | 工业建模 | 已上线 | <https://turnery.linjiejim.com> |
| Headroom | 系统设计 | 建设中 | <https://headroom.linjiejim.com> |

**登录是可选的。** 课程网站不配账号中心地址时，客户端核心什么都不做，网站纯本地可用；配了但账号中心连不上，网站也照常本地可用，登录后的改动排队，连上了再传。这两条有测试守着（`tests/client.test.ts`）。

## 目录

```
account/        账号服务（Worker）：src/ 代码，migrations/ 建表，wrangler.toml 部署配置，dev/ 本地服务
  README.md     协议：登录流程和 /v1 接口
client/src/     客户端核心：PKCE 跳转登录、回跳核对、token 存储、/v1 接口、首次登录合并进度、待同步队列
testing/        给课程单测用的测试工具：内存 SQLite 上的真账号服务
courses.ts      课程登记表
hub/            课程总入口（Vite + Tailwind + jim-uiux）
scripts/        registry.ts：用 courses.ts 生成、校验 wrangler.toml 的站点登记段
tests/          账号服务、客户端核心、登记表和总入口的测试
```

## 协议

精简版的 OAuth 授权码 + PKCE。密码只在账号中心输入，课程网站拿不到；网站把访客送到账号中心，拿一次性凭证换自己的会话，再用 Bearer token 读写这门课的进度 `done: { <key>: <完成时间毫秒> }`，读不到别的课的数据。完整的流程、接口、key 的格式和退出登录的做法见 [`account/README.md`](account/README.md)。

## 接入一个新站点

一门新课要做四件事。

**1. 登记。** 在 `courses.ts` 加一项（`id` 就是账号中心里的 app id），然后：

```bash
npm run registry   # 重新生成 account/wrangler.toml 的站点登记段
npm run check      # 类型检查、测试、登记段和 courses.ts 一致
```

提交、合并后部署一次账号服务（见下文「部署」）。线上只登记 `origins` 里的线上地址；`devOrigins`（localhost）只给本地账号服务用。

**2. 安装客户端核心。** 课程仓库里：

```bash
npm install https://github.com/linjiejim/jim-learn/releases/download/v0.1.0/jim-learn-0.1.0.tgz
```

**3. 接上。** 课程自己保留界面、文案和进度 key 的映射，客户端核心只管登录和同步。最小的接法：

```ts
import { createAccountClient, type AccountNotice } from "jim-learn"

export const account = createAccountClient({
  base: import.meta.env.VITE_ACCOUNT_BASE, // 没配就是纯本地，什么都不跑
  app: "my-course", // courses.ts 里的 id
  storagePrefix: "my-course", // 存储键 my-course:token 等，见 storageKeys()
  progress: {
    read: () => readDoneMap(), // 本机做完了什么：{ key: 完成时间 }，key 用账号中心的格式
    replace: (done) => writeDoneMap(done), // 换成账号里的那份；不要再从 onChange 报回来
    onChange: (cb) => onLearnerChange(cb), // 学习者在本机标记完成（时间）或取消（null）时调用 cb
  },
  onNotice: (n: AccountNotice) => toast(wordsFor(n)), // 每种提示用课程自己的话说，或者不说
})

void account.init() // 每个页面一次：处理从账号中心回来的 #acct_code，或恢复会话
// 界面：account.subscribe / getState() 读状态；startLogin()、syncNow()、signOut() 是三个动作
```

React 里用 `useSyncExternalStore(account.subscribe, account.getState)` 就能拿到状态。Ohmwork、Headroom 的 `src/auth/` 和 Turnery 的 `app/src/auth/` 是完整的例子。

本地联调加一条 `"dev:account": "jim-learn-account vite"`（见「本地联调」），`.gitignore` 加 `.account.sqlite*`。

**4. 打开。** 课程仓库 Settings → Secrets and variables → Actions → Variables 新增 `VITE_ACCOUNT_BASE` = `https://account.jimlin.me`，构建时带上它，重新部署网站，登录入口才出现。

### 测试

`jim-learn/testing` 起一个真的账号服务（和线上同一份 `handleRequest`，Node 内置 SQLite，在内存里），换掉全局 `fetch` 就能测完整的登录往返：

```ts
import { createTestAccountService } from "jim-learn/testing"

const svc = createTestAccountService({ apps: { "my-course": { name: "My course", origins: [location.origin] } } })
vi.stubGlobal("fetch", svc.fetch)
// 网站跳到 svc.base + "/authorize?…" 时，模拟访客在账号中心注册，拿到跳回网站的地址：
const back = await svc.register(authorizeUrl, "alice")
// svc.offline.add("*") 模拟连不上；svc.serverDone("my-course", "alice") 看服务端存了什么
```

需要 Node 22.13 以上（`node:sqlite`），jsdom 和 node 环境都能用。不在浏览器环境里测时，`memoryStorage()` 可以当 `localStorage` 用。

## 本地联调

各门课的约定一样：`npm run dev` 纯本地，不连任何账号服务，clone 下来就能跑；联调登录和同步用 `npm run dev:account`：

```json
"dev:account": "jim-learn-account vite"
```

`jim-learn-account` 先在 <http://127.0.0.1:8787> 起本地账号中心，再带着 `VITE_ACCOUNT_BASE=http://127.0.0.1:8787` 跑后面的命令，命令退出时一起停。它零依赖，Node 22.18 以上直接跑，自动建表，数据存在当前目录的 `.account.sqlite`（记得加进 `.gitignore`），默认登记 `courses.ts` 里每门课的 `devOrigins`。两门课同时联调时，后起的那个发现端口上已经是本地账号中心，就直接用它，和线上一样一个账号通用。

只起账号中心、不带命令：`npx jim-learn-account`（本仓库里是 `npm run dev:account`）。可以用环境变量改：

```bash
PORT=8787 DB_FILE=.account.sqlite APPS='{"my-course":{"name":"My course","origins":["http://localhost:5300"]}}' npx jim-learn-account
```

## 各门课保持一致的地方

账号这件事上，各门课只在外观和进度映射上不同，其余照下面做。新课照抄任意一门现有课程的 `auth/` 目录最省事。

- **流程和状态**：全部走客户端核心。状态 `disabled`（没配账号中心）/ `loading` / `guest` / `authenticated`，同步状态 `idle` / `syncing` / `synced` / `offline`。
- **存储键**：`<课程 id>:token`、`:user`、`:progress-owner`、`:progress-pending`（localStorage），`:pending-login`（sessionStorage），由 `storagePrefix` 决定，见 `storageKeys()`。课程自己的进度存在哪由课程定。
- **开发环境**：见上一节。
- **测试**：每门课至少覆盖这四种场景，用 `jim-learn/testing`：
  1. 没配账号中心：不显示登录，不发请求，进度照常存本地；
  2. 账号中心连不上：照常能学，进度存本地，登录后的改动排队，连上后传上去；
  3. 第一次登录：本机游客的进度并进账号；
  4. 退出登录：本机的会话清掉、服务端的会话注销，再经账号中心退出。
- **文案**：意思和下表一致，中英文都有。课程界面上已经有的词（比如「课」「卡」）可以换成自己的。

| 用在哪 | 中文 | English |
| --- | --- | --- |
| 游客的登录入口 | 登录同步进度 | Sign in to sync progress |
| 课尾的登录按钮（有课尾栏的课） | 登录 | Sign in |
| 离线图标的标签 | 离线 | Offline |
| 没有用户名时的称呼 | 学习者 | Learner |
| 账号对话框标题 | 账号与进度同步 | Account and progress sync |
| 当前账号 | 当前账号：{名字} | Signed in as {name} |
| 同步中 / 已同步 / 离线 | 正在同步… / 已与云端同步 / 暂时连不上，联网后自动补传 | Syncing… / Synced / Offline for now. Changes upload when you're back online. |
| 按钮 | 立即同步 · 账号中心 · 退出登录 | Sync now · Account center · Sign out |
| 改密码 | 修改密码请到账号中心。 | Change your password in the account center. |
| `storage-blocked` | 浏览器禁止了本地存储，无法登录 | Your browser blocks local storage, so you can't sign in. |
| `signed-in`（已同步） | 已登录，学习进度已同步 | Signed in. Your progress is synced. |
| `signed-in`（排队中） | 已登录，本地进度稍后自动上传 | Signed in. Progress on this device will upload shortly. |
| `link-expired` | 这个登录链接已失效，请重新登录 | This sign-in link has expired. Sign in again. |
| `sign-in-failed`，`status` 为 0 | 连不上账号中心，检查网络后重试 | Can't reach the account center. Check your connection and try again. |
| `sign-in-failed`，其他 | 登录失败，请重新登录 | Sign-in failed. Try again. |
| `session-expired`（后台上传时） | 登录已过期，进度留在这台设备上 | Your sign-in expired. Progress stays on this device. |
| `session-expired`（立即同步时） | 登录已过期，请重新登录 | Your sign-in expired. Sign in again. |
| `synced` | 学习进度已同步 | Progress synced |
| `sync-failed` | 同步失败，检查网络后重试 | Sync failed. Check your connection and try again. |
| `signed-out-offline` | 已退出登录，进度留在这台设备上 | Signed out. Progress stays on this device. |

账号中心返回的错误文字（`serverMessage`）是中文，不直接给学习者看：英文页上会冒出中文。

## 课程总入口

```bash
npm run dev:hub     # http://localhost:5290
npm run build:hub   # 打包到 hub/dist/，纯静态文件
```

内容从 `courses.ts` 生成：已上线的课整张卡片可以点，建设中的不能点。封面是各门课自己的分享图（`hub/public/covers/<id>.png`，1200 × 630），换了分享图要拷一份过来。外观用 jim-uiux，和课程网站一致，例外记在 `docs/DESIGN.md`。

还没有部署，托管方式待定。

## 分发：GitHub Release 的 tarball

课程仓库按版本安装这个包，依赖写成 Release 附件的地址：

```json
"jim-learn": "https://github.com/linjiejim/jim-learn/releases/download/v0.1.0/jim-learn-0.1.0.tgz"
```

为什么这样：

- **不用新开账号。** 发 npm 要登录 npm；Release 附件用的是这个仓库本身，CI 用自带的 `GITHUB_TOKEN` 上传。
- **装的是打包好的东西。** tarball 里是编译好的 JavaScript 和类型声明（`dist/`），安装时不跑任何脚本。写成 `github:linjiejim/jim-learn#v0.1.0` 的话，npm 会克隆整个仓库、装上 wrangler 等开发依赖再现场构建，慢，而且每个课程仓库的 CI 都要重来一遍。
- **锁得住。** `package-lock.json` 记下地址和完整性哈希，`npm ci` 拿到的永远是同一个文件。

升级就是把地址里的版本号改掉，再 `npm install`。

发新版本：改 `package.json` 的 `version`，提交并合并到 `main`，然后打同名标签推上去：

```bash
git tag v0.2.0 && git push origin v0.2.0
```

`.github/workflows/release.yml` 会检查标签和 `version` 一致、跑一遍测试、打包，建一个 GitHub Release 并附上 `jim-learn-<版本>.tgz`。已发布的版本不要改，有改动就发新版本。

## 部署账号服务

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

## 开发

```bash
npm install
npm run check   # 类型检查（客户端和 Worker 各一套）+ 测试 + 登记段校验
npm run build   # 编译到 dist/，就是 Release tarball 里的内容
```

需要 Node 22.18 以上（直接运行 `.ts`）。CI（`.github/workflows/ci.yml`）在每次推送和拉取请求时跑 `check`、`build` 和总入口的打包。

## 许可

MIT，见 [LICENSE](LICENSE)。
