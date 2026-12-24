# jim-learn

Jim 的交互式课程系列共用的底座，和账号中心 <https://account.jimlin.me> 的代码。所有课程都列在 [jimlin.me/projects](https://jimlin.me/projects)。一个账号通用，每门课的学习进度各自同步；登录是可选的，不登录也能完整地学。

## 课程

- **[Ohmwork](https://ohmwork.linjiejim.com)** · 电子电路：用能动手拨弄的仿真和动画学电子电路，从电压电流到传感器、射频与 PCB。[源代码](https://github.com/linjiejim/ohmwork)
- **[Turnery](https://turnery.linjiejim.com/learn)** · 工业建模：讲概念、不绑定软件的 3D 工业建模课，每个概念配一个能亲手操作的 3D 场景，真实零件按特征树一步步重建。[源代码](https://github.com/linjiejim/turnery)
- **[Headroom](https://headroom.linjiejim.com)** · 系统设计：用能拖、能调、数值真算的小模型，讲排队、缓存、重试、复制、分片。[源代码](https://github.com/linjiejim/headroom)
- **[Descent](https://descent.linjiejim.com)** · AI 原理：从梯度下降讲到大模型和 Agent，亲手训练一个小语言模型，再把它拆开看。[源代码](https://github.com/linjiejim/descent)
- **[Whitespace](https://whitespace.linjiejim.com)** · 界面设计：把难看的界面一步步改好，间距、对齐、字号、颜色、交互和设计系统，每一步都能自己动手，读数当场量。[源代码](https://github.com/linjiejim/whitespace)

每门课的首页是同一个骨架：一个问题、一个马上能动手的东西、每章一张卡片，最后一行列出同系列的其他课。课程名单从 [courses.ts](courses.ts) 来，加一门课只改这一处。

## 文档

- [协议](docs/protocol.md)：登录流程和 `/v1` 接口
- [接入一个新站点](docs/integrate.md)：登记、安装、接上客户端核心、测试
- [本地联调](docs/local-dev.md)：`npm run dev:account`
- [各门课保持一致的地方](docs/consistency.md)：三门课对照表和文案参考
- [kit：各门课共用的底座](docs/kit.md)：外壳、课程页、实验工具包、配音动画、分享卡、版面检查，怎么接、什么不在里面
- [助教](docs/tutor.md)：课程页右边的 AI 助教，读者自带模型 key，划线提问、笔记、试用额度
- [分发](docs/distribution.md)：从 GitHub Release 安装，发新版本
- [部署账号服务](docs/deploy.md)
- [开发](docs/development.md)：目录、命令、CI
- [设计](docs/DESIGN.md)：总入口的外观

## 许可

MIT，见 [LICENSE](LICENSE)。
