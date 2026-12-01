# 接入一个新站点

一门新课要做四件事。做完照 [各门课保持一致的地方](consistency.md) 核对一遍。

## 1. 登记

在 `courses.ts` 加一项（`id` 就是账号中心里的 app id），然后：

```bash
npm run registry   # 重新生成 account/wrangler.toml 的站点登记段
npm run check      # 类型检查、测试、登记段和 courses.ts 一致
```

提交、合并后部署一次账号服务（[部署账号服务](deploy.md)）。线上只登记 `origins` 里的线上地址；`devOrigins`（localhost）只给本地账号服务用。

## 2. 安装客户端核心

课程仓库里（为什么用这个地址见 [分发](distribution.md)）：

```bash
npm install https://github.com/linjiejim/jim-learn/releases/download/v0.1.0/jim-learn-0.1.0.tgz
```

## 3. 接上

课程自己保留界面、文案和进度 key 的映射，客户端核心只管登录和同步。最小的接法：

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

React 里用 `useSyncExternalStore(account.subscribe, account.getState)` 就能拿到状态。用 [kit](kit.md) 的课不用自己接：`defineCourse` 的 `accountBase` 就是这一步，界面和文案都在 kit 里（`kit/src/account/`）。Ohmwork 的 `src/auth/` 和 Turnery 的 `app/src/auth/` 是自己接的完整例子。

客户端核心守着两条约定，有测试（`tests/client.test.ts`）：

- 没配账号中心地址（`base` 为空）时什么都不跑：不读写存储、不发请求、不挂监听，网站纯本地可用。
- 账号中心连不上时网站照常本地可用：登录后的改动排队，连上了再传。

本地联调加一条 `"dev:account": "jim-learn-account vite"`（[本地联调](local-dev.md)），`.gitignore` 加 `.account.sqlite*`。

## 4. 打开

课程仓库 Settings → Secrets and variables → Actions → Variables 新增 `VITE_ACCOUNT_BASE` = `https://account.jimlin.me`，构建时带上它，重新部署网站，登录入口才出现。

## 测试

`jim-learn/testing` 起一个真的账号服务（和线上同一份 `handleRequest`，Node 内置 SQLite，在内存里），换掉全局 `fetch` 就能测完整的登录往返：

```ts
import { createTestAccountService } from "jim-learn/testing"

const svc = createTestAccountService({ apps: { "my-course": { name: "My course", origins: [location.origin] } } })
vi.stubGlobal("fetch", svc.fetch)
// 网站跳到 svc.base + "/authorize?…" 时，模拟访客在账号中心注册，拿到跳回网站的地址：
const back = await svc.register(authorizeUrl, "alice")
// svc.offline.add("*") 模拟连不上；svc.serverDone("my-course", "alice") 看服务端存了什么
```

需要 Node 22.13 以上（`node:sqlite`），jsdom 和 node 环境都能用。不在浏览器环境里测时，`memoryStorage()` 可以当 `localStorage` 用。每门课至少覆盖的四种场景见 [各门课保持一致的地方](consistency.md)。
