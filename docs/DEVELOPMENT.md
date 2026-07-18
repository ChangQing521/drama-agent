# DramaEngine 开发指南

## 环境要求

- Node.js >= 20
- Yarn 1.22 (Classic)
- Git

## 快速搭建

```bash
# 克隆仓库
git clone https://github.com/DramaEngine/drama-engine.git
cd drama-engine

# 安装依赖
yarn install

# 运行数据库迁移
yarn db:migrate

# 启动开发服务
yarn dev
```

前端运行在 http://localhost:3013，后端运行在 http://localhost:5679。

## 开发命令

| 命令 | 说明 |
|------|------|
| `yarn dev` | 启动全部 (server + web) |
| `yarn dev:server` | 仅启动后端 |
| `yarn dev:web` | 仅启动前端 |
| `yarn build` | 构建全部 |
| `yarn lint` | ESLint + TypeScript 检查 |
| `yarn test` | 运行测试 |
| `yarn db:migrate` | 运行数据库迁移 |

## 项目结构

```
drama-engine/
  apps/
    server/               # Express 5 后端
      src/
        index.ts          # 入口：HTTP 服务器 + Socket.IO
        app.ts            # Express 应用配置 + 路由挂载
        routes/           # API 路由
          project.ts      # 项目 CRUD
          script.ts       # 剧本导入/管理
          storyboard.ts   # 分镜 CRUD
          character.ts    # 角色 CRUD
          scene.ts        # 场景 CRUD
          prop.ts         # 道具 CRUD
          provider.ts     # AI 提供商管理
          generation.ts   # 图像/视频生成
          pipeline.ts     # 批量流水线
          agent.ts        # Agent 执行入口
          memory.ts       # 记忆存储/检索
        db/
          knex.ts         # Knex 实例配置
          migrate.ts      # 迁移入口
          migrations/     # SQL 迁移文件
          seeds/          # 种子数据
        agents/
          core/           # 三层 Agent 核心
            AgentContext.ts
            DecisionAgent.ts
            AgentOrchestrator.ts
            SupervisionAgent.ts
          executors/      # 任务执行器
            ScriptExecutor.ts
            DirectorExecutor.ts
            StoryboardExecutor.ts
            AssetExecutor.ts
          skills/         # Skill 加载器
            SkillLoader.ts
        ai/
          provider-router.ts  # 提供商路由/配置
          fallback-chain.ts   # 降级链
          imageService.ts     # 图像生成服务
          videoService.ts     # 视频生成服务
          providers/          # 提供商实现
        canvas/
          PipelineRunner.ts   # 流水线执行器
          TailFrameService.ts # 尾帧衔接
        memory/
          index.ts            # 记忆系统入口
          MemoryManager.ts    # 记忆管理器
          EmbeddingEngine.ts  # ONNX 嵌入引擎
          VectorStore.ts      # HNSW 向量存储
          Retriever.ts        # 检索器
          Summarizer.ts       # 摘要器
        middleware/
          errorHandler.ts     # 全局错误处理
          validate.ts         # Zod 校验中间件
        socket/
          index.ts            # Socket.IO 服务端
          io.ts               # IO 单例
        utils/
          response.ts         # 响应工具函数
          json.ts             # JSON 工具
          socket-emit.ts      # Socket 发射工具
          ffmpeg.ts           # FFmpeg 工具

    web/                  # Vue 3 前端
      src/
        main.ts           # 入口：Vue + Pinia + Router
        App.vue           # 根组件
        views/
          ProjectList.vue # 项目列表页
          CanvasView.vue  # 无限画布页
          AgentPanel.vue  # Agent 面板
        components/
          canvas/         # 画布节点组件
            StoryboardNode.vue
            CharacterNode.vue
            SceneNode.vue
            PropNode.vue
            MediaNode.vue
            MemoryNode.vue
        composables/
          useAgentSocket.ts     # Agent Socket.IO
          usePipelineRunner.ts  # 流水线运行
          useMemoryBinding.ts   # 记忆绑定
        stores/
          project.ts      # 项目状态管理
        api/
          client.ts       # Axios 客户端

    desktop/              # Electron 壳
      main.ts             # 主进程入口
      preload.ts          # 预加载脚本
      electron-builder.yml

  packages/
    shared/               # 前后端共享类型
      src/
        project.ts        # 项目类型
        storyboard.ts     # 分镜类型
        canvas.ts         # 画布类型
        provider.ts       # 提供商类型
        agent.ts          # Agent 类型
        memory.ts         # 记忆类型
        index.ts          # 统一导出

  data/
    skills/               # Agent Skill Markdown 文件
    models/               # ONNX 模型文件（运行时下载）
    projects/             # 项目资产（运行时生成）
```

## 编码规范

### TypeScript

- `strict: true`，不允许 `any`（用 `unknown` + 类型守卫）
- 接口用 `interface`，联合类型用 `type`
- 文件名：`camelCase.ts`（工具/服务），`PascalCase.vue`（组件）
- 导出顺序：类型 -> 常量 -> 函数 -> 默认导出

### Vue

- Composition API + `<script setup lang="ts">`
- Props 用 `defineProps<{}>()` 泛型语法
- Emits 用 `defineEmits<{}>()`
- 组件文件名 PascalCase：`StoryboardNode.vue`
- Composable 文件名 `use` 前缀：`useCanvas.ts`

### 命名约定

| 类型 | 风格 | 示例 |
|------|------|------|
| 数据库表 | snake_case | `storyboard_panels` |
| API 路径 | kebab-case | `/api/storyboard-panels` |
| 变量/函数 | camelCase | `getProject` |
| 类/接口 | PascalCase | `AgentContext` |
| 常量 | UPPER_SNAKE_CASE | `MAX_RETRY_COUNT` |

### 错误处理

- 后端统一用 Zod 校验请求参数（`validate` 中间件）
- API 错误返回 `{ error: string, code: string }` 格式
- Agent 错误通过 Socket.IO 推送到前端，不阻塞主流程

## 数据库

- SQLite + Knex.js
- 迁移文件在 `apps/server/src/db/migrations/`
- 向量索引用 HNSW（独立二进制文件，不存 SQLite）
- 不用 ORM，用 Knex query builder
- 运行迁移：`yarn db:migrate`

### 添加新迁移

在 `apps/server/src/db/migrations/` 下创建文件，命名格式 `NNN_description.ts`，导出 `up` 和 `down` 函数。

## AI 接入

- 所有 AI 调用通过 Vercel AI SDK
- 提供商配置存在数据库 `ai_providers` 表
- 支持降级链：主提供商失败 -> 自动切换备用
- 视频/图像生成用轮询模式，状态通过 Socket.IO 推送

## 测试

```bash
# 运行全部测试
yarn test

# 运行 server 测试
yarn workspace @drama-engine/server test
```

测试框架：Vitest。测试文件放在各包的 `src/__tests__/` 目录下。

## Git 规范

- 分支：`main`（稳定），`dev`（开发），`feat/*`，`fix/*`
- 提交格式：`type(scope): description`
  - `feat` / `fix` / `refactor` / `docs` / `chore` / `test`
  - 示例：`feat(canvas): add memory binding to storyboard nodes`
- PR 需通过 lint + type check

## Docker 开发

```bash
# 构建镜像
docker-compose build

# 启动服务
docker-compose up -d

# 查看日志
docker-compose logs -f

# 停止服务
docker-compose down
```

数据持久化：`data/projects` 和 `data/drama.db` 通过 volume 挂载到宿主机。
