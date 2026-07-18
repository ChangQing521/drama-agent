# DramaEngine

人机协同的 AI 短剧开源引擎。Agent 自动拆剧本、生分镜，用户在无限画布上精修，记忆系统保证长剧集角色一致性。

## Current Status

- **M1** (Project Foundation): Complete -- Express 5 server, SQLite schema, shared types
- **M2** (Agent Core): Complete -- Decision/Execution/Supervision agents, skill loader, Socket.IO
- **M3** (Canvas & Generation): Complete -- Pipeline runner, tail-frame service, image generation
- **M4** (Memory System): Planned -- ONNX embeddings, HNSW vector index, RAG retrieval
- **M5** (Frontend UI): Planned -- Vue 3 canvas, TDesign integration, real-time collaboration

## 技术栈

- **前端**: Vue 3.5 + TypeScript + Vite 5 + Vue Flow + TDesign Vue Next (已安装，尚未使用) + Socket.IO Client
- **后端**: Express 5 + TypeScript + SQLite + Knex.js + Socket.IO + Zod v4
- **记忆**: Planned for M4 (ONNX Runtime Web + HNSW 向量索引)
- **AI**: OpenAI-compatible API (fetch)
- **桌面**: Electron 40 (可选，核心逻辑浏览器可运行)
- **Monorepo**: Turborepo + Yarn Workspaces
- **协议**: MIT

## 目录结构

```
drama-engine/
├── apps/
│   ├── desktop/          # Electron 壳 (可选)
│   ├── web/              # Vue 3 前端
│   └── server/           # Express 5 后端
├── packages/
│   └── shared/           # 前后端共享类型和常量
├── data/                 # 运行时数据 (不入库)
│   ├── skills/           # Agent Skill Markdown 文件
│   └── projects/         # 项目资产
```

## 架构原则

1. **画布即 Agent，节点即记忆** — 画布节点携带记忆元数据，Agent 生成自动回写记忆
2. **三层 Agent**: 决策层(理解意图) → 执行层(干活) → 监督层(检查质量)
3. **三层记忆**: 短期消息 → 自动摘要 → RAG 向量检索
4. **本地优先**: 向量嵌入计划完全离线，数据不出本机 (Planned for M4)
5. **多提供商**: 通过 OpenAI-compatible API 统一接入多提供商，支持降级链

## 编码规范

### TypeScript

- `strict: true`，不允许 `any`（用 `unknown` + 类型守卫）
- 接口用 `interface`，联合类型用 `type`
- 文件名：`camelCase.ts`（工具/服务），`PascalCase.vue`（组件）
- 导出顺序：类型 → 常量 → 函数 → 默认导出

### Vue

- Composition API + `<script setup lang="ts">`
- Props 用 `defineProps<{}>()` 泛型语法
- Emits 用 `defineEmits<{}>()`
- 组件文件名 PascalCase：`StoryboardNode.vue`
- Composable 文件名 `use` 前缀：`useCanvas.ts`

### 命名

- 数据库表：`snake_case`（`storyboard_panels`）
- API 路径：`kebab-case`（`/api/storyboard-panels`）
- 变量/函数：`camelCase`
- 类/接口：`PascalCase`
- 常量：`UPPER_SNAKE_CASE`

### 错误处理

- 后端统一用 Zod 校验请求参数
- API 错误返回 `{ error: string, code: string }` 格式
- Agent 错误通过 Socket.IO 推送到前端，不阻塞主流程

## 数据库

- SQLite + Knex.js，迁移文件在 `apps/server/src/db/migrations/`
- 向量索引计划用 HNSW（Planned for M4）
- 不用 ORM，用 Knex query builder

## AI 接入

- 所有 AI 调用通过 OpenAI-compatible API (fetch)
- 提供商配置存在数据库 `o_setting` 表
- 支持降级链：主提供商失败 → 自动切换备用
- 视频/图像生成用轮询模式，状态通过 Socket.IO 推送

## Git 规范

- 分支：`main`（稳定），`dev`（开发），`feat/*`，`fix/*`
- 提交：`type(scope): description`
  - 类型：`feat` / `fix` / `refactor` / `docs` / `chore` / `test`
  - 示例：`feat(canvas): add memory binding to storyboard nodes`
- PR 需通过 lint + type check

## 开发命令

```bash
yarn dev              # 启动全部 (server + web)
yarn dev:server       # 仅启动后端
yarn dev:web          # 仅启动前端
yarn build            # 构建全部
yarn lint             # ESLint + TypeScript 检查
yarn test             # 运行测试
yarn db:migrate       # 运行数据库迁移
```

## 不做的事

- 不用 class 组件，不用 Options API
- 不在前端直接操作数据库
- 不把 API key 提交到 git
- 不用 `eval` / `vm2`（用安全的沙箱方案）
- 不在 Agent prompt 里硬编码业务逻辑（用外部 Skill 文件）
