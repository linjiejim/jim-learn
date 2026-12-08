# 课程总入口

`hub/` 是列出所有课程的静态页面。

```bash
npm run dev:hub     # http://localhost:5290
npm run build:hub   # 打包到 hub/dist/，纯静态文件
```

内容从 `courses.ts` 生成：已上线的课整张卡片可以点，建设中的不能点，也不放封面。封面是各门课自己的分享图（`hub/public/covers/<id>.png`，1200 × 630），换了分享图要拷一份过来。外观用 jim-uiux，和课程网站一致，例外记在 [DESIGN.md](DESIGN.md)。

还没有部署，托管方式待定。
