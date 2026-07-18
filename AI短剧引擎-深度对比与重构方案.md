# AI 短剧开源引擎：深度对比与下一代架构方案

> 基于源码级调研，2026-07-01

---

## 任务一：技术与生态多维度对比

### 项目概况

| 维度 | LocalMiniDrama (xuanyustudio) | Toonflow (HBAI-Ltd) |
|------|-------------------------------|----------------------|
| GitHub | xuanyustudio/LocalMiniDrama | HBAI-Ltd/Toonflow-app + Toonflow-web |
| Stars | ~750 | ~10,900 |
| License | **MIT** | **Apache-2.0** |
| 版本 | 1.2.7 | 1.1.8 |
| 定位 | 纯本地 AI 短剧/漫剧生成工具 | AI 短剧制作全闭环工作站 |

---

### 1. 核心架构与工作流设计

| 维度 | LocalMiniDrama | Toonflow |
|------|---------------|----------|
| **架构范式** | 纯本地节点流 — 用户手动编排，系统执行 | 三层 Agent 智能流 — AI 自主规划，用户审核 |
| **工作流引擎** | `@vue-flow/core` 无限画布 + 手动 Workflow Group | 决策层→执行层→监督层的分层 Agent 调度 |
| **用户交互模式** | 拖拽节点、框选批量执行、内联面板编辑 | 对话式交互，Agent 自动拆解任务，用户审批关键节点 |
| **流程控制权** | **用户完全掌控** — 每一步可跳过/重试/修改 | **Agent 主导** — 用户在监督层审核，不能干预执行过程 |
| **自动化程度** | 中等 — 提供"一键流水线"但本质是批量手动触发 | 高 — Agent 自动完成从剧本到分镜的全流程 |

**优劣分析：**

- **LocalMiniDrama 优势**：可视化节点流让用户对每个生成步骤有精确控制，适合需要精细调整的创作者。"看到什么就是什么"的心智模型极低。
- **LocalMiniDrama 劣势**：面对长剧集（50+ 集），手动编排每个镜头的工作量巨大，缺乏智能批量处理能力。
- **Toonflow 优势**：Agent 自动完成剧本骨架→改编策略→分镜表→面板生成的全链路，用户只需审核关键节点。适合"告诉 AI 我要什么，让它自己做"的工作流。
- **Toonflow 优势**：监督层 Agent 自动审查质量，减少人工逐帧检查。
- **Toonflow 劣势**：用户无法在执行过程中干预——如果 Agent 的分镜方向偏了，只能等整个阶段完成后重来。决策层被明确禁止接管执行层任务。

---

### 2. AI 与数据管理

| 维度 | LocalMiniDrama | Toonflow |
|------|---------------|----------|
| **模型接入** | 10+ 提供商直连（DashScope/Volcengine/Kling/Gemini/Vidu/xAI 等），OpenAI 兼容协议 | Vercel AI SDK v6 统一接入（OpenAI/Anthropic/Google/DeepSeek/xAI/MiniMax/智谱/通义） |
| **文本生成** | OpenAI 兼容 API + DeepSeek 适配层 | Vercel AI SDK 统一封装，原生支持 streaming |
| **图像生成** | 多提供商协议推断（DashScope/NanoBanana/Gemini/Volcengine/Kling） | 统一通过 AI SDK 调用 |
| **视频生成** | 最全面：DashScope/Gemini/Volcengine/Vidu/Kling(含Omni)/Jimeng/xAI/Agnes | 通过 AI SDK + 自定义 provider |
| **本地推理** | 支持 Ollama（文本） | **ONNX Runtime 本地推理**（`@huggingface/transformers`），用于向量嵌入 |
| **Agent 记忆** | ❌ 无 — 每次生成独立，无上下文记忆 | ✅ **三层记忆系统**：短期消息 → 自动摘要 → RAG 向量检索 |
| **长剧本记忆** | ❌ 无跨集记忆，每集独立生成 | ✅ `deepRetrieve` 两阶段检索：向量召回 + LLM 相关性过滤 |
| **Prompt 模板** | 135KB 的 `promptI18n.js`，硬编码在代码中 | Markdown Skill 文件系统，外部化存储在 `data/skills/`，支持运行时动态加载 |
| **上下文隔离** | 按项目隔离 | 按 `agentType + isolationKey` 隔离，支持多项目并行 |

**优劣分析：**

- **LocalMiniDrama 优势**：视频生成提供商覆盖最广（10+ 家），对国内用户尤其友好（可灵、即梦、Vidu 全支持）。用户可针对不同镜头选择最优提供商。
- **LocalMiniDrama 劣势**：完全没有 Agent 记忆，无法维持角色一致性。第 50 集的角色描述可能与第 1 集大相径庭。
- **Toonflow 优势**：ONNX 本地向量嵌入 + 三层记忆（消息/摘要/RAG）是核心竞争力。Agent 可以"记住"前 49 集的角色性格、情节线索，在生成第 50 集时保持一致性。
- **Toonflow 劣势**：RAG 实现有性能隐患——全表扫描 + JS 内存计算余弦相似度，无向量索引（HNSW/IVF），长项目会越来越慢。

---

### 3. 前端与工程化

| 维度 | LocalMiniDrama | Toonflow |
|------|---------------|----------|
| **语言** | **纯 JavaScript**（无 TypeScript） | **TypeScript 99.8%** |
| **前端框架** | Vue 3 + Vite | Vue 3.5 + Vite 5 |
| **UI 库** | Element Plus | TDesign Vue Next |
| **状态管理** | Pinia | Pinia（带持久化） |
| **画布引擎** | `@vue-flow/core` 1.48 | `@vue-flow/core` + `@dagrejs/dagre` 自动布局 |
| **视频编辑** | ❌ 无 | ✅ `@webav/av-canvas` + `vue-clip-track` |
| **实时通信** | ❌ 轮询（`useGenerationTaskSync.js`） | ✅ **Socket.IO 4.x** 实时流式推送 |
| **代码编辑** | ❌ | ✅ Monaco Editor |
| **国际化** | 中文为主，Prompt 有 i18n | 7 语言（中/英/繁/泰/越/日/俄） |
| **后端框架** | Express 4 | **Express 5** |
| **ORM/查询** | 原生 SQL（better-sqlite3） | **Knex.js** 查询构建器 |
| **验证层** | ❌ | ✅ **Zod v4** |
| **桌面壳** | Electron 28 | **Electron 40** |
| **部署方式** | Electron EXE（Windows 优先） | Electron + **Docker** + PM2 生产部署 |
| **后端端口** | 硬编码 5679 | 可配置 10588 |
| **测试** | 7 个窄单元测试 | ❌ 无测试框架 |
| **CI/CD** | 仅 release workflow | ❌ 无可见 CI |

**优劣分析：**

- **LocalMiniDrama 劣势**：纯 JavaScript + 无类型检查，在 2.3MB 代码量下维护风险高。`videoClient.js`（153KB）、`promptI18n.js`（135KB）等巨型文件是典型的"上帝对象"模式。
- **Toonflow 优势**：TypeScript + Zod + Knex 的工程化程度显著更高。Socket.IO 实时推送让 Agent 的思考过程对用户可见，体验远优于轮询。Docker 部署降低了服务器门槛。
- **Toonflow 劣势**：Dockerfile 默认用 `dev` 模式运行（`yarn dev` + nodemon），不适合生产环境。`vm2` 执行用户代码有已知安全漏洞且已停止维护。

---

### 4. 开源协议与商业化限制

| 维度 | LocalMiniDrama (MIT) | Toonflow (Apache-2.0) |
|------|---------------------|----------------------|
| **商用** | ✅ 完全自由，无需开源衍生作品 | ✅ 自由，但需保留版权声明和变更说明 |
| **修改分发** | ✅ 可闭源修改后分发 | ✅ 可闭源，但需注明修改部分 |
| **专利授权** | ❌ 无专利条款 | ✅ **明确的专利授权**， Contributors 自动授予专利使用权 |
| **商标** | ❌ 无商标保护 | ❌ 无商标保护 |
| **Copyleft** | ❌ 无 | ❌ 无 |
| **企业友好度** | ⭐⭐⭐⭐⭐ 最宽松 | ⭐⭐⭐⭐ 宽松，但 Apache 的专利条款对企业更规范 |
| **衍生项目风险** | 极低 — 任何人可 fork 后闭源商业化 | 低 — 需保留 NOTICE 文件，但不强制开源 |

**建议**：如果目标是最大化社区采用率和商业灵活性，**MIT 更优**。如果希望获得专利保护（特别是涉及 AI 模型专利），**Apache-2.0 更安全**。

---

### 5. 潜在痛点分析

#### 场景一：超长集数短剧（50+ 集）

| 痛点 | LocalMiniDrama | Toonflow |
|------|---------------|----------|
| **角色一致性** | ❌ 致命 — 无跨集记忆，每集独立生成，角色外貌/性格会漂移 | ✅ 有记忆系统，但依赖 RAG 质量 |
| **分镜编排** | ❌ 手动工作量线性增长，50集×每集10镜头=500个节点手动编排 | ✅ Agent 自动拆解，但决策层可能因上下文过长而"失忆" |
| **数据库性能** | ⚠️ SQLite 单连接写入，大量生成任务并发时可能阻塞 | ⚠️ 同样 SQLite，但用了 Knex 连接池，稍好 |
| **向量检索** | N/A | ⚠️ **全表扫描 + JS 内存计算**，50 集的 memories 表可能有数万行，每次检索加载全部到内存 |
| **Prompt 膨胀** | N/A | ⚠️ 50 集的摘要全部注入 system prompt，可能超出上下文窗口 |

#### 场景二：高频 API 失败（网络不稳/限流）

| 痛点 | LocalMiniDrama | Toonflow |
|------|---------------|----------|
| **重试机制** | ✅ 一键流水线内置最多 3 次自动重试，限流时自动等待 | ⚠️ 无可见的自动重试，依赖 Agent 检测失败后报告用户 |
| **断点续传** | ✅ 智能跳过已完成步骤，刷新后任务同步恢复 | ❌ 无 checkpoint 机制，阶段失败可能需要从头重来 |
| **任务状态持久化** | ✅ `useGenerationTaskSync.js` 轮询 + 恢复 | ⚠️ 依赖 WebSocket 连接，断线后状态不明确 |
| **多提供商降级** | ⚠️ 手动切换，但支持的提供商多 | ❌ 无 fallback，模型不可用直接报错 |

---

## 任务二：下一代 AI 短剧引擎 V1.0 架构方案

### 设计目标

> **"既拥有 Toonflow 强大的多 Agent 记忆和剧本拆解能力，又具备 LocalMiniDrama 极致的本地隐私保护和节点化控制手感"**

核心理念：**画布即 Agent，节点即记忆**。

---

### 1. 架构融合思路

#### 三层架构

```
┌─────────────────────────────────────────────────────────┐
│                    Electron 桌面壳                        │
│  ┌─────────────────────────────────────────────────────┐ │
│  │              前端层 (Vue 3 + TS + Vite)              │ │
│  │                                                     │ │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │ │
│  │  │ 无限画布  │  │ 对话面板  │  │  Agent 控制台    │  │ │
│  │  │(Vue Flow) │  │(Chat UI) │  │ (任务监控/审核)  │  │ │
│  │  └──────────┘  └──────────┘  └──────────────────┘  │ │
│  │         ↕ Socket.IO 实时流    ↕ REST API            │ │
│  └─────────────────────────────────────────────────────┘ │
│                          ↕ IPC                           │
│  ┌─────────────────────────────────────────────────────┐ │
│  │              后端层 (Express 5 + TS)                 │ │
│  │                                                     │ │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │ │
│  │  │ 画布服务  │  │ Agent    │  │  AI 调度层       │  │ │
│  │  │(CRUD/布局)│  │ 编排引擎  │  │ (多提供商路由)  │  │ │
│  │  └──────────┘  └──────────┘  └──────────────────┘  │ │
│  │         ↕                    ↕                      │ │
│  │  ┌──────────────────────────────────────────────┐   │ │
│  │  │         记忆与持久化层                        │   │ │
│  │  │  SQLite + Knex + 本地向量存储 (ONNX/HNSW)    │   │ │
│  │  └──────────────────────────────────────────────┘   │ │
│  └─────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

#### 关键融合策略

| 能力来源 | 融合方式 |
|---------|---------|
| Toonflow 的 Agent 分层 | 保留决策/执行/监督三层，但决策层增加"画布感知"能力 |
| Toonflow 的记忆系统 | ONNX 向量嵌入 + 三层记忆，但用 **HNSW 索引** 替代全表扫描 |
| LocalMiniDrama 的节点画布 | 保留 `@vue-flow/core` 无限画布，但节点增加"记忆绑定"元数据 |
| LocalMiniDrama 的多提供商 | 保留多提供商路由，但统一到 Vercel AI SDK 抽象层 |
| LocalMiniDrama 的尾帧衔接 | 保留 ffmpeg 尾帧提取，但作为 Agent 的自动化步骤而非手动操作 |

---

### 2. 核心模块划分

#### 目录结构

```
drama-engine/
├── apps/
│   ├── desktop/                    # Electron 壳
│   │   ├── main.ts                 # Electron 主进程
│   │   ├── preload.ts              # 预加载脚本
│   │   └── electron-builder.yml
│   ├── web/                        # Vue 3 前端
│   │   ├── src/
│   │   │   ├── views/
│   │   │   │   ├── CanvasView.vue          # 无限画布主视图
│   │   │   │   ├── AgentConsole.vue        # Agent 对话/控制台
│   │   │   │   ├── ProjectList.vue         # 项目管理
│   │   │   │   └── SettingsView.vue        # 全局设置
│   │   │   ├── components/
│   │   │   │   ├── canvas/                 # 画布节点组件
│   │   │   │   │   ├── StoryboardNode.vue  # 分镜节点
│   │   │   │   │   ├── CharacterNode.vue   # 角色节点
│   │   │   │   │   ├── MediaNode.vue       # 媒体节点
│   │   │   │   │   ├── MemoryNode.vue      # 🆕 记忆可视化节点
│   │   │   │   │   ├── AgentTaskNode.vue   # 🆕 Agent 任务节点
│   │   │   │   │   └── PipelineEdge.vue    # 管道连线
│   │   │   │   ├── agent/                  # Agent UI 组件
│   │   │   │   │   ├── ChatPanel.vue       # 对话面板
│   │   │   │   │   ├── TaskTimeline.vue    # 任务时间线
│   │   │   │   │   └── ReviewCard.vue      # 审核卡片
│   │   │   │   └── shared/
│   │   │   ├── composables/
│   │   │   │   ├── useCanvas.ts            # 画布状态管理
│   │   │   │   ├── useAgentSocket.ts       # Agent WebSocket
│   │   │   │   ├── useMemoryBinding.ts     # 🆕 记忆-画布双向绑定
│   │   │   │   └── usePipelineRunner.ts    # 流水线执行
│   │   │   └── stores/
│   │   │       ├── canvas.ts               # 画布状态 (Pinia)
│   │   │       ├── agent.ts                # Agent 状态
│   │   │       └── memory.ts               # 记忆状态
│   │   └── vite.config.ts
│   └── server/                     # Express 5 后端
│       ├── src/
│       │   ├── routes/             # REST API 路由
│       │   │   ├── canvas.ts       # 画布 CRUD
│       │   │   ├── agent.ts        # Agent 调度
│       │   │   ├── memory.ts       # 记忆查询
│       │   │   └── project.ts      # 项目管理
│       │   ├── agents/             # Agent 系统
│       │   │   ├── core/
│       │   │   │   ├── AgentOrchestrator.ts   # 🆕 Agent 编排器
│       │   │   │   ├── DecisionAgent.ts       # 决策层
│       │   │   │   ├── SupervisionAgent.ts    # 监督层
│       │   │   │   └── AgentContext.ts         # Agent 上下文
│       │   │   ├── executors/                 # 执行层 Agent
│       │   │   │   ├── ScriptExecutor.ts      # 剧本执行
│       │   │   │   ├── StoryboardExecutor.ts  # 分镜执行
│       │   │   │   ├── AssetExecutor.ts       # 资产执行
│       │   │   │   └── VideoExecutor.ts       # 视频执行
│       │   │   └── skills/                    # Markdown Skill 文件
│       │   │       ├── decision/
│       │   │       ├── execution/
│       │   │       └── supervision/
│       │   ├── memory/             # 🆕 记忆系统
│       │   │   ├── MemoryManager.ts          # 记忆管理器
│       │   │   ├── EmbeddingEngine.ts        # ONNX 嵌入引擎
│       │   │   ├── VectorStore.ts            # 🆕 HNSW 向量存储
│       │   │   ├── Summarizer.ts             # 自动摘要
│       │   │   └── Retriever.ts              # RAG 检索器
│       │   ├── canvas/             # 画布服务
│       │   │   ├── CanvasService.ts          # 画布 CRUD
│       │   │   ├── LayoutEngine.ts           # 自动布局 (dagre)
│       │   │   └── PipelineRunner.ts         # 流水线执行器
│       │   ├── ai/                 # AI 调度层
│       │   │   ├── AIProvider.ts             # 统一提供商接口
│       │   │   ├── ProviderRouter.ts         # 多提供商路由
│       │   │   ├── providers/
│       │   │   │   ├── dashscope.ts
│       │   │   │   ├── volcengine.ts
│       │   │   │   ├── kling.ts
│       │   │   │   ├── gemini.ts
│       │   │   │   └── ollama.ts             # 本地模型
│       │   │   └── FallbackChain.ts          # 🆕 降级链
│       │   ├── db/                 # 数据库
│       │   │   ├── migrations/
│       │   │   ├── schema.ts                 # Knex schema
│       │   │   └── seed.ts
│       │   └── utils/
│       │       ├── ffmpeg.ts
│       │       ├── prompts/                  # Prompt 模板（外部化）
│       │       └── i18n/
│       └── package.json
├── packages/
│   ├── shared/                     # 前后端共享类型
│   │   ├── types/
│   │   │   ├── canvas.ts           # 画布节点/边类型
│   │   │   ├── agent.ts            # Agent 消息类型
│   │   │   ├── memory.ts           # 记忆类型
│   │   │   └── project.ts          # 项目类型
│   │   └── constants/
│   └── config/                     # 共享配置
│       └── providers.ts            # AI 提供商配置
├── data/                           # 运行时数据
│   ├── models/                     # ONNX 模型
│   ├── skills/                     # Skill Markdown 文件
│   ├── projects/                   # 项目资产
│   └── drama.db                    # SQLite 数据库
├── docker/
│   ├── Dockerfile
│   └── docker-compose.yml
├── package.json                    # Monorepo 根
├── turbo.json                      # Turborepo 配置
└── tsconfig.json
```

#### 核心服务拆分

| 服务 | 职责 | 关键接口 |
|------|------|---------|
| **AgentOrchestrator** | 管理决策/执行/监督三层 Agent 的生命周期和调度 | `dispatch(task)`, `review(stage)`, `approve(result)` |
| **MemoryManager** | 管理三层记忆（消息/摘要/RAG），提供存取接口 | `store(msg)`, `retrieve(query)`, `deepRetrieve(keyword)` |
| **VectorStore** | HNSW 向量索引，替代全表扫描 | `insert(id, vector)`, `search(query, topK)`, `delete(id)` |
| **CanvasService** | 画布节点/边的 CRUD、布局持久化 | `getNodes(projectId)`, `updateLayout(nodes)`, `createEdge(...)` |
| **PipelineRunner** | 执行画布上的 Workflow Group | `runGroup(groupId)`, `pause()`, `resume()`, `retry(step)` |
| **ProviderRouter** | 多 AI 提供商路由 + 降级链 | `route(task)`, `fallback(error)`, `getProviders()` |
| **EmbeddingEngine** | ONNX 本地向量嵌入 | `embed(text)`, `embedBatch(texts)` |

---

### 3. "记忆与画布"缝合方案（核心难点）

这是整个架构的核心创新点：**将 Agent 的上下文记忆体与无限画布的可视化节点进行双向绑定**。

#### 3.1 数据模型设计

```typescript
// 画布节点扩展 — 携带记忆元数据
interface DramaNode {
  id: string;
  type: 'storyboard' | 'character' | 'scene' | 'media' | 'memory' | 'agent-task';
  position: { x: number; y: number };
  data: Record<string, any>;

  // 🆕 记忆绑定元数据
  memoryBinding?: {
    // 该节点关联的记忆 ID 列表
    linkedMemoryIds: string[];
    // 该节点产生的记忆 ID（生成后回填）
    producedMemoryIds: string[];
    // Agent 在处理此节点时的上下文快照
    agentContext?: {
      decisionAgentId: string;
      executionAgentId: string;
      usedMemories: string[];  // 实际检索到的记忆 ID
    };
  };
}

// 记忆条目 — 携带画布关联
interface MemoryEntry {
  id: string;
  isolationKey: string;       // 项目隔离
  type: 'message' | 'summary' | 'entity' | 'scene_context';
  role: 'user' | 'assistant' | 'system' | 'agent';
  content: string;
  embedding: Float32Array;    // ONNX 嵌入向量

  // 🆕 画布关联元数据
  canvasBinding?: {
    sourceNodeId?: string;     // 产生此记忆的画布节点
    linkedNodeIds: string[];   // 此记忆影响的画布节点
    chapter?: number;          // 所属集数
    scene?: number;            // 所属场次
    characterIds?: string[];   // 关联角色 ID
  };

  summarized: boolean;
  createTime: number;
}
```

#### 3.2 双向绑定机制

```
                    ┌─────────────────────────┐
                    │     无限画布 (前端)       │
                    │                         │
                    │  ┌─────┐    ┌─────┐    │
                    │  │分镜A │───→│分镜B │    │
                    │  │ 📎3  │    │ 📎5  │    │  📎 = 关联记忆数
                    │  └──┬──┘    └──┬──┘    │
                    │     │          │        │
                    └─────┼──────────┼────────┘
                          │ Socket.IO │
                    ┌─────┼──────────┼────────┐
                    │     ↓          ↓        │
                    │  ┌──────────────────┐   │
                    │  │   MemoryBridge   │   │  ← 核心桥接服务
                    │  │                  │   │
                    │  │  syncToCanvas()  │   │  记忆 → 画布
                    │  │  syncToMemory()  │   │  画布 → 记忆
                    │  └────────┬─────────┘   │
                    │           │              │
                    │  ┌────────↓─────────┐   │
                    │  │  MemoryManager   │   │
                    │  │                  │   │
                    │  │  ┌────────────┐  │   │
                    │  │  │ VectorStore│  │   │
                    │  │  │  (HNSW)    │  │   │
                    │  │  └────────────┘  │   │
                    │  │  ┌────────────┐  │   │
                    │  │  │ Summarizer │  │   │
                    │  │  └────────────┘  │   │
                    │  └──────────────────┘   │
                    │        后端             │
                    └─────────────────────────┘
```

#### 3.3 双向绑定的三条数据流

**流 1：Agent 生成 → 记忆写入 → 画布更新**

当 Agent 处理一个分镜节点时：

```typescript
// AgentOrchestrator 中的处理流程
async function processStoryboardNode(nodeId: string) {
  // 1. 从画布获取节点数据
  const node = await canvasService.getNode(nodeId);

  // 2. 检索相关记忆（自动注入 Agent 上下文）
  const memories = await memoryManager.retrieve({
    query: `${node.data.description} ${node.data.dialogue}`,
    isolationKey: projectId,
    topK: 5,
    filter: {
      // 优先检索同角色、同场景的记忆
      characterIds: node.data.characterIds,
      chapter: { max: node.data.chapter }  // 只看前面的集数
    }
  });

  // 3. Agent 执行，记忆作为上下文注入
  const result = await decisionAgent.execute({
    task: 'generate_storyboard',
    nodeData: node.data,
    context: memories  // ← 记忆注入
  });

  // 4. 将 Agent 输出写入记忆
  const memoryId = await memoryManager.store({
    type: 'entity',
    content: JSON.stringify(result),
    isolationKey: projectId,
    canvasBinding: {
      sourceNodeId: nodeId,
      chapter: node.data.chapter,
      scene: node.data.scene,
      characterIds: node.data.characterIds
    }
  });

  // 5. 更新画布节点的记忆关联
  await canvasService.updateNodeMemoryBinding(nodeId, {
    producedMemoryIds: [memoryId],
    agentContext: {
      usedMemories: memories.map(m => m.id)
    }
  });

  // 6. 通过 Socket.IO 推送画布更新
  io.to(projectId).emit('node:memory-updated', {
    nodeId,
    memoryCount: memories.length + 1
  });
}
```

**流 2：画布编辑 → 记忆更新**

当用户在画布上手动修改一个分镜时：

```typescript
// 前端 composables/useMemoryBinding.ts
export function useMemoryBinding() {
  const socket = useAgentSocket();

  // 监听画布节点编辑事件
  function onNodeEdited(nodeId: string, newData: any) {
    // 通知后端更新关联记忆
    socket.emit('canvas:node-edited', {
      nodeId,
      newData,
      // 标记哪些字段被修改了，后端只更新对应记忆
      changedFields: diff(oldData, newData)
    });
  }

  // 监听记忆更新，刷新画布上的记忆指示器
  socket.on('memory:updated', ({ nodeId, memoryDelta }) => {
    // 更新节点上的记忆计数徽章
    updateNodeMemoryBadge(nodeId, memoryDelta);
  });

  return { onNodeEdited };
}
```

**流 3：记忆检索 → 画布高亮**

当用户在画布上查看某个节点的记忆上下文时：

```typescript
// 前端组件 MemoryNode.vue
// 当用户点击节点上的 📎 图标时
async function showMemoryContext(nodeId: string) {
  // 1. 从后端获取该节点的关联记忆
  const memories = await api.get(`/memory/node/${nodeId}`);

  // 2. 在画布上高亮所有关联节点
  const linkedNodeIds = memories.flatMap(m => m.canvasBinding?.linkedNodeIds || []);
  highlightNodes(linkedNodeIds, 'memory-context');

  // 3. 在侧边栏显示记忆详情
  memoryPanel.value = {
    nodeId,
    memories,
    // 按时间线排列，标注哪些来自 Agent、哪些来自用户编辑
    timeline: buildMemoryTimeline(memories)
  };
}
```

#### 3.4 记忆可视化节点 (MemoryNode)

在画布上新增一种特殊节点类型——**记忆节点**，用于可视化 Agent 的记忆网络：

```
┌──────────────────────────────────────────────────┐
│  画布视图                                        │
│                                                  │
│  ┌──────────┐     ┌──────────┐                   │
│  │ 分镜 S1-1│────→│ 分镜 S1-2│────→ ...          │
│  │ 📎 3 记忆 │     │ 📎 5 记忆 │                   │
│  └────┬─────┘     └────┬─────┘                   │
│       │                │                         │
│       ↓                ↓                         │
│  ┌─────────────────────────┐                     │
│  │    🧠 记忆节点 (可折叠)   │                     │
│  │                         │                     │
│  │  角色: 林小雨             │                     │
│  │  ├─ 性格: 内向、善良      │  ← 来自第1集摘要    │
│  │  ├─ 外貌: 黑长发、白裙    │  ← 来自角色设定     │
│  │  ├─ 关系: 与陈浩是青梅竹马 │  ← 来自第3集剧情    │
│  │  └─ 当前状态: 失踪中      │  ← 来自第8集分镜    │
│  │                         │                     │
│  │  [查看全部] [编辑记忆]    │                     │
│  └─────────────────────────┘                     │
│                                                  │
└──────────────────────────────────────────────────┘
```

记忆节点的特殊之处：
- **自动生成**：Agent 在处理分镜时自动创建，用户也可手动添加
- **聚合展示**：将分散的记忆条目按实体（角色/场景/情节）聚合
- **可编辑**：用户可以直接编辑记忆节点中的内容，修正 Agent 的"记忆偏差"
- **连接线**：通过连线显示记忆的来源和影响关系

#### 3.5 HNSW 向量索引方案

替代 Toonflow 的全表扫描：

```typescript
// packages/server/src/memory/VectorStore.ts
import { HierarchicalNSW } from 'hnswlib-node';

export class VectorStore {
  private index: HierarchicalNSW;
  private idMap: Map<number, string> = new Map();  // 内部序号 → 记忆 ID

  constructor(dimensions: number = 384) {
    // all-MiniLM-L6-v2 输出 384 维向量
    this.index = new HierarchicalNSW('cosine', dimensions);
    this.index.initIndex(/* maxElements */ 100_000);
  }

  async insert(id: string, vector: Float32Array): Promise<void> {
    const internalId = this.idMap.size;
    this.idMap.set(internalId, id);
    this.index.addPoint(Array.from(vector), internalId);
  }

  async search(query: Float32Array, topK: number = 5): Promise<Array<{ id: string; score: number }>> {
    const result = this.index.searchKnn(Array.from(query), topK);
    return result.neighbors.map((internalId, i) => ({
      id: this.idMap.get(internalId)!,
      score: 1 - result.distances[i]  // cosine distance → similarity
    }));
  }

  // 持久化到磁盘
  async save(path: string): Promise<void> {
    this.index.writeIndex(path);
  }

  async load(path: string): Promise<void> {
    this.index.readIndex(path);
  }
}
```

**性能对比**：

| 指标 | Toonflow (全表扫描) | 新引擎 (HNSW) |
|------|-------------------|--------------|
| 1000 条记忆检索 | ~50ms（加载+计算） | ~1ms |
| 10,000 条记忆检索 | ~500ms | ~2ms |
| 100,000 条记忆检索 | ~5s（可能 OOM） | ~5ms |
| 内存占用 | 全部加载到内存 | 索引常驻，按需加载 |

---

### 4. 技术栈选型总结

| 层级 | 技术选择 | 理由 |
|------|---------|------|
| 桌面壳 | Electron 40 | 跨平台，与 Toonflow 对齐 |
| 前端框架 | Vue 3.5 + TypeScript + Vite 5 | 两个项目都用 Vue，社区生态成熟 |
| UI 库 | TDesign Vue Next | 比 Element Plus 更现代，Toonflow 验证过 |
| 画布引擎 | `@vue-flow/core` + `@dagrejs/dagre` | 两个项目都用 Vue Flow，dagre 提供自动布局 |
| 状态管理 | Pinia（带持久化） | 两个项目都用 |
| 实时通信 | Socket.IO 4.x | Toonflow 验证过，比轮询体验好 100 倍 |
| 后端框架 | Express 5 + TypeScript | Toonflow 验证过 |
| 数据库 | SQLite + Knex.js | 本地优先，无需外部依赖 |
| 向量索引 | **hnswlib-node** | 替代全表扫描，C++ 实现，性能极高 |
| 本地嵌入 | `@huggingface/transformers` + ONNX | Toonflow 验证过，完全离线 |
| AI 接入 | Vercel AI SDK v6 | 统一多提供商，原生 streaming |
| 视频编辑 | `@webav/av-canvas` + `vue-clip-track` | Toonflow 验证过 |
| Monorepo | Turborepo + Yarn workspaces | 前后端 + 共享包统一管理 |
| 部署 | Electron + Docker + PM2 | 覆盖桌面/服务器/容器三种场景 |
| 协议 | **MIT** | 最大化社区采用率 |

---

### 5. V1.0 里程碑规划

| 阶段 | 时间 | 核心交付 |
|------|------|---------|
| **M1: 骨架搭建** | 第 1-2 周 | Monorepo 搭建、Electron 壳、Express 5 后端、SQLite schema、Vue Flow 画布基础 |
| **M2: 画布 + 流水线** | 第 3-4 周 | 分镜/角色/媒体节点、手动流水线执行、多提供商 AI 接入、尾帧衔接 |
| **M3: Agent 引擎** | 第 5-6 周 | 三层 Agent 架构、Skill 文件系统、剧本自动拆解、分镜自动生成 |
| **M4: 记忆系统** | 第 7-8 周 | ONNX 嵌入、HNSW 向量存储、三层记忆、画布-记忆双向绑定 |
| **M5: 打磨发布** | 第 9-10 周 | Docker 部署、Electron 打包、i18n、文档、V1.0 发布 |

---

### 6. 与两个上游项目的关系

本项目定位为**独立的新开源项目**，而非 fork。原因：

1. **架构差异太大**：从 JavaScript 到 TypeScript、从轮询到 WebSocket、从全表扫描到 HNSW，几乎重写了每一层
2. **设计理念不同**：LocalMiniDrama 是"工具"（用户编排），Toonflow 是"Agent"（AI 主导），本项目是"协作"（人机协同）
3. **代码复用有限**：两个项目的代码结构、命名风格、依赖版本差异巨大，直接 fork 的技术债远大于收益

但会**积极向上游贡献**：
- 向 LocalMiniDrama 贡献 TypeScript 迁移方案和 Agent 记忆系统
- 向 Toonflow 贡献 HNSW 向量索引和画布可视化方案
