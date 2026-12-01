# 分发：GitHub Release 的 tarball

课程仓库按版本安装这个包，依赖写成 Release 附件的地址：

```json
"jim-learn": "https://github.com/linjiejim/jim-learn/releases/download/v0.2.1/jim-learn-0.2.1.tgz"
```

包里有三个不依赖框架的入口：`jim-learn`（客户端核心）、`jim-learn/testing`（测试工具）、`jim-learn/courses`（课程登记表），外加命令 `jim-learn-account`（本地账号中心）。从 0.2.0 起还有各门课共用的底座 `jim-learn/kit` 和它的几个子入口、命令 `jim-learn-audit`、`jim-learn-og`、`jim-learn-films`（[kit](kit.md)）。kit 的 React 等依赖都是可选的 peer 依赖，只用前三个入口的课不会被拉进来。

## 为什么这样

- **不用新开账号。** 发 npm 要登录 npm；Release 附件用的是这个仓库本身，CI 用自带的 `GITHUB_TOKEN` 上传。
- **装的是打包好的东西。** tarball 里是编译好的 JavaScript 和类型声明（`dist/`），安装时不跑任何脚本。写成 `github:linjiejim/jim-learn#v0.1.0` 的话，npm 会克隆整个仓库、装上 wrangler 等开发依赖再现场构建，慢，而且每个课程仓库的 CI 都要重来一遍。
- **锁得住。** `package-lock.json` 记下地址和完整性哈希，`npm ci` 拿到的永远是同一个文件。

升级就是把地址里的版本号改掉，再 `npm install`。

## 发新版本

改 `package.json` 的 `version`，提交并合并到 `main`，然后打同名标签推上去：

```bash
git tag v0.2.1 && git push origin v0.2.1
```

`.github/workflows/release.yml` 会检查标签和 `version` 一致、跑一遍测试、打包，建一个 GitHub Release 并附上 `jim-learn-<版本>.tgz`。已发布的版本不要改，有改动就发新版本。只改文档不用发版本。
