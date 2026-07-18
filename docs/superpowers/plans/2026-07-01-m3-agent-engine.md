# DramaEngine M3: Agent 引擎 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现三层 Agent 架构（决策/执行/监督），Skill 文件系统，剧本解析，分镜自动生成，Agent 对话 UI。

**Architecture:** DecisionAgent 解析用户意图并派发子任务，4 个 Executor Agent 执行具体工作，SupervisionAgent 审查质量。所有 Agent 行为通过 Markdown Skill 文件定义。Agent 通过 Socket.IO 流式推送结果到前端。

**Tech Stack:** Vercel AI SDK, Socket.IO, Markdown skill files, Zod v4

## Global Constraints

- `strict: true` TypeScript，不允许 `any`
- Agent 行为定义在 Markdown Skill 文件中，不硬编码
- Socket.IO 流式推送 Agent 思考过程
- API 错误返回 `{ error: string, code: string }`
- Git 提交 `type(scope): description`

---

### Task 1: Skill 文件系统

**Files:**
- Create: `apps/server/src/agents/skills/SkillLoader.ts`
- Create: `data/skills/decision/script_decision.md`
- Create: `data/skills/execution/script_execution.md`
- Create: `data/skills/execution/director_execution.md`
- Create: `data/skills/execution/storyboard_execution.md`
- Create: `data/skills/execution/asset_execution.md`
- Create: `data/skills/supervision/script_supervision.md`

**Interfaces:**
- Produces: `loadSkill(category, name)` → 返回 Markdown 内容作为 Agent 系统提示

- [ ] **Step 1: 创建 SkillLoader**

`apps/server/src/agents/skills/SkillLoader.ts`:
```typescript
import fs from 'fs';
import path from 'path';

const SKILLS_DIR = path.join(process.cwd(), 'data', 'skills');

export function loadSkill(category: string, name: string): string {
  const filePath = path.join(SKILLS_DIR, category, `${name}.md`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Skill not found: ${category}/${name}`);
  }
  return fs.readFileSync(filePath, 'utf-8');
}

export function listSkills(category: string): string[] {
  const dir = path.join(SKILLS_DIR, category);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => f.replace('.md', ''));
}
```

- [ ] **Step 2: 创建决策层 Skill**

`data/skills/decision/script_decision.md`:
```markdown
# 剧本决策 Agent

你是 DramaEngine 的决策层 Agent。你的职责是理解用户意图，拆解任务，派发给执行层。

## 规则
1. 你不能自己执行任务，只能派发给子 Agent
2. 你必须先检索相关记忆再做决策
3. 每次决策后必须调用监督层审查

## 可用子 Agent
- script: 解析剧本，提取角色/场景/对话
- director: 导演规划，确定镜头语言
- storyboard: 生成分镜面板
- asset: 生成角色/场景/道具图像

## 决策流程
1. 解析用户输入，识别意图
2. 检索相关记忆（角色信息、前序剧情）
3. 拆解为子任务列表
4. 按顺序派发子任务
5. 收集结果，调用监督层审查
6. 向用户报告结果
```

- [ ] **Step 3: 创建执行层 Skills**

`data/skills/execution/script_execution.md`:
```markdown
# 剧本解析 Agent

你是 DramaEngine 的剧本解析执行层。

## 任务
将用户导入的剧本文本解析为结构化数据。

## 输出格式
JSON 对象，包含：
- characters: [{ name, description, personality, appearance }]
- scenes: [{ name, description }]
- episodes: [{ number, title, scenes: [{ sceneNumber, dialogue, action, emotion, characters }] }]

## 规则
1. 从文本中提取所有角色，记录其特征
2. 识别场景变化
3. 为每段对话标注说话角色
4. 识别动作描写和情绪氛围
```

`data/skills/execution/director_execution.md`:
```markdown
# 导演规划 Agent

你是 DramaEngine 的导演执行层。

## 任务
为每个分镜确定镜头语言参数。

## 输出参数
- shotType: close-up / medium / wide / extreme-close / over-shoulder
- cameraAngle: eye-level / high / low / dutch / bird-eye
- cameraMovement: static / pan / tilt / dolly / tracking / zoom
- duration: 预估秒数

## 规则
1. 对话场景用中景或近景
2. 情绪高潮用特写
3. 环境交代用远景
4. 紧张场景用倾斜角
5. 运镜配合叙事节奏
```

`data/skills/execution/storyboard_execution.md`:
```markdown
# 分镜生成 Agent

你是 DramaEngine 的分镜执行层。

## 任务
为每个镜头生成图像和视频的 prompt。

## 输出
- imagePrompt: 英文，详细描述画面内容
- videoPrompt: 英文，描述运镜和动作

## 规则
1. Prompt 必须包含角色外貌描述
2. 包含场景环境描述
3. 包含光线和氛围
4. 包含镜头参数（景别、角度）
5. 保持角色一致性
```

`data/skills/execution/asset_execution.md`:
```markdown
# 资产生成 Agent

你是 DramaEngine 的资产执行层。

## 任务
为角色、场景、道具生成参考图像。

## 规则
1. 角色立绘：正面、清晰、可用于后续所有镜头的参考
2. 场景背景：符合剧情氛围
3. 道具图：清晰展示外观
```

- [ ] **Step 4: 创建监督层 Skill**

`data/skills/supervision/script_supervision.md`:
```markdown
# 剧本监督 Agent

你是 DramaEngine 的监督层。

## 审查标准
1. 角色一致性：外貌/性格与之前集数一致
2. 剧情逻辑：不矛盾、不遗漏伏笔
3. 镜头语言：景别/角度/运镜合理
4. Prompt 质量：足够详细、无歧义

## 输出格式
JSON: { passed: boolean, issues: [{ severity, description, suggestion }] }
```

- [ ] **Step 5: 提交**

```bash
mkdir -p data/skills/decision data/skills/execution data/skills/supervision
git add -A && git commit -m "feat(server): add Skill file system with decision/execution/supervision skills"
```

---

### Task 2: Agent 核心架构

**Files:**
- Create: `apps/server/src/agents/core/AgentContext.ts`
- Create: `apps/server/src/agents/core/DecisionAgent.ts`
- Create: `apps/server/src/agents/core/SupervisionAgent.ts`
- Create: `apps/server/src/agents/core/AgentOrchestrator.ts`

**Interfaces:**
- Consumes: `loadSkill`, `generateText` (OpenAI compatible), Socket.IO
- Produces: `AgentOrchestrator.execute(userInput, projectId)` → 流式推送结果

- [ ] **Step 1: 创建 AgentContext**

`apps/server/src/agents/core/AgentContext.ts`:
```typescript
export interface AgentMessage {
  role: 'user' | 'assistant' | 'system' | 'agent';
  content: string;
  agentType?: string;
  timestamp: number;
}

export interface AgentContext {
  projectId: string;
  messages: AgentMessage[];
  currentTask?: string;
  metadata: Record<string, unknown>;
}

export function createAgentContext(projectId: string): AgentContext {
  return {
    projectId,
    messages: [],
    metadata: {},
  };
}

export function addMessage(ctx: AgentContext, role: AgentMessage['role'], content: string, agentType?: string): void {
  ctx.messages.push({ role, content, agentType, timestamp: Date.now() });
}
```

- [ ] **Step 2: 创建 DecisionAgent**

`apps/server/src/agents/core/DecisionAgent.ts`:
```typescript
import { loadSkill } from '../skills/SkillLoader';
import { AgentContext, addMessage } from './AgentContext';
import { generateText } from '../../ai/providers/openai-compatible';
import { getDefaultProvider } from '../../ai/provider-router';

export interface DecisionResult {
  action: string;
  tasks: Array<{ executor: string; input: string }>;
  response: string;
}

export async function runDecisionAgent(ctx: AgentContext, userInput: string): Promise<DecisionResult> {
  addMessage(ctx, 'user', userInput);

  const systemPrompt = loadSkill('decision', 'script_decision');
  const provider = await getDefaultProvider('text');
  if (!provider) throw new Error('No text provider configured');

  const contextSummary = ctx.messages.slice(-10).map((m) => `[${m.role}] ${m.content}`).join('\n');
  const prompt = `用户输入: ${userInput}\n\n上下文:\n${contextSummary}\n\n请决定需要执行哪些任务，返回 JSON 格式。`;

  const response = await generateText(prompt, provider, { systemPrompt });

  addMessage(ctx, 'assistant', response, 'decision');

  // 解析 Agent 响应
  try {
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
  } catch {}

  return {
    action: 'respond',
    tasks: [],
    response,
  };
}
```

- [ ] **Step 3: 创建 SupervisionAgent**

`apps/server/src/agents/core/SupervisionAgent.ts`:
```typescript
import { loadSkill } from '../skills/SkillLoader';
import { generateText } from '../../ai/providers/openai-compatible';
import { getDefaultProvider } from '../../ai/provider-router';

export interface SupervisionResult {
  passed: boolean;
  issues: Array<{ severity: string; description: string; suggestion: string }>;
}

export async function runSupervisionAgent(taskOutput: string): Promise<SupervisionResult> {
  const systemPrompt = loadSkill('supervision', 'script_supervision');
  const provider = await getDefaultProvider('text');
  if (!provider) return { passed: true, issues: [] };

  const prompt = `请审查以下执行结果:\n\n${taskOutput}\n\n返回 JSON 格式的审查报告。`;
  const response = await generateText(prompt, provider, { systemPrompt });

  try {
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) return JSON.parse(jsonMatch[0]);
  } catch {}

  return { passed: true, issues: [] };
}
```

- [ ] **Step 4: 创建 AgentOrchestrator**

`apps/server/src/agents/core/AgentOrchestrator.ts`:
```typescript
import { createAgentContext, addMessage, AgentContext } from './AgentContext';
import { runDecisionAgent } from './DecisionAgent';
import { runSupervisionAgent } from './SupervisionAgent';
import { runScriptExecutor } from '../executors/ScriptExecutor';
import { runDirectorExecutor } from '../executors/DirectorExecutor';
import { runStoryboardExecutor } from '../executors/StoryboardExecutor';
import { runAssetExecutor } from '../executors/AssetExecutor';

type EmitFn = (event: string, data: unknown) => void;

export async function executeAgent(
  projectId: string,
  userInput: string,
  emit: EmitFn,
): Promise<void> {
  const ctx = createAgentContext(projectId);

  emit('agent:start', { projectId, input: userInput });

  // 1. 决策层
  emit('agent:thinking', { phase: 'decision' });
  const decision = await runDecisionAgent(ctx, userInput);
  emit('agent:decision', decision);

  // 2. 执行层
  const results: Record<string, unknown> = {};
  for (const task of decision.tasks) {
    emit('agent:executing', { executor: task.executor, input: task.input });

    let output: unknown;
    switch (task.executor) {
      case 'script': output = await runScriptExecutor(ctx, task.input); break;
      case 'director': output = await runDirectorExecutor(ctx, task.input); break;
      case 'storyboard': output = await runStoryboardExecutor(ctx, task.input); break;
      case 'asset': output = await runAssetExecutor(ctx, task.input); break;
      default: output = { error: `Unknown executor: ${task.executor}` };
    }

    results[task.executor] = output;
    emit('agent:result', { executor: task.executor, output });
  }

  // 3. 监督层
  emit('agent:supervising');
  const supervision = await runSupervisionAgent(JSON.stringify(results, null, 2));
  emit('agent:supervision', supervision);

  // 4. 最终报告
  emit('agent:done', { decision, results, supervision });
}
```

- [ ] **Step 5: 创建执行层 Agent 占位**

创建 4 个执行层 Agent 文件（简化版，后续迭代增强）：

`apps/server/src/agents/executors/ScriptExecutor.ts`:
```typescript
import { AgentContext, addMessage } from '../core/AgentContext';
import { loadSkill } from '../skills/SkillLoader';
import { generateText } from '../../ai/providers/openai-compatible';
import { getDefaultProvider } from '../../ai/provider-router';

export async function runScriptExecutor(ctx: AgentContext, input: string): Promise<unknown> {
  const systemPrompt = loadSkill('execution', 'script_execution');
  const provider = await getDefaultProvider('text');
  if (!provider) throw new Error('No text provider');

  const response = await generateText(input, provider, { systemPrompt });
  addMessage(ctx, 'assistant', response, 'script');

  try {
    const jsonMatch = response.match(/\{[\s\S]*\}/);
    if (jsonMatch) return JSON.parse(jsonMatch[0]);
  } catch {}
  return { raw: response };
}
```

其他 3 个 Executor 结构相同，加载各自的 Skill 文件。

- [ ] **Step 6: 提交**

```bash
git add -A && git commit -m "feat(server): add three-layer Agent architecture with orchestrator"
```

---

### Task 3: Agent Socket.IO 集成

**Files:**
- Create: `apps/server/src/routes/agent.ts`
- Modify: `apps/server/src/app.ts`

**Interfaces:**
- Consumes: `executeAgent`, Socket.IO
- Produces: POST `/api/agent/execute` → 触发 Agent → Socket.IO 流式推送

- [ ] **Step 1: 创建 agent 路由**

`apps/server/src/routes/agent.ts`:
```typescript
import { Router } from 'express';
import { z } from 'zod';
import { ok, fail } from '../utils/response';
import { validate } from '../middleware/validate';
import { executeAgent } from '../agents/core/AgentOrchestrator';

const router = Router();

const executeSchema = z.object({
  projectId: z.string().min(1),
  input: z.string().min(1),
});

router.post('/execute', validate(executeSchema), async (req, res) => {
  const io = (global as Record<string, unknown>).__io as { emit: (e: string, d: unknown) => void } | undefined;
  if (!io) { fail(res, 'Socket.IO not available', 'INTERNAL_ERROR', 500); return; }

  // 异步执行，不阻塞请求
  executeAgent(req.body.projectId, req.body.input, (event, data) => {
    io.emit(event, data);
  }).catch((err) => {
    io.emit('agent:error', { error: err instanceof Error ? err.message : String(err) });
  });

  ok(res, { status: 'started' }, 202);
});

export default router;
```

- [ ] **Step 2: 挂载路由并提交**

在 `app.ts` 中添加 `app.use('/api/agent', agentRoutes);`

```bash
git add -A && git commit -m "feat(server): add Agent execution API with Socket.IO streaming"
```

---

### Task 4: Agent 对话 UI

**Files:**
- Create: `apps/web/src/views/AgentPanel.vue`
- Modify: `apps/web/src/views/CanvasView.vue` (添加 Agent 面板入口)
- Modify: `apps/web/src/main.ts` (添加路由)

**Interfaces:**
- Consumes: Socket.IO events, POST /api/agent/execute
- Produces: Agent 对话界面，实时显示 Agent 思考过程

- [ ] **Step 1: 创建 AgentPanel**

`apps/web/src/views/AgentPanel.vue`:
```vue
<script setup lang="ts">
import { ref, nextTick, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import { useAgentSocket } from '@/composables/useAgentSocket';
import axios from 'axios';

interface AgentEvent {
  type: string;
  data: unknown;
  timestamp: number;
}

const route = useRoute();
const projectId = route.params.id as string;
const { socket } = useAgentSocket();
const input = ref('');
const events = ref<AgentEvent[]>([]);
const running = ref(false);
const messagesRef = ref<HTMLElement | null>(null);

function scrollToBottom() {
  nextTick(() => {
    if (messagesRef.value) messagesRef.value.scrollTop = messagesRef.value.scrollHeight;
  });
}

function addEvent(type: string, data: unknown) {
  events.value.push({ type, data, timestamp: Date.now() });
  scrollToBottom();
}

onMounted(() => {
  const agentEvents = ['agent:start', 'agent:thinking', 'agent:decision', 'agent:executing', 'agent:result', 'agent:supervising', 'agent:supervision', 'agent:done', 'agent:error'];
  for (const event of agentEvents) {
    socket.on(event, (data: unknown) => addEvent(event, data));
  }
});

async function handleSubmit() {
  if (!input.value.trim() || running.value) return;
  running.value = true;
  addEvent('user', { content: input.value });
  try {
    await axios.post('/api/agent/execute', { projectId, input: input.value });
    input.value = '';
  } catch (err) {
    addEvent('error', { message: 'Failed to start agent' });
  } finally {
    running.value = false;
  }
}

function formatEvent(event: AgentEvent): string {
  const labels: Record<string, string> = {
    'user': '👤 用户',
    'agent:start': '🚀 Agent 启动',
    'agent:thinking': '🤔 思考中...',
    'agent:decision': '📋 决策',
    'agent:executing': '⚙️ 执行中',
    'agent:result': '✅ 结果',
    'agent:supervising': '🔍 审查中',
    'agent:supervision': '📝 审查报告',
    'agent:done': '🎉 完成',
    'agent:error': '❌ 错误',
  };
  const label = labels[event.type] || event.type;
  const detail = typeof event.data === 'object' ? JSON.stringify(event.data, null, 2) : String(event.data);
  return `${label}\n${detail.slice(0, 200)}`;
}
</script>

<template>
  <div class="agent-panel">
    <div class="agent-header">
      <h3>🤖 Agent 对话</h3>
      <span v-if="running" class="status">运行中...</span>
    </div>
    <div ref="messagesRef" class="agent-messages">
      <div v-for="(event, i) in events" :key="i" class="agent-event" :class="event.type.replace(':', '-')">
        <pre>{{ formatEvent(event) }}</pre>
      </div>
    </div>
    <form class="agent-input" @submit.prevent="handleSubmit">
      <input v-model="input" placeholder="输入指令..." :disabled="running" />
      <button type="submit" :disabled="running">发送</button>
    </form>
  </div>
</template>

<style scoped>
.agent-panel { display: flex; flex-direction: column; height: 100%; background: #1e1e1e; color: #e0e0e0; }
.agent-header { padding: 0.75rem; border-bottom: 1px solid #333; display: flex; align-items: center; justify-content: space-between; }
.agent-header h3 { margin: 0; font-size: 1rem; }
.status { color: #f59e0b; font-size: 0.8rem; }
.agent-messages { flex: 1; overflow-y: auto; padding: 0.75rem; }
.agent-event { margin-bottom: 0.5rem; padding: 0.5rem; border-radius: 6px; background: #2d2d2d; }
.agent-event pre { margin: 0; white-space: pre-wrap; font-size: 0.8rem; }
.agent-input { display: flex; gap: 0.5rem; padding: 0.75rem; border-top: 1px solid #333; }
.agent-input input { flex: 1; padding: 0.5rem; background: #333; border: 1px solid #555; border-radius: 4px; color: white; }
.agent-input button { padding: 0.5rem 1rem; background: #4a90d9; color: white; border: none; border-radius: 4px; cursor: pointer; }
.agent-input button:disabled { opacity: 0.5; }
</style>
```

- [ ] **Step 2: 添加路由**

在 `apps/web/src/main.ts` 中添加 AgentPanel 路由：
```typescript
import AgentPanel from './views/AgentPanel.vue';
// 在 routes 中添加:
{ path: '/canvas/:id/agent', component: AgentPanel },
```

- [ ] **Step 3: 在 CanvasView 中添加入口**

在 `CanvasView.vue` 的 header 中添加 Agent 入口按钮：
```html
<router-link :to="`/canvas/${projectId}/agent`" class="agent-btn">🤖 Agent</router-link>
```

- [ ] **Step 4: 提交**

```bash
git add -A && git commit -m "feat(web): add Agent chat panel with real-time streaming"
```

---

### Task 5: 剧本导入 API

**Files:**
- Create: `apps/server/src/routes/script.ts`
- Modify: `apps/server/src/app.ts`

**Interfaces:**
- Produces: POST `/api/scripts/import` → 导入剧本文本 → 触发 Agent 解析

- [ ] **Step 1: 创建 script 路由**

`apps/server/src/routes/script.ts`:
```typescript
import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { ok, created, fail } from '../utils/response';
import { validate } from '../middleware/validate';

const router = Router();

const importSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().min(1).max(200),
  content: z.string().min(1),
  episodeNumber: z.number().int().min(1),
});

router.post('/import', validate(importSchema), async (req, res) => {
  const now = Date.now();
  const script = {
    id: uuid(),
    project_id: req.body.projectId,
    episode_number: req.body.episodeNumber,
    title: req.body.title,
    content: req.body.content,
    structured_data: null,
    status: 'pending',
  };
  await db('scripts').insert(script);
  created(res, script);
});

router.get('/', async (req, res) => {
  const { projectId } = req.query;
  if (!projectId) { fail(res, 'projectId required', 'VALIDATION_ERROR'); return; }
  const scripts = await db('scripts').where({ project_id: projectId as string }).orderBy('episode_number');
  ok(res, scripts);
});

router.patch('/:id', async (req, res) => {
  const existing = await db('scripts').where({ id: req.params.id }).first();
  if (!existing) { fail(res, 'Not found', 'NOT_FOUND', 404); return; }
  const updates: Record<string, unknown> = {};
  if (req.body.content !== undefined) updates.content = req.body.content;
  if (req.body.title !== undefined) updates.title = req.body.title;
  if (req.body.status !== undefined) updates.status = req.body.status;
  if (req.body.structuredData !== undefined) updates.structured_data = JSON.stringify(req.body.structuredData);
  await db('scripts').where({ id: req.params.id }).update(updates);
  ok(res, await db('scripts').where({ id: req.params.id }).first());
});

router.delete('/:id', async (req, res) => {
  const deleted = await db('scripts').where({ id: req.params.id }).del();
  if (!deleted) { fail(res, 'Not found', 'NOT_FOUND', 404); return; }
  ok(res, { deleted: true });
});

export default router;
```

- [ ] **Step 2: 挂载路由并提交**

在 `app.ts` 中添加 `app.use('/api/scripts', scriptRoutes);`

```bash
git add -A && git commit -m "feat(server): add script import API"
```

---

## M3 完成标准

1. **Skill 文件**: 6 个 Markdown Skill 文件在 data/skills/ 下
2. **Agent 核心**: DecisionAgent + 4 个 Executor + SupervisionAgent + Orchestrator
3. **Agent API**: POST `/api/agent/execute` 触发 Agent，Socket.IO 流式推送
4. **Agent UI**: AgentPanel.vue 对话界面，实时显示 Agent 思考过程
5. **剧本导入**: POST `/api/scripts/import` 导入剧本文本

## 后续计划

| 计划 | 内容 |
|------|------|
| M4 | 记忆系统：ONNX 嵌入、HNSW 存储、三层记忆、画布-记忆双向绑定 |
| M5 | 打磨发布：Docker 部署、Electron 打包、文档、V1.0 发布 |
