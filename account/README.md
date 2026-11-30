# account/：账号服务

账号中心 <https://account.jimlin.me> 的代码：Cloudflare Worker + D1，部署在 Jim 个人的 Cloudflare 账号。

```
src/          Worker：账号中心页面和 /v1 站点接口（入口 index.ts，逻辑在 app.ts）
migrations/   D1 建表脚本
dev/          本地账号中心（jim-learn-account）和它用的 node:sqlite 适配
wrangler.toml 部署配置；站点登记段由根目录的 courses.ts 生成
```

- 协议：[docs/protocol.md](../docs/protocol.md)
- 部署：[docs/deploy.md](../docs/deploy.md)
- 本地运行：[docs/local-dev.md](../docs/local-dev.md)
