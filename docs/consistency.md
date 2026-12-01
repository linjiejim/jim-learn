# 各门课保持一致的地方

账号这件事上，各门课只在外观和进度映射上不同，其余照下面做。新课照抄任意一门现有课程的 `auth/` 目录最省事。

- **流程和状态**：全部走客户端核心。状态 `disabled`（没配账号中心）/ `loading` / `guest` / `authenticated`，同步状态 `idle` / `syncing` / `synced` / `offline`。
- **存储键**：`<课程 id>:token`、`:user`、`:progress-owner`、`:progress-pending`（localStorage），`:pending-login`（sessionStorage），由 `storagePrefix` 决定，见 `storageKeys()`。课程自己的进度存在哪由课程定。
- **开发环境**：`npm run dev` 纯本地，`npm run dev:account` 联调（[本地联调](local-dev.md)）。
- **测试**：每门课至少覆盖这四种场景，用 `jim-learn/testing`（[接入一个新站点 → 测试](integrate.md#测试)）：
  1. 没配账号中心：不显示登录，不发请求，进度照常存本地；
  2. 账号中心连不上：照常能学，进度存本地，登录后的改动排队，连上后传上去；
  3. 第一次登录：本机游客的进度并进账号；
  4. 退出登录：本机的会话清掉、服务端的会话注销，再经账号中心退出。
- **文案**：意思和下表一致，中英文都有。课程界面上已经有的词（比如「课」「卡」）可以换成自己的。

## 文案参考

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

## 三门课对照

已经一致的：上面每一条。故意保留的差异：

| 项 | Ohmwork | Turnery | Headroom | 为什么 |
| --- | --- | --- | --- | --- |
| 进度存在哪 | `ohmwork:done` | `arbor:progress` | `headroom:done` | Turnery 沿用改名前的键，换键会让老用户丢进度 |
| 进度映射 | 课的 key 原样 | `practice:<id>` ↔ `practice/<id>`；小测和「上次看到哪」不同步 | 原样 | 账号中心的 key 不允许冒号，也没有放小测的地方 |
| 登录入口 | 侧栏底部 + 课尾「登录」按钮 | 学习栏目目录的角落 | 同 Ohmwork（kit 的外壳和课程页） | 各站版面不同 |
| 账号对话框 | — | 多一句「同步的是什么」 | — | Turnery 有不同步的进度，要说清楚 |
| 显示语言 | 跟页面 | 跟页面 | 跟页面（kit 自带中英文）；英文版没发布 | Headroom 还没有英文正文 |
| 登录代码进不进包 | 总在包里，没配地址时不跑 | 没配地址时不进包（懒加载） | 总在包里，没配地址时不跑 | Turnery 的包大，很在意首屏体积 |
