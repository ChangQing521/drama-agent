# DramaEngine

人机协同的 AI 短剧开源引擎。Agent 自动拆剧本、生分镜，用户在无限画布上精修，记忆系统保证长剧集角色一致性。

## 特性

- **三层 Agent**: 决策层 -> 执行层 -> 监督层，自动拆解剧本生成分镜
- **无限画布**: Vue Flow 节点式编辑，支持分镜、角色、场景、道具、媒体、记忆 6 种节点类型
- **记忆系统**: ONNX 本地向量嵌入 + HNSW 索引，三层记忆（短期消息 -> 自动摘要 -> RAG 检索）
- **多提供商**: 通过 Vercel AI SDK 统一接入 10+ AI 提供商，支持自动降级链
- **本地优先**: 数据不出本机，ONNX 推理完全离线
- **桌面 + Docker**: Electron 桌面应用 + Docker 容器部署

## 快速开始

### Docker 部署

```bash
docker-compose up -d
# 访问 http://localhost:5679
```

### 桌面端

1. 从 [Releases](https://github.com/DramaEngine/drama-engine/releases) 下载最新版本
2. Windows: 运行 `.exe` 安装程序或使用 Portable 版本
3. macOS: 打开 `.dmg` 文件并拖入 Applications
4. 启动后创建项目 -> 导入剧本 -> Agent 自动生成分镜

### 开发环境

```bash
# 安装依赖
yarn install

# 启动开发服务 (server + web)
yarn dev

# 仅启动后端
yarn dev:server

# 仅启动前端
yarn dev:web

# 数据库迁移
yarn db:migrate
```

访问 http://localhost:3013 打开前端，后端运行在 http://localhost:5679。

### findcg gpt-image-2

服务端启动时可通过环境变量自动注册 findcg 图像提供商：

```bash
FINDCG_API_KEY=your-key yarn dev:server
```

可选配置：`FINDCG_BASE_URL`（默认 `https://www.findcg.com/v1`）和
`FINDCG_IMAGE_MODEL`（默认 `gpt-image-2`）。生成的 base64 图片会保存到
`data/projects/<projectId>/generated`，并通过 `/storage/...` 提供访问。

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | Vue 3.5 + TypeScript + Vite 5 + Vue Flow + TDesign Vue Next |
| 后端 | Express 5 + TypeScript + SQLite + Knex.js + Socket.IO + Zod v4 |
| 记忆 | ONNX Runtime Web (all-MiniLM-L6-v2) + HNSW 向量索引 |
| AI | Vercel AI SDK v6（统一多提供商接入） |
| 桌面 | Electron（可选，核心逻辑浏览器可运行） |
| 构建 | Turborepo + Yarn Workspaces |
| 部署 | Docker / Electron |

## 项目结构

```
drama-engine/
  apps/
    server/           # Express 5 后端
    web/              # Vue 3 前端
    desktop/          # Electron 壳（可选）
  packages/
    shared/           # 前后端共享类型和常量
    config/           # 共享配置
  data/
    models/           # ONNX 模型文件
    skills/           # Agent Skill Markdown 文件
    projects/         # 项目资产（运行时生成）
```

## 文档

- [API 文档](docs/API.md) -- 所有 REST API 端点说明
- [开发指南](docs/DEVELOPMENT.md) -- 环境搭建、项目结构、编码规范

## 许可证

MIT
