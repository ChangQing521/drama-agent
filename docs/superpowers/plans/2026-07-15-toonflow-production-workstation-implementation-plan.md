# Drama Agent 制作工作站实现计划

日期：2026-07-15
对应设计：[制作工作站改进设计](../specs/2026-07-15-toonflow-production-workstation-design.md)
状态：待执行

## 目标与范围

按“稳定性基线 → 制作工作台 → 资产与分镜一致性 → 可扩展生态能力”的顺序实施。核心交付是一个可审核、可恢复、可批量执行的短剧生产流程：

```text
导入剧本 → Agent 生成计划 → 用户审核 → 提取资产 → 生成分镜 → 批量生成 → 任务可恢复
```

本计划不包含已删除的“生产交付闭环”：不新增视频合并、字幕、音频绑定、时间线剪辑或最终视频交付界面。已有图片、视频生成任务仍被纳入统一任务中心，但不扩展为交付产品。

## 实施原则

- 只新增迁移，绝不重写或修改已执行迁移。
- 所有可恢复状态先持久化，再执行外部 AI 请求。
- 先建立后端契约与测试，再迁移前端页面。
- 保留现有 REST、Socket、Vue Flow、HNSW 和提供商降级能力；通过适配层演进，不做一次性重写。
- 每项任务只提交该任务列出的文件；不包含工作区已有的无关改动。
- 旧的 `2026-07-09-ai-drama-studio-frontend-rebuild.md` 可作为视觉和组件参考；本计划以本设计的状态机、任务中心和范围约束为准。

## 目标结构

```text
apps/server/src/
  production/
    ProductionRunService.ts
    ProductionRunRepository.ts
    ProductionRunExecutor.ts
    TaskService.ts
    taskTypes.ts
  routes/
    productionRuns.ts
    tasks.ts
  agents/
    core/
      AgentOrchestrator.ts
      SupervisionAgent.ts
  memory/
    MemoryManager.ts
    Summarizer.ts
  db/migrations/
    006_production_runs.ts
    007_unified_tasks.ts
    008_asset_versions.ts
    009_skill_profiles.ts

apps/web/src/
  domain/
    production.ts
    tasks.ts
    assets.ts
  stores/
    productionRuns.ts
    tasks.ts
    projectContext.ts
  components/
    TaskDrawer.vue
    RunPlanReview.vue
    EpisodeFilter.vue
  rooms/
    overview/ProjectOverviewRoom.vue
    scripts/ScriptsRoom.vue
    assets/AssetsRoom.vue
    storyboards/StoryboardsRoom.vue
    tasks/TasksRoom.vue
    assistant/AssistantRoom.vue
```

## 阶段 0：稳定性基线

### 任务 1：修复记忆隔离与摘要索引

**目的：** 让同一项目的 Agent 能稳定命中应访问的记忆，且摘要参与 HNSW 检索。

**文件：**

- 修改：`apps/server/src/memory/MemoryManager.ts`
- 修改：`apps/server/src/memory/Summarizer.ts`
- 修改：`apps/server/src/memory/Retriever.ts`
- 修改：`apps/server/src/routes/memory.ts`
- 修改：`apps/server/src/agents/core/AgentOrchestrator.ts`
- 创建：`apps/server/src/memory/__tests__/MemoryManager.test.ts`
- 创建：`apps/server/src/memory/__tests__/Summarizer.test.ts`

**实施步骤：**

1. 定义唯一的 isolation-key 构造函数，使用 `projectId:scope[:agentType][:episode]` 语义，禁止各模块自行拼接字符串。
2. 为 `storeMessage` 增加显式隔离范围参数；路由传入的 `isolationKey` 必须实际生效，且与项目 ID 校验一致。
3. Agent 编排器只检索当前 Run 的项目级生产记忆和与执行器匹配的 Agent 记忆，不再查询永远不会写入的 `orchestrator` 范围。
4. 摘要落库后立即加入对应项目 HNSW 索引；索引失败时将摘要标记为待索引并记录错误。
5. 深度检索先在摘要集合中召回，再展开原始消息；查询不足时回退到普通检索。

**验证：**

- 同一项目的脚本 Agent 与导演 Agent 不串记忆；不同项目绝不串记忆。
- 摘要可以被相似查询命中并展开原始消息。
- 自定义 isolation key 的 API 存取一致。

### 任务 2：收紧监督失败策略并按产物选择规则

**目的：** 消除监督服务异常时自动放行，以及所有产物共用脚本检查规则的问题。

**文件：**

- 修改：`apps/server/src/agents/core/SupervisionAgent.ts`
- 修改：`apps/server/src/agents/core/AgentOrchestrator.ts`
- 修改：`apps/server/src/agents/core/schemas.ts`
- 修改：`data/skills/supervision/script_supervision.md`
- 创建：`data/skills/supervision/asset_supervision.md`
- 创建：`data/skills/supervision/storyboard_supervision.md`
- 创建：`data/skills/supervision/generation_supervision.md`
- 修改：`apps/server/src/agents/core/schemas.test.ts`
- 创建：`apps/server/src/agents/core/SupervisionAgent.test.ts`

**实施步骤：**

1. 为 `script`、`asset`、`storyboard`、`generation` 建立显式监督规则映射。
2. 将监督结论统一为 `pass`、`revise`、`manual_review`、`technical_failure`，保留现有 `reject` 的兼容转换。
3. 监督调用、JSON 解析或规则加载失败时返回 `technical_failure`；执行结果保留，但不得视为通过。
4. 编排器在 `manual_review` 和 `technical_failure` 时停止依赖步骤，等待 Run 层决定重试、人工确认或取消。
5. 监督输出必须带可操作的问题项和建议；不完整输出视为技术失败。

**验证：**

- 每类任务加载正确的监督 Skill。
- 监督模型不可用时不会把任务标记为 approved。
- `revise` 最多使用配置的重试次数，超限后进入人工确认。

### 任务 3：为 Agent 生命周期提供实时事件钩子

**目的：** 让 Socket 事件在真实执行时发出，而非在整次执行结束后回放。

**文件：**

- 修改：`apps/server/src/agents/core/AgentOrchestrator.ts`
- 修改：`apps/server/src/routes/agent.ts`
- 创建：`apps/server/src/agents/core/AgentExecutionEvents.ts`
- 修改：`apps/server/src/__tests__/agent.test.ts`
- 创建：`apps/server/src/agents/core/AgentOrchestrator.test.ts`

**实施步骤：**

1. 定义事件接口：计划生成、任务开始、任务结果、监督开始、监督结果、会话完成和会话失败。
2. `executeAgent` 接受事件观察器，并在决策、每个任务、每轮监督的实际时点调用。
3. 路由把观察器转为 Socket 事件；保持旧事件名一段兼容期，同时添加包含 `sessionId` 和事件序号的结构化载荷。任务 6 落地后在同一载荷加入 `runId`。
4. 事件不承载完整提示词或 API 密钥；此阶段只提供安全的输出预览，完整输入输出留待任务 6 的 Run 查询接口提供。

**验证：**

- 模拟两个串行任务时，第二个 `task_started` 不会早于第一个结束。
- 前端断开后，服务端执行不受影响。
- 事件顺序能重建一次完整执行过程。

## 阶段 1：Production Run 与制作工作台

### 任务 4：新增 Production Run 持久化模型

**目的：** 为 Agent 计划、审核、步骤状态和事件历史提供数据库事实来源。

**文件：**

- 创建：`apps/server/src/db/migrations/006_production_runs.ts`
- 修改：`apps/server/src/db/__tests__/schema.test.ts`
- 修改：`packages/shared/src/agent.ts`
- 创建：`packages/shared/src/production.ts`
- 修改：`packages/shared/src/index.ts`

**数据模型：**

- `production_runs`：项目、用户输入、状态、计划快照、审核信息、当前步骤、错误和时间戳。
- `production_run_steps`：步骤类型、依赖、输入输出快照、状态、重试数、任务关联和错误。
- `production_run_events`：单调递增序号、事件类型、公开载荷、创建时间。

**约束：**

- 状态只允许 `pending`、`awaiting_approval`、`running`、`paused`、`success`、`failed`、`cancelled`。
- 所有步骤和事件通过外键级联删除；对项目、状态、Run ID 与事件序号建立索引。
- 计划、步骤和事件载荷使用 JSON，但关键检索字段必须是独立列。

**验证：**

- 迁移可在全新测试数据库上执行与回滚。
- 不能插入不存在项目的 Run。
- 同一 Run 的事件序号唯一且递增。

### 任务 5：实现 Run 仓储、状态机和恢复执行器

**目的：** 将当前一次性的 Agent 调用迁移为“计划—审核—执行—恢复”的持久化工作流。

**文件：**

- 创建：`apps/server/src/production/taskTypes.ts`
- 创建：`apps/server/src/production/ProductionRunRepository.ts`
- 创建：`apps/server/src/production/ProductionRunService.ts`
- 创建：`apps/server/src/production/ProductionRunExecutor.ts`
- 修改：`apps/server/src/agents/core/AgentOrchestrator.ts`
- 修改：`apps/server/src/index.ts`
- 创建：`apps/server/src/production/__tests__/ProductionRunService.test.ts`
- 创建：`apps/server/src/production/__tests__/ProductionRunExecutor.test.ts`

**实施步骤：**

1. 创建 Run 时仅执行决策层，持久化计划和步骤，状态进入 `awaiting_approval`。
2. 批准后由执行器按依赖关系推进可执行步骤；失败、人工确认或暂停时不推进后续依赖步骤。
3. 每次状态变更先在事务中写 Run、步骤和事件，再调用执行器或外部生成服务。
4. 支持批准、拒绝、暂停、恢复、取消和指定步骤重试；拒绝保留计划和审计记录。
5. 服务启动时恢复 `running` Run：对已有外部任务只查询状态，不重复提交；对未提交步骤重新排队。

**验证：**

- 计划未批准时绝不执行资产或分镜任务。
- 服务器在步骤执行期间重启后可从持久化状态恢复。
- 重试只创建新的尝试记录，不覆盖此前输出。
- 取消阻止未提交步骤继续执行。

### 任务 6：建立 Run API、Socket 回放与前端契约

**目的：** 让前端能创建、审核、控制和恢复生产运行。

**文件：**

- 创建：`apps/server/src/routes/productionRuns.ts`
- 修改：`apps/server/src/app.ts`
- 修改：`apps/server/src/utils/socket-emit.ts`
- 创建：`apps/server/src/__tests__/productionRuns.test.ts`
- 创建：`apps/web/src/domain/production.ts`
- 修改：`apps/web/src/api/client.ts`
- 创建：`apps/web/src/api/productionRuns.ts`
- 创建：`apps/web/src/stores/productionRuns.ts`
- 创建：`apps/web/src/stores/__tests__/productionRuns.test.ts`

**API：**

- `POST /api/production-runs`：创建并返回待审核计划。
- `GET /api/production-runs/:id`：返回 Run、步骤和当前状态。
- `GET /api/production-runs/:id/events?after=`：用于断线补齐事件。
- `POST /api/production-runs/:id/approve`、`reject`、`pause`、`resume`、`cancel`。
- `POST /api/production-runs/:id/steps/:stepId/retry`。

**Socket：**

- 发送 `production:run-event`，载荷包含 `runId`、事件序号、类型和公开数据。
- 前端以事件序号去重；重连后先拉取缺失事件，再监听实时事件。

**验证：**

- API 拒绝非法状态转换。
- 客户端 store 能把乱序或重复事件合并成正确状态。
- 刷新页面后能重新装载 Run 并继续显示进度。

### 任务 7：统一生成任务与流水线任务的查询视图

**目的：** 保留现有 `generation_tasks`、`pipeline_runs` 能力，同时为任务中心提供统一读取、取消和重试接口。

**文件：**

- 创建：`apps/server/src/db/migrations/007_unified_tasks.ts`
- 创建：`apps/server/src/production/TaskService.ts`
- 创建：`apps/server/src/routes/tasks.ts`
- 修改：`apps/server/src/routes/generation.ts`
- 修改：`apps/server/src/routes/pipeline.ts`
- 修改：`apps/server/src/canvas/PipelineRunner.ts`
- 修改：`apps/server/src/ai/imageService.ts`
- 修改：`apps/server/src/ai/videoService.ts`
- 修改：`apps/server/src/app.ts`
- 创建：`apps/server/src/production/__tests__/TaskService.test.ts`
- 创建：`apps/server/src/__tests__/tasks.test.ts`

**实现策略：**

1. 新增 `work_tasks` 作为统一任务投影，不迁移或删除历史 `generation_tasks` 和 `pipeline_runs`。
2. 每个生成任务、流水线步骤和 Production Run 步骤在创建时关联一个 `work_tasks` 记录。
3. `work_tasks` 记录类型、状态、进度、项目、集数、资产、分镜、Run、供应商、模型、外部任务 ID、幂等键和错误信息。
4. 任务中心统一查询 `work_tasks`；取消与重试委派给原始任务服务，避免复制生成逻辑。
5. 成功与失败项独立更新；批处理不因单项失败回滚已成功项。

**验证：**

- 图片、视频、流水线和 Agent 步骤都能在同一查询结果中出现。
- 同一幂等键不会创建重复外部请求。
- 取消只影响允许取消的活动任务。

### 任务 8：搭建工作台外壳、项目上下文和任务抽屉

**目的：** 把前端从孤立页面组织为同一个项目生产空间。

**文件：**

- 创建：`apps/web/src/domain/tasks.ts`
- 创建：`apps/web/src/stores/projectContext.ts`
- 创建：`apps/web/src/stores/tasks.ts`
- 创建：`apps/web/src/components/EpisodeFilter.vue`
- 创建：`apps/web/src/components/TaskDrawer.vue`
- 创建：`apps/web/src/components/SignalStrip.vue`
- 创建：`apps/web/src/app/StudioShell.vue`
- 创建：`apps/web/src/app/router.ts`
- 修改：`apps/web/src/main.ts`
- 修改：`apps/web/src/styles/theme.css`
- 创建：`apps/web/src/stores/__tests__/projectContext.test.ts`
- 创建：`apps/web/src/stores/__tests__/tasks.test.ts`

**实施步骤：**

1. 项目上下文保存项目 ID 和集数范围；切换项目时清理旧项目状态。
2. 任务 store 在有活动任务时轮询或监听 Socket，无活动任务时停止。
3. 任务抽屉显示运行中、失败、完成分组；提供进入关联对象、取消、重试和错误详情。
4. Studio Shell 提供固定侧边栏、项目顶栏、集数筛选和不遮挡内容区的任务抽屉。
5. 旧页面先通过适配路由挂载，待各房间替换后才删除。

**验证：**

- 切换集数范围不会修改其他项目的状态。
- Socket 同一任务重复事件不会造成重复卡片。
- 任务抽屉打开、关闭和键盘焦点可访问。

### 任务 9：实现 Agent 助手和计划审核界面

**目的：** 将 Agent 从一次性聊天入口改成可查看、可审核、可接管的生产助手。

**文件：**

- 创建：`apps/web/src/components/RunPlanReview.vue`
- 创建：`apps/web/src/components/RunTimeline.vue`
- 创建：`apps/web/src/rooms/assistant/AssistantRoom.vue`
- 修改：`apps/web/src/composables/useAgentSocket.ts`
- 修改：`apps/web/src/views/AgentPanel.vue`
- 创建：`apps/web/src/rooms/assistant/__tests__/AssistantRoom.test.ts`
- 创建：`apps/web/src/components/__tests__/RunPlanReview.test.ts`

**实施步骤：**

1. 输入自然语言后创建 Production Run，而不是直接提交旧 `/api/agent/execute`。
2. 计划卡片显示步骤、依赖、预期产物和模型；用户可批准、拒绝或暂停。
3. 时间线基于 Run 事件渲染，失败项展示技术错误、监督问题和重试入口。
4. 保留旧 Agent 页面为临时重定向，直到新房间覆盖其能力。

**验证：**

- 未批准计划没有执行按钮以外的自动副作用。
- 失败步骤重试后时间线同时保留原失败与新尝试。
- 重连后时间线与服务端事件一致。

## 阶段 2：资产与分镜一致性

### 任务 10：资产版本、衍生资产与引用关系

**目的：** 让角色、场景和道具成为有版本、可追溯、可复用的正式资产。

**文件：**

- 创建：`apps/server/src/db/migrations/008_asset_versions.ts`
- 创建：`apps/server/src/services/AssetVersionService.ts`
- 修改：`apps/server/src/routes/character.ts`
- 修改：`apps/server/src/routes/scene.ts`
- 修改：`apps/server/src/routes/prop.ts`
- 修改：`apps/server/src/routes/storyboard.ts`
- 修改：`packages/shared/src/storyboard.ts`
- 创建：`packages/shared/src/assets.ts`
- 修改：`packages/shared/src/index.ts`
- 创建：`apps/server/src/services/__tests__/AssetVersionService.test.ts`
- 修改：`apps/server/src/__tests__/storyboard.test.ts`

**数据模型：**

- `asset_versions`：主资产、版本号、提示词、描述、预览资源、状态、是否当前版本、锁定状态和来源。
- `asset_derivatives`：父版本、派生类型、变化说明、引用资源和状态。
- `storyboard_asset_refs`：分镜、资产版本、角色或场景用途、排序和可选性。

**实施步骤：**

1. 保留现有角色、场景和道具表作为资产主档；首次访问时为其生成初始版本。
2. 修改分镜创建和更新接口，使其可绑定具体资产版本；旧的 ID 列表继续兼容读取。
3. 删除或替换资产前查询受影响分镜，禁止静默破坏引用。
4. 为角色定义身份锚点字段，为场景定义变体字段；仅保存元数据，不新增自动生成流程。

**验证：**

- 同一资产可以有多个版本，但每个资产最多一个当前版本。
- 分镜能返回所有引用资产及其版本。
- 被引用资产无法无提示删除。

### 任务 11：资产室与分镜室迁移

**目的：** 提供生产需要的状态、引用和批量操作界面，同时保留导演画布作为高级工具。

**文件：**

- 创建：`apps/web/src/domain/assets.ts`
- 创建：`apps/web/src/api/assets.ts`
- 创建：`apps/web/src/api/storyboards.ts`
- 创建：`apps/web/src/rooms/assets/AssetsRoom.vue`
- 创建：`apps/web/src/rooms/assets/AssetInspector.vue`
- 创建：`apps/web/src/rooms/storyboards/StoryboardsRoom.vue`
- 创建：`apps/web/src/rooms/storyboards/StoryboardInspector.vue`
- 创建：`apps/web/src/rooms/tasks/TasksRoom.vue`
- 修改：`apps/web/src/views/AssetView.vue`
- 修改：`apps/web/src/views/CanvasView.vue`
- 修改：`apps/web/src/app/router.ts`
- 创建：`apps/web/src/rooms/assets/__tests__/AssetsRoom.test.ts`
- 创建：`apps/web/src/rooms/storyboards/__tests__/StoryboardsRoom.test.ts`
- 创建：`apps/web/src/rooms/tasks/__tests__/TasksRoom.test.ts`

**实施步骤：**

1. 资产室按角色、场景、道具、状态和集数筛选，显示当前版本、衍生项、引用数量和生成错误。
2. 分镜室按集数显示镜头，支持检查/替换绑定资产、批量提交既有生成请求和跳转导演画布。
3. 任务室复用全局任务数据，提供完整筛选、详情与关联对象跳转。
4. 不新增视频交付或时间线页面；旧画布保持可用，不纳入主生产路径。

**验证：**

- 资产替换后可明确显示受影响分镜。
- 批量操作先显示数量、集数范围、模型和替换策略。
- 单项失败不会清空其余成功状态。

## 阶段 3：可扩展生态能力

### 任务 12：Skill 配置档案与模型任务映射

**目的：** 将静态 Skill 和单一默认模型演进为可审计的项目级配置，同时保持安全边界。

**文件：**

- 创建：`apps/server/src/db/migrations/009_skill_profiles.ts`
- 创建：`apps/server/src/services/SkillProfileService.ts`
- 修改：`apps/server/src/agents/skills/SkillLoader.ts`
- 修改：`apps/server/src/ai/provider-router.ts`
- 创建：`apps/server/src/routes/skillProfiles.ts`
- 创建：`apps/server/src/routes/modelBindings.ts`
- 修改：`apps/server/src/app.ts`
- 创建：`apps/server/src/services/__tests__/SkillProfileService.test.ts`
- 创建：`apps/server/src/__tests__/modelBindings.test.ts`
- 创建：`apps/web/src/rooms/settings/SkillProfilesPanel.vue`
- 创建：`apps/web/src/rooms/settings/ModelBindingsPanel.vue`
- 创建：`apps/web/src/rooms/settings/__tests__/SkillProfilesPanel.test.ts`

**实施步骤：**

1. 增加 Skill 档案、版本、适用范围、启用状态和项目覆盖记录；系统基础规则只读。
2. `SkillLoader` 按系统规则、生产规则、风格规则、项目覆盖的固定顺序合成提示词，并记录版本号到 Run 输入快照。
3. 增加项目级任务模型绑定：文本、资产、分镜、图片和视频分别选择默认模型与降级顺序。
4. 模型绑定校验供应商能力，如比例、参考图、最大时长；不兼容配置不能保存。
5. 设置页面只允许编辑项目覆盖和模型绑定，不允许执行任意代码或上传可执行 Skill。

**验证：**

- 同一个 Run 的 Skill 版本和模型选择可追溯。
- 项目覆盖不影响其他项目。
- 不支持参考图的视频模型不能被绑定到需要参考图的任务。

## 全链路验收

在所有阶段完成后，以以下场景验收：

1. 创建项目并导入剧本。
2. 在助手中请求“提取资产并生成第 1 集分镜”。
3. 看到待审核计划，批准后实时收到步骤事件。
4. 在服务重启和浏览器刷新后恢复同一 Run，不重复提交已创建任务。
5. 在资产室创建或替换一个角色版本，查看受影响分镜。
6. 在任务中心只重试失败项，成功项保持不变。
7. 检查 Run 历史，确认可追溯到所用 Skill 版本、模型、监督结果和记忆来源。

## 执行顺序与提交边界

建议每个任务独立提交；迁移、共享类型、服务、路由、前端状态与页面不可跨任务混杂。建议提交顺序：

```text
1 记忆修复
2 监督收紧
3 实时事件
4 Run 数据模型
5 Run 状态机
6 Run API 与客户端契约
7 统一任务投影
8 工作台外壳
9 Agent 审核界面
10 资产版本
11 资产/分镜/任务房间
12 Skill 与模型配置
```

在任务 1 至 3 完成并通过测试前，不开始迁移 Production Run；在任务 4 至 7 完成前，不把新 Agent 助手作为默认入口；在任务 10 完成前，不把资产版本强制用于旧分镜。
