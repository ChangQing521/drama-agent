# DramaEngine V1.0 设计文档

> 日期: 2026-07-01
> 状态: 待审核

## 1. 项目概述

### 1.1 定位

人机协同的 AI 短剧开源引擎。Agent 自动拆剧本、生分镜，用户在无限画布上精修，记忆系统保证长剧集角色一致性。

核心理念：**画布即 Agent，节点即记忆**。

### 1.2 目标用户

- **短剧创作者**：个人/小团队，需要快速出片，画布操控 + 一键生成是核心诉求
- **AI 开发者**：想在 DramaEngine 上二次开发，Agent 记忆系统 + 插件化架构是核心诉求

V1.0 以创作者体验为主，同时保证架构对开发者友好。

### 1.3 核心差异化

| 对比项 | LocalMiniDrama | Toonflow | DramaEngine |
|--------|---------------|----------|-------------|
| 交互模式 | 纯手动节点编排 | 全自动 Agent | 人机协同 |
| 记忆系统 | 无 | RAG（全表扫描） | RAG + HNSW 索引 |
| 画布体验 | 好 | 有但弱 | 记忆双向绑定 |
| Agent 可控性 | 无 Agent | 不可干预 | 实时对话干预 |

## 2. 技术栈

| 层级 | 技术 | 版本 |
|------|------|------|
| 前端框架 | Vue 3 + TypeScript + Vite | Vue 3.5+, Vite 5 |
| UI 库 | TDesign Vue Next | latest |
| 画布引擎 | @vue-flow/core + @dagrejs/dagre | Vue Flow 1.48+ |
| 状态管理 | Pinia（带持久化） | latest |
| 实时通信 | Socket.IO Client | 4.x |
| 后端框架 | Express 5 + TypeScript | Express 5 |
| 数据库 | SQLite + Knex.js | better-sqlite3 |
| 验证 | Zod v4 | latest |
| 向量嵌入 | @huggingface/transformers + ONNX | 3.8+ |
| 向量索引 | hnswlib-node | latest |
| AI 接入 | Vercel AI SDK v6 | latest |
| 桌面壳 | Electron | 40 |
| Monorepo | Turborepo + Yarn Workspaces | latest |
| 许可证 | MIT | — |

## 3. 架构设计

### 3.1 整体架构（混合架构）

```
┌─────────────────────────────────────────────────────────┐
│                    Electron 桌面壳                        │
│  ┌─────────────────────────────────────────────────────┐ │
│  │              前端 (Vue 3 + TS + Vite)               │ │
│  │                                                     │ │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │ │
│  │  │ 无限画布  │  │ 对话面板  │  │  任务时间线      │  │ │
│  │  │(Vue Flow) │  │(Chat UI) │  │ (Agent 进度)    │  │ │
│  │  └──────────┘  └──────────┘  └──────────────────┘  │ │
│  │                                                     │ │
│  │  Pinia 状态: canvas store + agent store + memory    │ │
│  │  画布操作 → 本地 Pinia 状态 → 零延迟                │ │
│  └────────────────────┬────────────────────────────────┘ │
│                       │ Socket.IO (实时) + REST (CRUD)   │
│  ┌────────────────────┴────────────────────────────────┐ │
│  │              后端 (Express 5 + TS)                   │ │
│  │                                                     │ │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │ │
│  │  │ 画布服务  │  │ Agent    │  │  AI 调度层       │  │ │
│  │  │(CRUD/持久化)│  │ 编排引擎  │  │ (10+ 提供商)   │  │ │
│  │  └──────────┘  └──────────┘  └──────────────────┘  │ │
│  │                                                     │ │
│  │  ┌──────────────────────────────────────────────┐   │ │
│  │  │         记忆系统                              │   │ │
│  │  │  SQLite + Knex + ONNX 嵌入 + HNSW 向量索引   │   │ │
│  │  └──────────────────────────────────────────────┘   │ │
│  └─────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘
```

数据流原则：
- 画布操作 → Pinia 本地状态 → debounce 持久化到后端 → 零延迟
- Agent 任务 → Socket.IO 流式推送 → 前端实时更新画布
- 记忆检索 → 后端计算 → 结果注入 Agent 上下文 → 用户可在画布查看

### 3.2 Agent 三层架构

```
用户输入: "生成第8集分镜，注意林小雨情绪要阴郁"
        ↓
┌──────────────────────────────────────────────────────┐
│  决策层 (DecisionAgent)                               │
│  - 解析用户意图 → 拆解子任务 → 派发给执行层           │
│  - 检索记忆注入上下文                                 │
│  - 审核监督层反馈 → 决定通过/重做                     │
│  - 系统提示: data/skills/decision/script_decision.md  │
│  - 禁止: 不能自己执行任务                             │
└──────────────────────┬──────────────────────────────┘
                       ↓
┌──────────────────────────────────────────────────────┐
│  执行层 (4 个专业子 Agent)                            │
│                                                      │
│  ScriptExecutor     → 解析导入的剧本，结构化存库      │
│  DirectorExecutor   → 导演规划：镜头语言/景别/节奏    │
│  StoryboardExecutor → 分镜生成：拆解为具体镜头        │
│  AssetExecutor      → 资产生成：角色立绘/场景/道具    │
│                                                      │
│  每个子 Agent = 一个 Vercel AI SDK tool()             │
│  各自有独立的 Skill Markdown 系统提示                 │
│  结果 → 写入数据库 + 写入记忆 + 推送画布更新         │
└──────────────────────┬──────────────────────────────┘
                       ↓
┌──────────────────────────────────────────────────────┐
│  监督层 (SupervisionAgent)                            │
│  - 检查: 角色一致性、剧情逻辑、镜头语言               │
│  - 输出: 审核报告 + 修改建议                          │
│  - 用户决定: [通过] [修改后通过] [重做]               │
└──────────────────────────────────────────────────────┘
```

Skill 文件系统：
- 所有 Agent 行为定义在 Markdown 文件中，不硬编码
- 路径: `data/skills/{agent_type}/{skill_name}.md`
- 支持运行时动态加载，用户可编辑修改 Agent 行为
- 支持美术风格 Skill (`art_skills/`) 和导演手册 Skill (`story_skills/`)

### 3.3 记忆系统

三层记忆架构：

| 层级 | 触发条件 | 说明 |
|------|---------|------|
| 短期记忆 | 每条消息自动 | 所有对话消息存入 memories 表 |
| 摘要记忆 | 20 条消息 / 4000 tokens / 一集完成（先到者触发） | LLM 压缩为 ≤500 字摘要 |
| RAG 语义检索 | 按需触发 | ONNX 嵌入 → HNSW 检索 top-K |

实体级记忆追踪四类实体：

| 实体 | 记忆内容 | 示例 |
|------|---------|------|
| 角色 | 性格、外貌、关系、情绪变化、口头禅 | "林小雨：黑长发、内向、怕黑" |
| 场景 | 地点描述、时间、氛围、关联角色 | "医院病房：白色墙壁、深夜" |
| 道具 | 外观、象征意义、出现场景 | "银色项链：母亲遗物" |
| 剧情线索 | 伏笔、悬念、已揭示/未揭示状态 | "林小雨失踪：第1集埋下" |

画布-记忆双向绑定：
- Agent 生成分镜时自动检索相关记忆 → 注入上下文 → 生成结果回写记忆
- 用户在画布上点击 📎 图标 → 侧边栏展示关联记忆 → 可手动修正
- 记忆节点（🧠）可在画布上独立显示，聚合某角色/场景的全部记忆

HNSW 向量索引：
- 模型: all-MiniLM-L6-v2 (384 维, fp16)
- 索引文件: `data/projects/{id}/vectors.hnsw`
- 10 万条记忆检索 ~5ms（vs Toonflow 全表扫描 ~5s）

## 4. 画布系统

### 4.1 节点类型

| 节点类型 | 图标 | 用途 | 可操作 |
|---------|------|------|--------|
| 剧集节点 | 📺 | 每集的容器 | 展开/折叠 |
| 分镜节点 | 🎬 | 核心节点，一个镜头 | 编辑描述、生成图像/视频 |
| 角色节点 | 👤 | 角色立绘 + 基本信息 | 编辑、关联分镜 |
| 场景节点 | 🏠 | 场景背景 + 描述 | 编辑、关联分镜 |
| 媒体节点 | 🖼️/🎥 | 生成的图像或视频 | 预览、替换 |
| 记忆节点 | 🧠 | 聚合展示某实体的全部记忆 | 查看、编辑、修正 |
| 首帧/尾帧 | ⏮️/⏭️ | 尾帧衔接 | 自动/手动 |

### 4.2 连线类型

| 连线 | 含义 | 样式 |
|------|------|------|
| 剧情流 | 分镜之间的剧情顺序 | 实线箭头 |
| 管道流 | 文字→图像→视频的生成链 | 虚线箭头，带状态色 |
| 记忆关联 | 节点与记忆之间的绑定 | 虚线，蓝色 |
| 尾帧衔接 | 上一镜末帧→下一镜首帧 | 实线，紫色 |

### 4.3 布局模式

| 模式 | 说明 | 适用场景 |
|------|------|---------|
| 垂直流水线 | 每集一行，分镜从左到右 | 默认 |
| 自由布局 | 用户手动拖拽 | 精细调整 |
| dagre 自动布局 | 根据连线自动排列 | 初始导入后 |

### 4.4 批量操作

- 框选多个分镜 → 创建 Workflow Group → 一键批量生成
- 右键菜单：生成图像 / 生成视频 / 跳过 / 重做 / 查看记忆
- 画布支持：缩放、平移、MiniMap、对齐辅助线

## 5. 数据模型

### 5.1 SQLite 表结构

**projects** - 项目
- id, name, description, cover_image, aspect_ratio, metadata, create_time, update_time

**scripts** - 剧本
- id, project_id, episode_number, title, content, structured_data(JSON), status
- 支持导入格式: 纯文本 (.txt)、Markdown (.md)、Word (.docx via mammoth)
- 结构化数据由 ScriptExecutor Agent 解析后写入

**characters** - 角色
- id, project_id, name, description, appearance, personality, image_url, metadata

**scenes** - 场景
- id, project_id, name, description, image_url, metadata

**props** - 道具
- id, project_id, name, description, image_url, metadata

**storyboards** - 分镜（核心表）
- id, script_id, episode_number, scene_number
- shot_type, camera_angle, camera_movement
- dialogue, narration, action, emotion, duration
- image_prompt, video_prompt, image_url, video_url
- first_frame_url, last_frame_url
- character_ids(JSON), scene_id, prop_ids(JSON)
- status, canvas_position(JSON), metadata

**memories** - 记忆
- id, isolation_key, type, role, name, content
- embedding(TEXT, JSON 序列化), related_message_ids(JSON)
- summarized, canvas_binding(JSON)
- isolation_key 格式: `{projectId}:{agentType}`（如 `proj_abc:storyboardAgent`）

**ai_providers** - AI 提供商配置
- id, name, category(text/image/video), config(JSON), api_key, is_default

**generation_tasks** - 生成任务
- id, project_id, storyboard_id, type, provider
- status, external_task_id, result_url, retry_count, error_message

**settings** - 用户设置
- key, value, update_time

### 5.2 HNSW 向量索引

- 不存 SQLite，独立二进制文件
- 路径: `data/projects/{id}/vectors.hnsw`
- 维度: 384 (all-MiniLM-L6-v2)
- 每个项目独立索引

## 6. AI 提供商路由

### 6.1 三层路由

```
请求 → ProviderRouter (按任务类型筛选+排序)
     → FallbackChain (主失败→自动切换下一个，最多重试 3 家)
     → Vercel AI SDK (统一接口)
```

### 6.2 提供商列表

| 类别 | 提供商 |
|------|--------|
| 文本 | Qwen (DashScope)、DeepSeek、OpenAI 兼容 |
| 图像 | DashScope、Kling、Gemini Imagen、Volcengine、NanoBanana |
| 视频 | Kling (含 Omni)、Volcengine Seedance 2.0、Vidu、Gemini Veo、Jimeng、xAI、Agnes |

### 6.3 超时策略

| 任务类型 | 超时时间 |
|---------|---------|
| 文本生成 | 2 分钟 |
| 图像生成 | 5 分钟 |
| 视频生成 | **48 小时** |
| 向量嵌入 | 30 秒 |

### 6.4 尾帧衔接

- ffmpeg 提取上一镜视频最后一帧
- 自动设为下一镜首帧参考图
- 确保镜头间视觉连续性

## 7. 部署方案

### 7.1 桌面端 (Electron)

- main.ts 启动 Express 后端 (端口 5679) + 打开 BrowserWindow
- 前端构建为静态文件，后端 serve
- 用户数据: `%APPDATA%/drama-engine/`
- 自动提取 ffmpeg

### 7.2 Docker

```dockerfile
FROM node:24-bookworm-slim
WORKDIR /app
COPY . .
RUN yarn install --production && yarn build
EXPOSE 5679
CMD ["node", "dist/server/app.js"]
```

### 7.3 打包输出

| 格式 | 平台 |
|------|------|
| NSIS Installer + Portable EXE | Windows |
| DMG | macOS |
| Docker Image | 服务器 |

## 8. 目录结构

详见 CLAUDE.md 中的完整目录树。

核心模块职责：

| 模块 | 职责 |
|------|------|
| apps/web | 画布渲染、用户交互、状态管理 |
| apps/server/routes | REST API，CRUD 操作 |
| apps/server/agents | 三层 Agent 编排、Skill 文件加载 |
| apps/server/memory | ONNX 嵌入、HNSW 索引、三层记忆 |
| apps/server/ai | 多提供商路由、降级链、API 调用 |
| apps/server/canvas | 画布持久化、流水线执行 |
| packages/shared | 前后端共享类型定义 |

## 9. V1.0 里程碑

| 阶段 | 时间 | 交付 |
|------|------|------|
| M1: 骨架 | 第 1-2 周 | Monorepo、Electron 壳、Express 后端、SQLite schema、Vue Flow 画布基础 |
| M2: 画布+流水线 | 第 3-4 周 | 分镜/角色/场景节点、手动流水线、多提供商接入、尾帧衔接 |
| M3: Agent 引擎 | 第 5-6 周 | 三层 Agent、Skill 文件、剧本解析、分镜自动生成 |
| M4: 记忆系统 | 第 7-8 周 | ONNX 嵌入、HNSW 存储、三层记忆、画布-记忆双向绑定 |
| M5: 打磨发布 | 第 9-10 周 | Docker 部署、Electron 打包、文档、V1.0 发布 |
