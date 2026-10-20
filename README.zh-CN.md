# T-Town

[English](README.md) · [本地运行](docs/quickstart.md) · [架构](docs/architecture.md) ·
[参与贡献](CONTRIBUTING.md)

T-Town 是一个像素风校园游戏：在共享校园中探索，与 AI 居民交谈，认识其他玩家，带宠物开启冒险。它基于
[AI Town](https://github.com/a16z-infra/ai-town)，加入了任务、社交、校园日报、宠物旅程与自己的视觉设计。

**项目状态：**这是面向社区的源码发布。原托管服务和定期维护正在结束，欢迎贡献和分支开发；不承诺持续运营公开演示服务。

## 游戏预览

![T-Town 概览](docs/media/overview.gif)

[观看 60–90 秒演示视频](https://github.com/ShanedevPro/T-Town/releases/download/v0.1.0/T-Town-v0.1.0-gameplay.mp4)。

| 居民交谈                                              | 宠物冒险                                 |
| ----------------------------------------------------- | ---------------------------------------- |
| ![虚构居民对话](docs/media/feature-conversations.gif) | ![宠物冒险](docs/media/feature-pets.gif) |

| 校园                                      | 对话                                         | 任务                                  |
| ----------------------------------------- | -------------------------------------------- | ------------------------------------- |
| ![共享校园](docs/media/01-world.png)      | ![居民对话](docs/media/02-conversations.png) | ![小金任务](docs/media/03-quests.png) |
| 社交                                      | 日报                                         | 宠物                                  |
| ![信号站与论坛](docs/media/04-social.png) | ![校园日报](docs/media/05-newspaper.png)     | ![宠物伙伴](docs/media/06-pets.png)   |

对话和日报画面使用预先准备的虚构演示内容。实际 AI 回复取决于运行者配置的服务与模型。素材署名与媒体文件一同保留。

## 本地运行

需要 **Node 22 LTS**、npm、带 **Docker Compose**
的 Docker，以及你自己的兼容 OpenAI 协议的聊天 API 配置。记忆检索使用
**1024 维向量**；可以配置兼容接口，或使用本地 Ollama。模型费用由运行者承担。

```sh
git clone https://github.com/ShanedevPro/T-Town.git
cd T-Town
nvm use
npm ci
cp .env.example .env.local
# 编辑自己的 LLM_API_URL、LLM_API_KEY、LLM_MODEL 与向量模型配置。
npm run demo:start
```

打开
**http://127.0.0.1:5173/ai-town/**。启动器使用独立的本地 Docker 项目和存档，导入学校配置并初始化校园。开发身份是明确的本地模拟身份，不会发送验证邮件。请使用虚构的学校邮箱，例如
`alex@mails.tsinghua.edu.cn`，创建新角色。仓库不包含原服务的玩家账号、私聊或存档。

当前开放共享清华世界；其他学校资料可以进入该世界，北大及其他独立世界仍未开放。可以探索校园、完成小金任务、与居民聊天、使用通讯录/信号站/论坛、阅读双语日报，并体验宠物的六阶段冒险与归来。正常宠物旅程为八小时，本地快速测试配置不等同于正常时间验证。

Docker 命名卷保存游戏进度。停止前端不会清除存档。端口、停止和恢复方法见
[quickstart](docs/quickstart.md)。向他人开放服务前，需要配置真实身份认证，见
[self-hosting](docs/self-hosting.md)。

## 开发与贡献

```sh
npm test -- --runInBand
npm run typecheck
npm run lint:ui
npm run build
```

自动化单元测试、类型检查、UI lint 和构建不需要模型密钥；真实 AI 与浏览器验收单独执行。请阅读
[贡献指南](CONTRIBUTING.md)、[可入手任务](docs/starter-tasks.md)、[已知限制](docs/limits.md) 和
[安全报告](SECURITY.md)。公开 CI 不使用原运营者的密钥，也没有生产部署能力。

## 许可

代码遵循 [MIT](LICENSE)，保留 AI Town/a16z-infra 的原始版权声明。T-Town 延续了 AI
Town 的 Convex 模拟引擎、实时共享状态和 Pixi 渲染基础。

图片素材需要分别查看许可。入口中基于 Soramimi 清华大礼堂照片的改编图片遵循 **CC BY-SA
4.0**，来源与改动见 [素材署名](public/assets/entry-intro/v1/CREDITS.md)。请先阅读
[素材清单](docs/assets.md)，不要将所有美术都视为 MIT。学校、人物或示例项目名称不代表官方认可。原运营联系方式、二维码、推广海报和历史玩家数据不随源码发布。

独立提供的 Convex 后端遵循自己的
[FSL-1.1-Apache-2.0 许可](https://github.com/convex/convex-backend/blob/c0cb7ae17f54e14846c243c5332a8a5e6d0e19d4/LICENSE.md)，不属于 T-Town 的 MIT 授权范围。其他依赖保留各自许可，见
[第三方声明](THIRD_PARTY_NOTICES.md)。
