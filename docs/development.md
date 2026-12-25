# 开发

```bash
npm install
npm run check   # 类型检查（客户端和 Worker 各一套）+ 测试 + 登记段校验
npm run build   # 编译到 dist/，就是 Release tarball 里的内容
```

需要 Node 22.18 以上（直接运行 `.ts`）。CI（`.github/workflows/ci.yml`）在每次推送和拉取请求时跑 `check`、`build`、总入口的打包和 Worker 的试打包。

## 目录

```
account/        账号服务（Worker）：src/ 代码，migrations/ 建表，wrangler.toml 部署配置，dev/ 本地服务
client/src/     客户端核心：PKCE 跳转登录、回跳核对、token 存储、/v1 接口、首次登录合并进度、待同步队列
testing/        给课程单测用的测试工具：内存 SQLite 上的真账号服务
kit/            各门课共用的底座（docs/kit.md）：src/ 外壳、页面、实验工具包、播放器、构建插件、测试工具，styles/ 主题和课程排版，bin/ 三个命令，films/ 配音管线（Python），tests/ 它自己的测试
courses.ts      课程登记表：每门课一项，账号中心的站点登记、本地账号服务、课程总入口都从这里读
hub/            课程总入口（Vite + Tailwind + jim-uiux）
scripts/        registry.ts：用 courses.ts 生成、校验 account/wrangler.toml 的站点登记段；stats.ts：查看注册用户和助教的使用统计
tests/          账号服务、客户端核心、本地账号服务、登记表和总入口的测试，以及各入口互不牵连的检查（boundary.test.ts）
docs/           这些文档
```

加一门课只改 `courses.ts`，再 `npm run registry`（[接入一个新站点](integrate.md)）。README 的课程列表是给人看的，另外写；`tests/registry.test.ts` 会检查它和 `courses.ts` 对得上。
