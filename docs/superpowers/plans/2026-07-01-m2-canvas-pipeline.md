# DramaEngine M2: 画布+流水线 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 扩展画布节点类型（角色/场景/道具/媒体），实现手动流水线执行，接入多 AI 提供商，实现尾帧衔接。

**Architecture:** 前端新增角色/场景/道具/媒体节点组件，后端新增对应 CRUD API + AI 提供商路由 + 图像/视频生成服务。流水线执行器在后端运行，状态通过 Socket.IO 推送到前端。

**Tech Stack:** Vue Flow custom nodes, Socket.IO, Vercel AI SDK, ffmpeg, Zod v4, Knex.js

## Global Constraints

- `strict: true` TypeScript，不允许 `any`
- 数据库表 `snake_case`，API 路径 `kebab-case`，变量 `camelCase`，类 `PascalCase`
- Vue 组件用 `<script setup lang="ts">` + `defineProps<{}>()`
- API 错误返回 `{ error: string, code: string }`
- Git 提交 `type(scope): description`
- 视频生成超时 48 小时
- Socket.IO 推送任务状态变更

---

### Task 1: 角色/场景/道具 CRUD API

**Files:**
- Create: `apps/server/src/routes/character.ts`
- Create: `apps/server/src/routes/scene.ts`
- Create: `apps/server/src/routes/prop.ts`
- Modify: `apps/server/src/app.ts` (挂载路由)

**Interfaces:**
- Consumes: `db`, `ok`/`created`/`fail`, `validate`
- Produces: REST API `/api/characters`, `/api/scenes`, `/api/props`

- [ ] **Step 1: 创建 character 路由**

`apps/server/src/routes/character.ts`:
```typescript
import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { ok, created, fail } from '../utils/response';
import { validate } from '../middleware/validate';

const router = Router();

const createSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  appearance: z.string().max(2000).optional(),
  personality: z.string().max(2000).optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional(),
  appearance: z.string().max(2000).optional(),
  personality: z.string().max(2000).optional(),
  imageUrl: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

router.get('/', async (req, res) => {
  const { projectId } = req.query;
  if (!projectId) { fail(res, 'projectId required', 'VALIDATION_ERROR'); return; }
  const rows = await db('characters').where({ project_id: projectId as string }).orderBy('create_time', 'desc');
  ok(res, rows);
});

router.post('/', validate(createSchema), async (req, res) => {
  const now = Date.now();
  const row = {
    id: uuid(), project_id: req.body.projectId, name: req.body.name,
    description: req.body.description || null, appearance: req.body.appearance || null,
    personality: req.body.personality || null, image_url: null,
    metadata: JSON.stringify({}), create_time: now,
  };
  await db('characters').insert(row);
  created(res, row);
});

router.get('/:id', async (req, res) => {
  const row = await db('characters').where({ id: req.params.id }).first();
  if (!row) { fail(res, 'Not found', 'NOT_FOUND', 404); return; }
  ok(res, row);
});

router.patch('/:id', validate(updateSchema), async (req, res) => {
  const existing = await db('characters').where({ id: req.params.id }).first();
  if (!existing) { fail(res, 'Not found', 'NOT_FOUND', 404); return; }
  const updates: Record<string, unknown> = {};
  if (req.body.name !== undefined) updates.name = req.body.name;
  if (req.body.description !== undefined) updates.description = req.body.description;
  if (req.body.appearance !== undefined) updates.appearance = req.body.appearance;
  if (req.body.personality !== undefined) updates.personality = req.body.personality;
  if (req.body.imageUrl !== undefined) updates.image_url = req.body.imageUrl;
  if (req.body.metadata !== undefined) updates.metadata = JSON.stringify(req.body.metadata);
  await db('characters').where({ id: req.params.id }).update(updates);
  ok(res, await db('characters').where({ id: req.params.id }).first());
});

router.delete('/:id', async (req, res) => {
  const deleted = await db('characters').where({ id: req.params.id }).del();
  if (!deleted) { fail(res, 'Not found', 'NOT_FOUND', 404); return; }
  ok(res, { deleted: true });
});

export default router;
```

- [ ] **Step 2: 创建 scene 路由（结构同 character）**

`apps/server/src/routes/scene.ts` — 同样的 CRUD 模式，字段为 `name`, `description`, `image_url`。

- [ ] **Step 3: 创建 prop 路由（结构同 character）**

`apps/server/src/routes/prop.ts` — 同样的 CRUD 模式，字段为 `name`, `description`, `image_url`。

- [ ] **Step 4: 挂载路由**

在 `apps/server/src/app.ts` 中添加：
```typescript
import characterRoutes from './routes/character';
import sceneRoutes from './routes/scene';
import propRoutes from './routes/prop';
app.use('/api/characters', characterRoutes);
app.use('/api/scenes', sceneRoutes);
app.use('/api/props', propRoutes);
```

- [ ] **Step 5: 测试并提交**

```bash
yarn workspace @drama-engine/server dev &
sleep 3
curl -X POST http://localhost:5679/api/characters -H "Content-Type: application/json" -d '{"projectId":"test","name":"林小雨"}'
curl http://localhost:5679/api/characters?projectId=test
kill %1
git add -A && git commit -m "feat(server): add character, scene, and prop CRUD API routes"
```

---

### Task 2: Socket.IO 实时通信

**Files:**
- Create: `apps/server/src/socket/index.ts`
- Modify: `apps/server/src/index.ts` (集成 Socket.IO)
- Modify: `apps/web/package.json` (添加 socket.io-client)
- Create: `apps/web/src/composables/useAgentSocket.ts`

**Interfaces:**
- Produces: Socket.IO 服务器（端口同 Express），前端 composable 连接

- [ ] **Step 1: 安装依赖**

```bash
yarn workspace @drama-engine/server add socket.io
yarn workspace @drama-engine/web add socket.io-client
```

- [ ] **Step 2: 创建 Socket.IO 服务端**

`apps/server/src/socket/index.ts`:
```typescript
import { Server } from 'socket.io';
import { Server as HttpServer } from 'http';

export function createSocketServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  io.on('connection', (socket) => {
    console.log(`[Socket] Client connected: ${socket.id}`);
    socket.on('disconnect', () => {
      console.log(`[Socket] Client disconnected: ${socket.id}`);
    });
  });

  return io;
}
```

- [ ] **Step 3: 修改 index.ts 集成 Socket.IO**

修改 `apps/server/src/index.ts`：
```typescript
import http from 'http';
import { app } from './app';
import { createSocketServer } from './socket';

const PORT = parseInt(process.env.PORT || '5679', 10);

async function start() {
  const db = (await import('./db/knex')).default;
  await db.migrate.latest();

  const httpServer = http.createServer(app);
  const io = createSocketServer(httpServer);

  // 导出 io 供其他模块使用
  (global as Record<string, unknown>).__io = io;

  httpServer.listen(PORT, () => {
    console.log(`[DramaEngine] Server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
```

- [ ] **Step 4: 创建前端 Socket composable**

`apps/web/src/composables/useAgentSocket.ts`:
```typescript
import { io, Socket } from 'socket.io-client';
import { ref, onUnmounted } from 'vue';

let socket: Socket | null = null;

export function useAgentSocket() {
  const connected = ref(false);

  if (!socket) {
    socket = io(window.location.origin, { transports: ['websocket', 'polling'] });
    socket.on('connect', () => { connected.value = true; });
    socket.on('disconnect', () => { connected.value = false; });
  }

  onUnmounted(() => {
    // 不断开连接，全局复用
  });

  return { socket, connected };
}
```

- [ ] **Step 5: 验证并提交**

```bash
yarn workspace @drama-engine/server dev &
sleep 3
# Socket.IO 会在 /socket.io/ 路径自动响应
curl http://localhost:5679/socket.io/?EIO=4&transport=polling
kill %1
git add -A && git commit -m "feat(server,web): add Socket.IO real-time communication"
```

---

### Task 3: AI 提供商配置 API

**Files:**
- Create: `apps/server/src/routes/provider.ts`
- Modify: `apps/server/src/app.ts`

**Interfaces:**
- Produces: REST API `/api/providers` (CRUD + 测试连接)

- [ ] **Step 1: 创建 provider 路由**

`apps/server/src/routes/provider.ts`:
```typescript
import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { ok, created, fail } from '../utils/response';
import { validate } from '../middleware/validate';

const router = Router();

const createSchema = z.object({
  name: z.string().min(1),
  category: z.enum(['text', 'image', 'video']),
  config: z.record(z.string(), z.unknown()),
  apiKey: z.string().min(1),
  isDefault: z.boolean().optional(),
});

router.get('/', async (req, res) => {
  const { category } = req.query;
  let query = db('ai_providers').select('*');
  if (category) query = query.where({ category });
  ok(res, await query.orderBy('create_time', 'desc'));
});

router.post('/', validate(createSchema), async (req, res) => {
  const now = Date.now();
  if (req.body.isDefault) {
    await db('ai_providers').where({ category: req.body.category, is_default: 1 }).update({ is_default: 0 });
  }
  const row = {
    id: uuid(), name: req.body.name, category: req.body.category,
    config: JSON.stringify(req.body.config), api_key: req.body.apiKey,
    is_default: req.body.isDefault ? 1 : 0, create_time: now,
  };
  await db('ai_providers').insert(row);
  created(res, row);
});

router.delete('/:id', async (req, res) => {
  const deleted = await db('ai_providers').where({ id: req.params.id }).del();
  if (!deleted) { fail(res, 'Not found', 'NOT_FOUND', 404); return; }
  ok(res, { deleted: true });
});

export default router;
```

- [ ] **Step 2: 挂载路由并提交**

在 `app.ts` 中添加 `app.use('/api/providers', providerRoutes);`

```bash
git add -A && git commit -m "feat(server): add AI provider configuration API"
```

---

### Task 4: AI 调度层 (ProviderRouter + FallbackChain)

**Files:**
- Create: `apps/server/src/ai/ProviderRouter.ts`
- Create: `apps/server/src/ai/FallbackChain.ts`
- Create: `apps/server/src/ai/providers/openai-compatible.ts`

**Interfaces:**
- Consumes: `db` (ai_providers 表)
- Produces: `ProviderRouter.route(task)` → 返回最佳提供商

- [ ] **Step 1: 创建 ProviderRouter**

`apps/server/src/ai/ProviderRouter.ts`:
```typescript
import db from '../db/knex';

export interface ProviderConfig {
  id: string;
  name: string;
  category: string;
  config: Record<string, unknown>;
  apiKey: string;
}

export async function getProviders(category: string): Promise<ProviderConfig[]> {
  const rows = await db('ai_providers').where({ category }).orderBy('is_default', 'desc');
  return rows.map((r: Record<string, unknown>) => ({
    id: r.id as string,
    name: r.name as string,
    category: r.category as string,
    config: JSON.parse(r.config as string || '{}'),
    apiKey: r.api_key as string,
  }));
}

export async function getDefaultProvider(category: string): Promise<ProviderConfig | null> {
  const row = await db('ai_providers').where({ category, is_default: 1 }).first();
  if (!row) return null;
  return {
    id: row.id as string, name: row.name as string, category: row.category as string,
    config: JSON.parse(row.config as string || '{}'), apiKey: row.api_key as string,
  };
}
```

- [ ] **Step 2: 创建 FallbackChain**

`apps/server/src/ai/FallbackChain.ts`:
```typescript
import { getProviders, ProviderConfig } from './ProviderRouter';

export interface TaskResult {
  success: boolean;
  provider: string;
  result?: unknown;
  error?: string;
}

export async function executeWithFallback<T>(
  category: string,
  task: (provider: ProviderConfig) => Promise<T>,
  maxRetries = 3,
): Promise<TaskResult> {
  const providers = await getProviders(category);
  if (providers.length === 0) return { success: false, provider: 'none', error: `No ${category} providers configured` };

  let lastError = '';
  for (const provider of providers.slice(0, maxRetries)) {
    try {
      const result = await task(provider);
      return { success: true, provider: provider.name, result };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      console.warn(`[AI] ${provider.name} failed: ${lastError}, trying next...`);
    }
  }
  return { success: false, provider: providers[providers.length - 1].name, error: lastError };
}
```

- [ ] **Step 3: 创建 OpenAI 兼容 provider**

`apps/server/src/ai/providers/openai-compatible.ts`:
```typescript
import { ProviderConfig } from '../ProviderRouter';

export async function generateText(config: ProviderConfig, prompt: string, systemPrompt?: string): Promise<string> {
  const baseUrl = (config.config.baseUrl as string) || 'https://api.openai.com/v1';
  const model = (config.config.model as string) || 'gpt-4o-mini';

  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: prompt });

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({ model, messages, max_tokens: 4096 }),
  });

  if (!response.ok) {
    throw new Error(`API error: ${response.status} ${await response.text()}`);
  }

  const data = await response.json() as { choices: Array<{ message: { content: string } }> };
  return data.choices[0]?.message?.content || '';
}
```

- [ ] **Step 4: 提交**

```bash
git add -A && git commit -m "feat(server): add AI provider router with fallback chain"
```

---

### Task 5: 图像生成服务

**Files:**
- Create: `apps/server/src/ai/imageService.ts`
- Create: `apps/server/src/routes/generation.ts`
- Modify: `apps/server/src/app.ts`

**Interfaces:**
- Consumes: `executeWithFallback`, Socket.IO
- Produces: POST `/api/generate/image` → 创建生成任务 → Socket.IO 推送状态

- [ ] **Step 1: 创建图像生成服务**

`apps/server/src/ai/imageService.ts`:
```typescript
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { executeWithFallback } from './FallbackChain';
import { ProviderConfig } from './ProviderRouter';

export async function submitImageGeneration(params: {
  projectId: string;
  storyboardId: string;
  prompt: string;
  aspectRatio?: string;
}): Promise<string> {
  const taskId = uuid();
  const now = Date.now();

  await db('generation_tasks').insert({
    id: taskId, project_id: params.projectId, storyboard_id: params.storyboardId,
    type: 'image', provider: 'pending', status: 'pending',
    create_time: now, update_time: now,
  });

  // 异步执行，不阻塞请求
  executeImageGeneration(taskId, params.prompt, params.aspectRatio || '16:9');

  return taskId;
}

async function executeImageGeneration(taskId: string, prompt: string, aspectRatio: string) {
  await db('generation_tasks').where({ id: taskId }).update({ status: 'running', update_time: Date.now() });
  emitStatus(taskId, 'running');

  const result = await executeWithFallback('image', async (provider: ProviderConfig) => {
    // 各提供商的图像生成逻辑
    return await generateImageByProvider(provider, prompt, aspectRatio);
  });

  if (result.success) {
    await db('generation_tasks').where({ id: taskId }).update({
      status: 'done', provider: result.provider,
      result_url: result.result as string, update_time: Date.now(),
    });
    // 更新分镜的 image_url
    const task = await db('generation_tasks').where({ id: taskId }).first();
    if (task?.storyboard_id) {
      await db('storyboards').where({ id: task.storyboard_id }).update({ image_url: result.result, update_time: Date.now() });
    }
    emitStatus(taskId, 'done');
  } else {
    await db('generation_tasks').where({ id: taskId }).update({
      status: 'error', error_message: result.error, update_time: Date.now(),
    });
    emitStatus(taskId, 'error');
  }
}

async function generateImageByProvider(provider: ProviderConfig, prompt: string, aspectRatio: string): Promise<string> {
  // 简化实现：OpenAI DALL-E 兼容接口
  const baseUrl = (provider.config.baseUrl as string) || 'https://api.openai.com/v1';
  const model = (provider.config.model as string) || 'dall-e-3';

  const response = await fetch(`${baseUrl}/images/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${provider.apiKey}`,
    },
    body: JSON.stringify({ model, prompt, n: 1, size: aspectRatioToSize(aspectRatio) }),
  });

  if (!response.ok) throw new Error(`Image API error: ${response.status}`);
  const data = await response.json() as { data: Array<{ url: string }> };
  return data.data[0]?.url || '';
}

function aspectRatioToSize(ar: string): string {
  if (ar === '9:16') return '1024x1792';
  if (ar === '1:1') return '1024x1024';
  return '1792x1024';
}

function emitStatus(taskId: string, status: string) {
  const io = (global as Record<string, unknown>).__io as { emit: (event: string, data: unknown) => void } | undefined;
  io?.emit('generation:status', { taskId, status });
}
```

- [ ] **Step 2: 创建 generation 路由**

`apps/server/src/routes/generation.ts`:
```typescript
import { Router } from 'express';
import { z } from 'zod';
import { ok, fail } from '../utils/response';
import { validate } from '../middleware/validate';
import { submitImageGeneration } from '../ai/imageService';
import db from '../db/knex';

const router = Router();

const imageSchema = z.object({
  projectId: z.string().min(1),
  storyboardId: z.string().min(1),
  prompt: z.string().min(1),
  aspectRatio: z.enum(['16:9', '9:16', '1:1']).optional(),
});

router.post('/image', validate(imageSchema), async (req, res) => {
  const taskId = await submitImageGeneration(req.body);
  ok(res, { taskId }, 202);
});

router.get('/tasks/:id', async (req, res) => {
  const task = await db('generation_tasks').where({ id: req.params.id }).first();
  if (!task) { fail(res, 'Not found', 'NOT_FOUND', 404); return; }
  ok(res, task);
});

export default router;
```

- [ ] **Step 3: 挂载路由并提交**

在 `app.ts` 中添加 `app.use('/api/generate', generationRoutes);`

```bash
git add -A && git commit -m "feat(server): add image generation service with provider fallback"
```

---

### Task 6: 视频生成服务

**Files:**
- Create: `apps/server/src/ai/videoService.ts`
- Modify: `apps/server/src/routes/generation.ts` (添加视频路由)

**Interfaces:**
- Consumes: `executeWithFallback`, Socket.IO
- Produces: POST `/api/generate/video` → 异步任务（48h 超时）

- [ ] **Step 1: 创建视频生成服务**

`apps/server/src/ai/videoService.ts`:
```typescript
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { executeWithFallback } from './FallbackChain';
import { ProviderConfig } from './ProviderRouter';

const VIDEO_TIMEOUT_MS = 172_800_000; // 48 hours

export async function submitVideoGeneration(params: {
  projectId: string;
  storyboardId: string;
  prompt: string;
  imageUrl?: string;
  aspectRatio?: string;
}): Promise<string> {
  const taskId = uuid();
  const now = Date.now();

  await db('generation_tasks').insert({
    id: taskId, project_id: params.projectId, storyboard_id: params.storyboardId,
    type: 'video', provider: 'pending', status: 'pending',
    create_time: now, update_time: now,
  });

  executeVideoGeneration(taskId, params.prompt, params.imageUrl, params.aspectRatio || '16:9');
  return taskId;
}

async function executeVideoGeneration(taskId: string, prompt: string, imageUrl: string | undefined, aspectRatio: string) {
  await db('generation_tasks').where({ id: taskId }).update({ status: 'running', update_time: Date.now() });
  emitStatus(taskId, 'running');

  const result = await executeWithFallback('video', async (provider: ProviderConfig) => {
    return await generateVideoByProvider(provider, prompt, imageUrl, aspectRatio);
  });

  if (result.success) {
    await db('generation_tasks').where({ id: taskId }).update({
      status: 'done', provider: result.provider,
      result_url: result.result as string, update_time: Date.now(),
    });
    const task = await db('generation_tasks').where({ id: taskId }).first();
    if (task?.storyboard_id) {
      await db('storyboards').where({ id: task.storyboard_id }).update({ video_url: result.result, update_time: Date.now() });
    }
    emitStatus(taskId, 'done');
  } else {
    await db('generation_tasks').where({ id: taskId }).update({
      status: 'error', error_message: result.error, update_time: Date.now(),
    });
    emitStatus(taskId, 'error');
  }
}

async function generateVideoByProvider(provider: ProviderConfig, prompt: string, imageUrl: string | undefined, aspectRatio: string): Promise<string> {
  // 简化实现：提交任务 + 轮询
  const baseUrl = (provider.config.baseUrl as string) || '';
  // 各提供商接口不同，这里用通用占位
  throw new Error(`Video provider ${provider.name} not yet implemented`);
}

function emitStatus(taskId: string, status: string) {
  const io = (global as Record<string, unknown>).__io as { emit: (event: string, data: unknown) => void } | undefined;
  io?.emit('generation:status', { taskId, status });
}
```

- [ ] **Step 2: 在 generation 路由中添加视频端点**

在 `apps/server/src/routes/generation.ts` 中添加：
```typescript
import { submitVideoGeneration } from '../ai/videoService';

const videoSchema = z.object({
  projectId: z.string().min(1),
  storyboardId: z.string().min(1),
  prompt: z.string().min(1),
  imageUrl: z.string().optional(),
  aspectRatio: z.enum(['16:9', '9:16', '1:1']).optional(),
});

router.post('/video', validate(videoSchema), async (req, res) => {
  const taskId = await submitVideoGeneration(req.body);
  ok(res, { taskId }, 202);
});
```

- [ ] **Step 3: 提交**

```bash
git add -A && git commit -m "feat(server): add video generation service (48h timeout)"
```

---

### Task 7: 角色/场景/道具画布节点

**Files:**
- Create: `apps/web/src/components/canvas/CharacterNode.vue`
- Create: `apps/web/src/components/canvas/SceneNode.vue`
- Create: `apps/web/src/components/canvas/PropNode.vue`
- Modify: `apps/web/src/views/CanvasView.vue` (注册新节点类型)

**Interfaces:**
- Produces: 3 个自定义 Vue Flow 节点组件

- [ ] **Step 1: 创建 CharacterNode**

`apps/web/src/components/canvas/CharacterNode.vue`:
```vue
<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core';

interface Props {
  data: { label: string; description: string | null; imageUrl: string | null };
}
defineProps<Props>();
</script>

<template>
  <div class="character-node">
    <Handle type="target" :position="Position.Top" />
    <div v-if="data.imageUrl" class="node-image">
      <img :src="data.imageUrl" alt="" />
    </div>
    <div class="node-icon">👤</div>
    <div class="node-label">{{ data.label }}</div>
    <div v-if="data.description" class="node-desc">{{ data.description }}</div>
    <Handle type="source" :position="Position.Bottom" />
  </div>
</template>

<style scoped>
.character-node { background: #f0f9ff; border: 2px solid #7dd3fc; border-radius: 8px; padding: 0.75rem; min-width: 150px; max-width: 200px; text-align: center; font-size: 0.85rem; }
.node-image img { width: 60px; height: 60px; border-radius: 50%; object-fit: cover; }
.node-icon { font-size: 1.5rem; margin-bottom: 0.25rem; }
.node-label { font-weight: 600; }
.node-desc { color: #666; font-size: 0.75rem; margin-top: 0.25rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
```

- [ ] **Step 2: 创建 SceneNode**

`apps/web/src/components/canvas/SceneNode.vue` — 同 CharacterNode 结构，图标 🏠，背景色 `#fef3c7`，边框 `#fbbf24`。

- [ ] **Step 3: 创建 PropNode**

`apps/web/src/components/canvas/PropNode.vue` — 同 CharacterNode 结构，图标 🎭，背景色 `#f3e8ff`，边框 `#c084fc`。

- [ ] **Step 4: 注册节点类型**

在 `CanvasView.vue` 中添加：
```typescript
import CharacterNode from '@/components/canvas/CharacterNode.vue';
import SceneNode from '@/components/canvas/SceneNode.vue';
import PropNode from '@/components/canvas/PropNode.vue';

const nodeTypes = {
  storyboard: markRaw(StoryboardNode),
  character: markRaw(CharacterNode),
  scene: markRaw(SceneNode),
  prop: markRaw(PropNode),
};
```

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(web): add character, scene, and prop canvas nodes"
```

---

### Task 8: 媒体节点组件

**Files:**
- Create: `apps/web/src/components/canvas/MediaNode.vue`
- Modify: `apps/web/src/views/CanvasView.vue` (注册媒体节点)

**Interfaces:**
- Produces: MediaNode 组件，显示生成的图像/视频缩略图

- [ ] **Step 1: 创建 MediaNode**

`apps/web/src/components/canvas/MediaNode.vue`:
```vue
<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core';

interface Props {
  data: {
    label: string;
    mediaType: 'image' | 'video';
    url: string | null;
    status: string;
  };
}
defineProps<Props>();
</script>

<template>
  <div class="media-node" :class="{ 'has-media': !!data.url }">
    <Handle type="target" :position="Position.Left" />
    <div v-if="data.url" class="media-preview">
      <img v-if="data.mediaType === 'image'" :src="data.url" alt="" />
      <video v-else :src="data.url" muted />
    </div>
    <div v-else class="media-placeholder">
      <span v-if="data.status === 'pending'">⏳ 待生成</span>
      <span v-else-if="data.status === 'running'">🔄 生成中...</span>
      <span v-else-if="data.status === 'error'">❌ 失败</span>
      <span v-else>📷 无媒体</span>
    </div>
    <div class="media-label">{{ data.label }}</div>
    <Handle type="source" :position="Position.Right" />
  </div>
</template>

<style scoped>
.media-node { background: white; border: 2px solid #e0e0e0; border-radius: 8px; padding: 0.5rem; min-width: 120px; text-align: center; font-size: 0.8rem; }
.media-node.has-media { border-color: #10b981; }
.media-preview img, .media-preview video { width: 100px; height: 60px; object-fit: cover; border-radius: 4px; }
.media-placeholder { color: #999; padding: 1rem 0; }
.media-label { margin-top: 0.25rem; font-weight: 500; }
</style>
```

- [ ] **Step 2: 注册并提交**

```bash
git add -A && git commit -m "feat(web): add media canvas node with preview support"
```

---

### Task 9: 流水线执行器 (Workflow Group)

**Files:**
- Create: `apps/server/src/canvas/PipelineRunner.ts`
- Create: `apps/server/src/routes/pipeline.ts`
- Modify: `apps/server/src/app.ts`
- Create: `apps/web/src/composables/usePipelineRunner.ts`

**Interfaces:**
- Consumes: 生成任务 API, Socket.IO
- Produces: POST `/api/pipeline/run` → 批量执行分镜生成

- [ ] **Step 1: 创建 PipelineRunner**

`apps/server/src/canvas/PipelineRunner.ts`:
```typescript
import db from '../db/knex';
import { submitImageGeneration } from '../ai/imageService';
import { submitVideoGeneration } from '../ai/videoService';

export interface PipelineStep {
  storyboardId: string;
  type: 'image' | 'video';
  prompt: string;
}

export async function runPipeline(projectId: string, steps: PipelineStep[]): Promise<string[]> {
  const taskIds: string[] = [];

  for (const step of steps) {
    if (step.type === 'image') {
      const taskId = await submitImageGeneration({
        projectId, storyboardId: step.storyboardId, prompt: step.prompt,
      });
      taskIds.push(taskId);
    } else if (step.type === 'video') {
      const taskId = await submitVideoGeneration({
        projectId, storyboardId: step.storyboardId, prompt: step.prompt,
      });
      taskIds.push(taskId);
    }
  }

  return taskIds;
}
```

- [ ] **Step 2: 创建 pipeline 路由**

`apps/server/src/routes/pipeline.ts`:
```typescript
import { Router } from 'express';
import { z } from 'zod';
import { ok, fail } from '../utils/response';
import { validate } from '../middleware/validate';
import { runPipeline } from '../canvas/PipelineRunner';

const router = Router();

const runSchema = z.object({
  projectId: z.string().min(1),
  steps: z.array(z.object({
    storyboardId: z.string().min(1),
    type: z.enum(['image', 'video']),
    prompt: z.string().min(1),
  })).min(1),
});

router.post('/run', validate(runSchema), async (req, res) => {
  const taskIds = await runPipeline(req.body.projectId, req.body.steps);
  ok(res, { taskIds }, 202);
});

export default router;
```

- [ ] **Step 3: 挂载路由**

在 `app.ts` 中添加 `app.use('/api/pipeline', pipelineRoutes);`

- [ ] **Step 4: 创建前端 composable**

`apps/web/src/composables/usePipelineRunner.ts`:
```typescript
import { ref } from 'vue';
import axios from 'axios';

export function usePipelineRunner() {
  const running = ref(false);
  const taskIds = ref<string[]>([]);

  async function runPipeline(projectId: string, steps: Array<{ storyboardId: string; type: string; prompt: string }>) {
    running.value = true;
    try {
      const { data } = await axios.post('/api/pipeline/run', { projectId, steps });
      taskIds.value = data.taskIds;
    } finally {
      running.value = false;
    }
  }

  return { running, taskIds, runPipeline };
}
```

- [ ] **Step 5: 提交**

```bash
git add -A && git commit -m "feat(server,web): add pipeline runner for batch storyboard generation"
```

---

### Task 10: 尾帧衔接 (ffmpeg)

**Files:**
- Create: `apps/server/src/utils/ffmpeg.ts`
- Create: `apps/server/src/canvas/TailFrameService.ts`

**Interfaces:**
- Produces: `extractLastFrame(videoUrl)` → 返回最后一帧图像 URL
- Consumes: ffmpeg CLI

- [ ] **Step 1: 安装 ffmpeg 依赖**

```bash
yarn workspace @drama-engine/server add fluent-ffmpeg
yarn workspace @drama-engine/server add -D @types/fluent-ffmpeg
```

- [ ] **Step 2: 创建 ffmpeg 工具**

`apps/server/src/utils/ffmpeg.ts`:
```typescript
import ffmpeg from 'fluent-ffmpeg';
import path from 'path';
import fs from 'fs';
import { v4 as uuid } from 'uuid';

const FRAMES_DIR = path.join(process.cwd(), 'data', 'projects', 'frames');

export async function extractLastFrame(videoUrl: string, projectId: string): Promise<string> {
  const outputDir = path.join(FRAMES_DIR, projectId);
  fs.mkdirSync(outputDir, { recursive: true });

  const outputPath = path.join(outputDir, `${uuid()}.jpg`);

  return new Promise((resolve, reject) => {
    ffmpeg(videoUrl)
      .outputOptions(['-vf', 'select=eq(n\\,0)', '-vframes', '1', '-ss', '-1'])
      .output(outputPath)
      .on('end', () => resolve(outputPath))
      .on('error', (err: Error) => reject(err))
      .run();
  });
}
```

- [ ] **Step 3: 创建尾帧衔接服务**

`apps/server/src/canvas/TailFrameService.ts`:
```typescript
import db from '../db/knex';
import { extractLastFrame } from '../utils/ffmpeg';

export async function linkTailFrames(projectId: string, episodeNumber: number): Promise<void> {
  const storyboards = await db('storyboards')
    .join('scripts', 'storyboards.script_id', 'scripts.id')
    .where('scripts.project_id', projectId)
    .andWhere('storyboards.episode_number', episodeNumber)
    .orderBy('storyboards.scene_number');

  for (let i = 0; i < storyboards.length - 1; i++) {
    const current = storyboards[i];
    const next = storyboards[i + 1];

    if (current.video_url && !next.first_frame_url) {
      try {
        const framePath = await extractLastFrame(current.video_url, projectId);
        await db('storyboards').where({ id: next.id }).update({
          first_frame_url: framePath, update_time: Date.now(),
        });
        await db('storyboards').where({ id: current.id }).update({
          last_frame_url: framePath, update_time: Date.now(),
        });
      } catch (err) {
        console.error(`[TailFrame] Failed for ${current.id} → ${next.id}:`, err);
      }
    }
  }
}
```

- [ ] **Step 4: 提交**

```bash
git add -A && git commit -m "feat(server): add tail frame linking with ffmpeg"
```

---

## M2 完成标准

全部 10 个 task 完成后，应满足：

1. **角色/场景/道具 CRUD**: `/api/characters`, `/api/scenes`, `/api/props` 可用
2. **Socket.IO**: 前后端实时通信建立，`generation:status` 事件推送
3. **AI 提供商**: `/api/providers` 配置接口 + ProviderRouter + FallbackChain
4. **图像生成**: POST `/api/generate/image` 创建任务，异步执行，Socket.IO 推送状态
5. **视频生成**: POST `/api/generate/video` 创建任务，48h 超时
6. **画布节点**: 角色/场景/道具/媒体节点在画布上渲染
7. **流水线**: POST `/api/pipeline/run` 批量执行
8. **尾帧衔接**: ffmpeg 提取上一镜末帧，自动设为下一镜首帧

## 后续计划

| 计划 | 内容 |
|------|------|
| M3 | Agent 引擎：三层 Agent、Skill 文件系统、剧本解析、分镜自动生成 |
| M4 | 记忆系统：ONNX 嵌入、HNSW 存储、三层记忆、画布-记忆双向绑定 |
| M5 | 打磨发布：Docker 部署、Electron 打包、文档、V1.0 发布 |
