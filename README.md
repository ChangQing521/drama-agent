<div align="center">
  <h1>DramaEngine · AI 短剧工作台</h1>
  <p>从一集剧本拆出角色、场景和分镜，在同一张画布上调整镜头，再逐镜生成图片和视频。</p>
  <p>
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white">
    <img alt="Vue 3" src="https://img.shields.io/badge/Vue-3-18775A?style=flat-square&amp;logo=vuedotjs&amp;logoColor=white">
    <img alt="Node.js" src="https://img.shields.io/badge/Node.js-365A31?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white">
    <img alt="SQLite" src="https://img.shields.io/badge/SQLite-064B72?style=flat-square&amp;logo=sqlite&amp;logoColor=white">
  </p>
</div>

<p align="center">
  <a href="docs/screenshots/canvas.png"><img src="docs/screenshots/canvas.png" alt="提示词工作台中选择分镜，核对相邻镜头的描述与视频生成参数" width="100%"></a>
</p>

<p align="center">
  <a href="docs/screenshots/overview.png"><img src="docs/screenshots/overview.png" alt="项目概览，查看剧集、资产和制作进度" width="49%"></a>
  <a href="docs/screenshots/tasks.png"><img src="docs/screenshots/tasks.png" alt="任务队列，检查生成进度和待复核的结果" width="49%"></a>
</p>

<p align="center"><em>本地工作台使用虚构剧本《雾港来信》和模拟接口数据，展示从分镜编辑到任务复核的流程。</em></p>

## 从两条相邻的分镜开始

假设第一镜是人物从站台走进车厢，第二镜是车厢内的近景。先把人物的衣着和随身道具整理成角色与道具资料，再给两个镜头分别写景别和动作。生成第一镜后，可以把选中的画面作为下一镜的参考，检查服饰、光线和动作能否衔接。

```mermaid
flowchart LR
    A[分集剧本] --> B[Agent 拆解]
    B --> C[角色与场景资料]
    B --> D[分镜草稿]
    C --> E[画布精修]
    D --> E
    E --> F[图像与视频任务]
    F --> G[逐镜检查]
    G -->|需要调整| E
```

| 制作环节 | 工作台能做什么 |
| --- | --- |
| 整理剧本 | 粘贴文本或导入 TXT、Markdown、DOCX，按集管理剧本 |
| 拆解和审阅 | 决策 Agent 分派任务，执行器处理剧本、导演设计、资产和分镜，监督 Agent 返回修改意见 |
| 调整镜头 | 在 Vue Flow 画布上查看角色、场景、道具、分镜和媒体节点，手动调整镜头内容 |
| 生成素材 | 调用图像生成接口，按分镜批量提交 Seedance 视频任务，查询进度、取消或重试 |
| 衔接镜头 | 在串行任务中把上一步的图像或视频作为下一步的多模态参考 |

## 本地启动

建议使用 Node.js 24 和 Yarn Classic 1.22.22。SQLite 与向量索引依赖原生模块，如果安装时需要本地编译，请准备 Python 和 C++ 构建工具。提取视频尾帧还需要 FFmpeg。

克隆项目，安装依赖并构建共享包。

```bash
git clone https://github.com/ChangQing521/drama-agent.git
cd drama-agent
yarn install
yarn workspace @drama-engine/shared build
```

打开两个终端，分别在仓库根目录运行以下命令。

```bash
# 终端一，启动 API 并自动执行数据库迁移
yarn workspace @drama-engine/server dev
```

```bash
# 终端二，启动网页工作台
yarn workspace @drama-engine/web dev
```

打开 [工作台](http://localhost:3013) 创建项目。若页面无法加载数据，先检查 [API 健康状态](http://127.0.0.1:5679/api/health)。开发服务器会把 `/api` 和 `/storage` 请求转发到后端。

## 配置生成服务

可以先导入剧本、整理项目，再按需配置模型。用本机 API 客户端向 `http://127.0.0.1:5679/api/providers` 发送 JSON 格式的 `POST` 请求，按类型分别登记服务。请求字段为服务名称 `name`、类别 `category`、配置对象 `config` 和个人凭证 `apiKey`。要将该服务设为同类默认值，可添加 `isDefault` 并设为 `true`。

| 类别 | 配置和请求路径 |
| --- | --- |
| `text` | 填入 `config.model` 和 `config.baseUrl`，文本客户端会追加 `/v1/chat/completions` |
| `image` | 填入 `config.model` 和 `config.baseUrl`，图像客户端会追加 `/images/generations`。如服务需要版本号，请在地址中包含版本号 |
| `video` | 使用已开通的 Seedance 模型，在 `config.model` 中填写模型标识。视频适配器负责提交任务和轮询结果 |

视频参考素材需要服务端可读取的 HTTP(S) 地址或 `asset://` 标识。本机文件路径不能直接用作远程视频参考。先试跑一个镜头，确认模型权限、参考素材和输出比例，再提交整批任务。

## 数据与隐私

按上述工作区命令启动时，后端会在 `apps/server/data/` 下创建 `app-config.json`，项目媒体位于该目录下的 `projects/`。默认 SQLite 数据库位于仓库根目录的 `data/drama.db`。请将本地配置、数据库和项目媒体排除在版本控制之外。

服务默认仅监听本机。调用外部模型会把相应的文本或参考素材发给所选服务商，并可能产生费用。配置对象存储前，请确认生成结果的访问权限。

## 开发导航

| 路径 | 内容 |
| --- | --- |
| [apps/web/src/views](apps/web/src/views) | 项目、剧本、资产、画布和任务界面 |
| [apps/server/src/agents](apps/server/src/agents) | 任务决策、执行与审阅 |
| [data/skills](data/skills) | 按决策、执行、监督分类的提示词文件 |
| [apps/server/src/ai](apps/server/src/ai) | 文本、图像和视频服务适配器 |
| [apps/server/src/canvas](apps/server/src/canvas) | 镜头串联与尾帧处理 |
| [apps/server/src/routes/provider.ts](apps/server/src/routes/provider.ts) | 模型服务配置接口和参数校验 |

在仓库根目录运行 `yarn test` 执行测试，运行 `yarn build` 构建各工作区。
