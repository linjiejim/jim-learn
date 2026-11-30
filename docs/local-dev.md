# 本地联调

各门课的约定一样：`npm run dev` 纯本地，不连任何账号服务，clone 下来就能跑；联调登录和同步用 `npm run dev:account`：

```json
"dev:account": "jim-learn-account vite"
```

`jim-learn-account` 先在 <http://127.0.0.1:8787> 起本地账号中心，再带着 `VITE_ACCOUNT_BASE=http://127.0.0.1:8787` 跑后面的命令，命令退出时一起停。它零依赖，Node 22.18 以上直接跑，自动建表，数据存在当前目录的 `.account.sqlite`（记得加进 `.gitignore`），默认登记 `courses.ts` 里每门课的 `devOrigins`。两门课同时联调时，后起的那个发现端口上已经是本地账号中心，就直接用它，和线上一样一个账号通用。

```bash
npx jim-learn-account        # 只起本地账号中心，Ctrl-C 停
npx jim-learn-account vite   # 起账号中心，再带着 VITE_ACCOUNT_BASE 跑 vite
npm run dev:account          # 在本仓库里：只起账号中心
```

可以用环境变量改：

```bash
PORT=8787 DB_FILE=.account.sqlite APPS='{"my-course":{"name":"My course","origins":["http://localhost:5300"]}}' npx jim-learn-account
```

`APPS` 是站点登记（JSON），格式和 [协议](protocol.md) 里的登记段一样。
