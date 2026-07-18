# DramaEngine M4: 记忆系统 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现三层记忆系统（短期消息→自动摘要→RAG 语义检索），ONNX 本地向量嵌入，HNSW 向量索引，画布-记忆双向绑定。

**Architecture:** 每条 Agent 对话自动存入 memories 表。累积 20 条消息或 4000 tokens 时触发自动摘要。用户查询时通过 ONNX 嵌入 + HNSW 检索 top-K 相关记忆。画布节点可关联记忆，记忆变更自动推送到画布。

**Tech Stack:** @huggingface/transformers (ONNX), hnswlib-node, SQLite (memories table), Socket.IO

## Global Constraints

- `strict: true` TypeScript，不允许 `any`
- ONNX 模型: all-MiniLM-L6-v2 (384 维, fp16)
- 摘要阈值: 20 条消息 / 4000 tokens / 一集完成（先到者触发）
- 记忆 isolation_key 格式: `{projectId}:{agentType}`
- 向量索引文件: `data/projects/{id}/vectors.hnsw`
- Git 提交 `type(scope): description`

---

### Task 1: ONNX 嵌入引擎

**Files:**
- Create: `apps/server/src/memory/EmbeddingEngine.ts`
- Install: `@huggingface/transformers`

**Interfaces:**
- Produces: `embed(text)` → Float32Array(384), `embedBatch(texts)` → Float32Array[]

- [ ] **Step 1: 安装依赖**

```bash
yarn workspace @drama-engine/server add @huggingface/transformers
```

- [ ] **Step 2: 创建嵌入引擎**

`apps/server/src/memory/EmbeddingEngine.ts`:
```typescript
import { pipeline, env } from '@huggingface/transformers';
import path from 'path';

env.allowRemoteModels = false;
env.localModelPath = path.join(process.cwd(), 'data', 'models');

type FeatureExtractionPipeline = Awaited<ReturnType<typeof pipeline<'feature-extraction'>>>;

let extractor: FeatureExtractionPipeline | null = null;

async function getExtractor(): Promise<FeatureExtractionPipeline> {
  if (!extractor) {
    extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
      dtype: 'fp16',
    });
  }
  return extractor;
}

export async function embed(text: string): Promise<Float32Array> {
  const pipe = await getExtractor();
  const output = await pipe(text, { pooling: 'mean', normalize: true });
  return new Float32Array(output.data as Float32Array);
}

export async function embedBatch(texts: string[]): Promise<Float32Array[]> {
  const pipe = await getExtractor();
  const results: Float32Array[] = [];
  for (const text of texts) {
    const output = await pipe(text, { pooling: 'mean', normalize: true });
    results.push(new Float32Array(output.data as Float32Array));
  }
  return results;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot; // vectors are already normalized
}
```

- [ ] **Step 3: 提交**

```bash
git add -A && git commit -m "feat(server): add ONNX embedding engine with all-MiniLM-L6-v2"
```

---

### Task 2: HNSW 向量存储

**Files:**
- Create: `apps/server/src/memory/VectorStore.ts`
- Install: `hnswlib-node`

**Interfaces:**
- Produces: `insert(id, vector)`, `search(query, topK)`, `save()`, `load()`

- [ ] **Step 1: 安装依赖**

```bash
yarn workspace @drama-engine/server add hnswlib-node
```

- [ ] **Step 2: 创建向量存储**

`apps/server/src/memory/VectorStore.ts`:
```typescript
import { HierarchicalNSW } from 'hnswlib-node';
import fs from 'fs';
import path from 'path';

const DIMENSIONS = 384; // all-MiniLM-L6-v2
const MAX_ELEMENTS = 100_000;

export class VectorStore {
  private index: HierarchicalNSW;
  private idMap: Map<number, string> = new Map();
  private reverseIdMap: Map<string, number> = new Map();
  private nextInternalId = 0;
  private indexPath: string;

  constructor(projectId: string) {
    this.indexPath = path.join(process.cwd(), 'data', 'projects', projectId, 'vectors.hnsw');
    this.index = new HierarchicalNSW('cosine', DIMENSIONS);
    this.index.initIndex(MAX_ELEMENTS);
  }

  insert(id: string, vector: Float32Array): void {
    if (this.reverseIdMap.has(id)) return; // already exists
    const internalId = this.nextInternalId++;
    this.idMap.set(internalId, id);
    this.reverseIdMap.set(id, internalId);
    this.index.addPoint(Array.from(vector), internalId);
  }

  search(query: Float32Array, topK: number = 5): Array<{ id: string; score: number }> {
    if (this.nextInternalId === 0) return [];
    const k = Math.min(topK, this.nextInternalId);
    const result = this.index.searchKnn(Array.from(query), k);
    return result.neighbors.map((internalId, i) => ({
      id: this.idMap.get(internalId)!,
      score: 1 - result.distances[i],
    }));
  }

  remove(id: string): void {
    const internalId = this.reverseIdMap.get(id);
    if (internalId !== undefined) {
      this.index.markDelete(internalId);
      this.idMap.delete(internalId);
      this.reverseIdMap.delete(id);
    }
  }

  get size(): number {
    return this.nextInternalId;
  }

  save(): void {
    const dir = path.dirname(this.indexPath);
    fs.mkdirSync(dir, { recursive: true });
    this.index.writeIndex(this.indexPath);
    // Save ID map
    const mapData = Object.fromEntries(this.idMap);
    fs.writeFileSync(this.indexPath + '.map.json', JSON.stringify(mapData));
  }

  load(): boolean {
    if (!fs.existsSync(this.indexPath)) return false;
    this.index.readIndex(this.indexPath);
    const mapRaw = fs.readFileSync(this.indexPath + '.map.json', 'utf-8');
    const mapData = JSON.parse(mapRaw) as Record<string, string>;
    for (const [internalStr, id] of Object.entries(mapData)) {
      const internalId = parseInt(internalStr, 10);
      this.idMap.set(internalId, id);
      this.reverseIdMap.set(id, internalId);
      this.nextInternalId = Math.max(this.nextInternalId, internalId + 1);
    }
    return true;
  }
}

// 单例缓存
const stores = new Map<string, VectorStore>();

export function getVectorStore(projectId: string): VectorStore {
  if (!stores.has(projectId)) {
    const store = new VectorStore(projectId);
    store.load(); // 尝试加载已有索引
    stores.set(projectId, store);
  }
  return stores.get(projectId)!;
}
```

- [ ] **Step 3: 提交**

```bash
git add -A && git commit -m "feat(server): add HNSW vector store with persistence"
```

---

### Task 3: 记忆管理器

**Files:**
- Create: `apps/server/src/memory/MemoryManager.ts`
- Create: `apps/server/src/memory/Summarizer.ts`
- Create: `apps/server/src/memory/Retriever.ts`

**Interfaces:**
- Produces: `storeMessage()`, `retrieve()`, `deepRetrieve()`, `summarizeIfNeeded()`

- [ ] **Step 1: 创建 Summarizer**

`apps/server/src/memory/Summarizer.ts`:
```typescript
import db from '../db/knex';
import { generateText } from '../ai/providers/openai-compatible';
import { getDefaultProvider } from '../ai/provider-router';
import { embed } from './EmbeddingEngine';
import { v4 as uuid } from 'uuid';

const SUMMARIZE_THRESHOLD = 20;
const TOKEN_THRESHOLD = 4000;

export async function summarizeIfNeeded(isolationKey: string): Promise<boolean> {
  const unsummarized = await db('memories')
    .where({ isolation_key: isolationKey, type: 'message', summarized: 0 })
    .orderBy('create_time', 'asc');

  if (unsummarized.length < SUMMARIZE_THRESHOLD) return false;

  const provider = await getDefaultProvider('text');
  if (!provider) return false;

  const messagesText = unsummarized
    .map((m: Record<string, unknown>) => `[${m.role}] ${m.content}`)
    .join('\n');

  const prompt = `请将以下对话压缩为一段摘要（不超过500字），保留关键信息：\n\n${messagesText}`;
  const summary = await generateText(prompt, provider);
  const summaryEmbedding = await embed(summary);

  const now = Date.now();
  await db('memories').insert({
    id: uuid(),
    isolation_key: isolationKey,
    type: 'summary',
    role: 'system',
    name: null,
    content: summary,
    embedding: JSON.stringify(Array.from(summaryEmbedding)),
    related_message_ids: JSON.stringify(unsummarized.map((m: Record<string, unknown>) => m.id)),
    summarized: 0,
    canvas_binding: null,
    create_time: now,
  });

  // 标记原始消息为已摘要
  const ids = unsummarized.map((m: Record<string, unknown>) => m.id);
  await db('memories').whereIn('id', ids).update({ summarized: 1 });

  return true;
}
```

- [ ] **Step 2: 创建 Retriever**

`apps/server/src/memory/Retriever.ts`:
```typescript
import db from '../db/knex';
import { embed } from './EmbeddingEngine';
import { getVectorStore } from './VectorStore';
import { generateText } from '../ai/providers/openai-compatible';
import { getDefaultProvider } from '../ai/provider-router';
import { extractJson } from '../utils/json';

export interface RetrieveResult {
  memories: Array<{ id: string; content: string; score: number }>;
  summaries: Array<{ id: string; content: string }>;
  recentMessages: Array<{ id: string; role: string; content: string }>;
}

export async function retrieve(isolationKey: string, query: string, topK: number = 5): Promise<RetrieveResult> {
  const queryVector = await embed(query);
  const store = getVectorStore(isolationKey.split(':')[0]);

  // 向量检索
  const vectorResults = store.search(queryVector, topK);
  const memoryIds = vectorResults.map((r) => r.id);
  const memories = memoryIds.length > 0
    ? await db('memories').whereIn('id', memoryIds)
    : [];

  const memoryMap = new Map(memories.map((m: Record<string, unknown>) => [m.id, m]));
  const rankedMemories = vectorResults
    .map((r) => ({
      id: r.id,
      content: (memoryMap.get(r.id) as Record<string, unknown>)?.content as string || '',
      score: r.score,
    }))
    .filter((m) => m.content);

  // 最近摘要
  const summaries = await db('memories')
    .where({ isolation_key: isolationKey, type: 'summary' })
    .orderBy('create_time', 'desc')
    .limit(5);

  // 最近未摘要消息
  const recentMessages = await db('memories')
    .where({ isolation_key: isolationKey, type: 'message', summarized: 0 })
    .orderBy('create_time', 'desc')
    .limit(10);

  return {
    memories: rankedMemories,
    summaries: summaries.map((s: Record<string, unknown>) => ({ id: s.id as string, content: s.content as string })),
    recentMessages: recentMessages.map((m: Record<string, unknown>) => ({
      id: m.id as string,
      role: m.role as string,
      content: m.content as string,
    })),
  };
}

export async function deepRetrieve(isolationKey: string, keyword: string): Promise<RetrieveResult> {
  // 第一阶段：向量检索摘要
  const queryVector = await embed(keyword);
  const store = getVectorStore(isolationKey.split(':')[0]);
  const vectorResults = store.search(queryVector, 5);

  const summaryIds = vectorResults.map((r) => r.id);
  const summaries = summaryIds.length > 0
    ? await db('memories').whereIn('id', summaryIds).andWhere({ type: 'summary' })
    : [];

  // 第二阶段：LLM 判断相关性
  const provider = await getDefaultProvider('text');
  if (!provider || summaries.length === 0) {
    return { memories: [], summaries: [], recentMessages: [] };
  }

  const summariesText = summaries
    .map((s: Record<string, unknown>) => `[${s.id}] ${s.content}`)
    .join('\n');

  const prompt = `关键词: ${keyword}\n\n以下摘要中，哪些与关键词相关？返回相关摘要的 ID 列表（JSON 数组）。\n\n${summariesText}`;
  const response = await generateText(prompt, provider);
  const relevantIds = extractJson(response);

  if (!Array.isArray(relevantIds)) {
    return { memories: [], summaries: [], recentMessages: [] };
  }

  // 展开相关摘要的原始消息
  const relevantSummaries = summaries.filter((s: Record<string, unknown>) => relevantIds.includes(s.id));
  const allMessageIds = relevantSummaries.flatMap((s: Record<string, unknown>) => {
    try { return JSON.parse(s.related_message_ids as string || '[]'); } catch { return []; }
  });

  const messages = allMessageIds.length > 0
    ? await db('memories').whereIn('id', allMessageIds).limit(20)
    : [];

  return {
    memories: messages.map((m: Record<string, unknown>) => ({
      id: m.id as string,
      content: m.content as string,
      score: 1,
    })),
    summaries: relevantSummaries.map((s: Record<string, unknown>) => ({
      id: s.id as string,
      content: s.content as string,
    })),
    recentMessages: [],
  };
}
```

- [ ] **Step 3: 创建 MemoryManager**

`apps/server/src/memory/MemoryManager.ts`:
```typescript
import { v4 as uuid } from 'uuid';
import db from '../db/knex';
import { embed } from './EmbeddingEngine';
import { getVectorStore } from './VectorStore';
import { summarizeIfNeeded } from './Summarizer';
import { retrieve, deepRetrieve, RetrieveResult } from './Retriever';
import { emitEvent } from '../utils/socket-emit';

export interface StoreMessageParams {
  isolationKey: string;
  role: string;
  content: string;
  agentType?: string;
  canvasBinding?: Record<string, unknown>;
}

export async function storeMessage(params: StoreMessageParams): Promise<string> {
  const id = uuid();
  const now = Date.now();

  const embedding = await embed(params.content);

  await db('memories').insert({
    id,
    isolation_key: params.isolationKey,
    type: 'message',
    role: params.role,
    name: params.agentType || null,
    content: params.content,
    embedding: JSON.stringify(Array.from(embedding)),
    related_message_ids: JSON.stringify([]),
    summarized: 0,
    canvas_binding: params.canvasBinding ? JSON.stringify(params.canvasBinding) : null,
    create_time: now,
  });

  // 添加到向量索引
  const projectId = params.isolationKey.split(':')[0];
  const store = getVectorStore(projectId);
  store.insert(id, embedding);

  // 检查是否需要摘要
  await summarizeIfNeeded(params.isolationKey).catch(console.error);

  emitEvent('memory:stored', { id, isolationKey: params.isolationKey });

  return id;
}

export async function retrieveMemories(isolationKey: string, query: string, topK?: number): Promise<RetrieveResult> {
  return retrieve(isolationKey, query, topK);
}

export async function deepRetrieveMemories(isolationKey: string, keyword: string): Promise<RetrieveResult> {
  return deepRetrieve(isolationKey, keyword);
}

export async function getMemoriesForNode(nodeId: string): Promise<Array<{ id: string; content: string; type: string }>> {
  const memories = await db('memories')
    .whereRaw("json_extract(canvas_binding, '$.sourceNodeId') = ?", [nodeId])
    .orWhereRaw("json_extract(canvas_binding, '$.linkedNodeIds') LIKE ?", [`%${nodeId}%`])
    .orderBy('create_time', 'desc')
    .limit(20);

  return memories.map((m: Record<string, unknown>) => ({
    id: m.id as string,
    content: m.content as string,
    type: m.type as string,
  }));
}
```

- [ ] **Step 4: 提交**

```bash
git add -A && git commit -m "feat(server): add memory manager with summarization and RAG retrieval"
```

---

### Task 4: 记忆 API 路由

**Files:**
- Create: `apps/server/src/routes/memory.ts`
- Modify: `apps/server/src/app.ts`

**Interfaces:**
- Produces: POST `/api/memory/store`, POST `/api/memory/retrieve`, POST `/api/memory/deep-retrieve`, GET `/api/memory/node/:nodeId`

- [ ] **Step 1: 创建路由**

`apps/server/src/routes/memory.ts`:
```typescript
import { Router } from 'express';
import { z } from 'zod';
import { ok, fail } from '../utils/response';
import { validate } from '../middleware/validate';
import { storeMessage, retrieveMemories, deepRetrieveMemories, getMemoriesForNode } from '../memory/MemoryManager';

const router = Router();

const storeSchema = z.object({
  isolationKey: z.string().min(1),
  role: z.enum(['user', 'assistant', 'system', 'agent']),
  content: z.string().min(1),
  agentType: z.string().optional(),
  canvasBinding: z.record(z.string(), z.unknown()).optional(),
});

const retrieveSchema = z.object({
  isolationKey: z.string().min(1),
  query: z.string().min(1),
  topK: z.number().int().min(1).max(20).optional(),
});

router.post('/store', validate(storeSchema), async (req, res) => {
  const id = await storeMessage(req.body);
  ok(res, { id }, 201);
});

router.post('/retrieve', validate(retrieveSchema), async (req, res) => {
  const result = await retrieveMemories(req.body.isolationKey, req.body.query, req.body.topK);
  ok(res, result);
});

router.post('/deep-retrieve', validate(retrieveSchema), async (req, res) => {
  const result = await deepRetrieveMemories(req.body.isolationKey, req.body.query);
  ok(res, result);
});

router.get('/node/:nodeId', async (req, res) => {
  const memories = await getMemoriesForNode(req.params.nodeId);
  ok(res, memories);
});

export default router;
```

- [ ] **Step 2: 挂载路由并提交**

在 `app.ts` 中添加 `app.use('/api/memory', memoryRoutes);`

```bash
git add -A && git commit -m "feat(server): add memory API routes (store, retrieve, deep-retrieve)"
```

---

### Task 5: Agent 集成记忆

**Files:**
- Modify: `apps/server/src/agents/core/AgentOrchestrator.ts`
- Modify: `apps/server/src/agents/core/DecisionAgent.ts`

**Interfaces:**
- Agent 执行前自动检索相关记忆
- Agent 执行后自动存储结果到记忆

- [ ] **Step 1: 修改 AgentOrchestrator**

在 `executeAgent` 函数中：
1. 执行前：调用 `retrieveMemories()` 检索相关记忆，注入到 context
2. 执行后：调用 `storeMessage()` 存储 Agent 输出

```typescript
import { storeMessage, retrieveMemories } from '../../memory/MemoryManager';

// 在 executeAgent 开头添加：
const isolationKey = `${context.projectId}:agent`;
const memories = await retrieveMemories(isolationKey, userMessage);
context.metadata.relevantMemories = memories;

// 在每个 executor 完成后添加：
await storeMessage({
  isolationKey,
  role: 'agent',
  content: JSON.stringify(output),
  agentType: task.executor,
});
```

- [ ] **Step 2: 提交**

```bash
git add -A && git commit -m "feat(server): integrate memory system with Agent orchestrator"
```

---

### Task 6: 画布-记忆绑定 UI

**Files:**
- Create: `apps/web/src/components/canvas/MemoryNode.vue`
- Modify: `apps/web/src/views/CanvasView.vue` (注册记忆节点)
- Create: `apps/web/src/composables/useMemoryBinding.ts`

**Interfaces:**
- 记忆节点在画布上显示某实体的聚合记忆
- 点击 📎 图标查看关联记忆

- [ ] **Step 1: 创建 MemoryNode**

`apps/web/src/components/canvas/MemoryNode.vue`:
```vue
<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core';

interface Props {
  data: {
    label: string;
    entityName: string;
    memoryCount: number;
    summary: string;
  };
}
defineProps<Props>();
</script>

<template>
  <div class="memory-node">
    <Handle type="target" :position="Position.Left" />
    <div class="node-header">
      <span class="node-icon">🧠</span>
      <span class="node-label">{{ data.entityName }}</span>
      <span class="node-count">{{ data.memoryCount }}</span>
    </div>
    <div class="node-summary">{{ data.summary }}</div>
    <Handle type="source" :position="Position.Right" />
  </div>
</template>

<style scoped>
.memory-node { background: #fdf4ff; border: 2px solid #d946ef; border-radius: 8px; padding: 0.75rem; min-width: 180px; max-width: 220px; font-size: 0.85rem; }
.node-header { display: flex; align-items: center; gap: 0.4rem; margin-bottom: 0.4rem; font-weight: 600; }
.node-count { background: #d946ef; color: white; border-radius: 50%; width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; font-size: 0.7rem; margin-left: auto; }
.node-summary { color: #666; font-size: 0.75rem; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
</style>
```

- [ ] **Step 2: 创建 useMemoryBinding composable**

`apps/web/src/composables/useMemoryBinding.ts`:
```typescript
import { ref } from 'vue';
import axios from 'axios';

interface MemoryEntry {
  id: string;
  content: string;
  type: string;
  score?: number;
}

export function useMemoryBinding() {
  const memories = ref<MemoryEntry[]>([]);
  const loading = ref(false);

  async function fetchMemoriesForNode(nodeId: string) {
    loading.value = true;
    try {
      const { data } = await axios.get(`/api/memory/node/${nodeId}`);
      memories.value = data;
    } finally {
      loading.value = false;
    }
  }

  async function searchMemories(isolationKey: string, query: string) {
    loading.value = true;
    try {
      const { data } = await axios.post('/api/memory/retrieve', { isolationKey, query });
      memories.value = data.memories;
    } finally {
      loading.value = false;
    }
  }

  return { memories, loading, fetchMemoriesForNode, searchMemories };
}
```

- [ ] **Step 3: 注册记忆节点并提交**

在 CanvasView.vue 的 nodeTypes 中添加 `memory: markRaw(MemoryNode)`

```bash
git add -A && git commit -m "feat(web): add memory node and binding composable for canvas"
```

---

### Task 7: 记忆持久化与保存

**Files:**
- Modify: `apps/server/src/memory/VectorStore.ts` (自动保存)

**Interfaces:**
- 向量索引定期自动保存到磁盘

- [ ] **Step 1: 添加自动保存**

在 `insert()` 方法末尾添加：
```typescript
// 每 100 条自动保存
if (this.nextInternalId % 100 === 0) {
  this.save();
}
```

在 `MemoryManager.storeMessage()` 末尾添加：
```typescript
// 定期保存向量索引
const store = getVectorStore(projectId);
if (store.size % 100 === 0) {
  store.save();
}
```

- [ ] **Step 2: 提交**

```bash
git add -A && git commit -m "feat(server): add automatic vector index persistence"
```

---

## M4 完成标准

1. **ONNX 嵌入**: `embed(text)` 返回 384 维向量
2. **HNSW 存储**: `VectorStore` 支持 insert/search/save/load
3. **三层记忆**: 短期消息 → 自动摘要(20条触发) → RAG 语义检索
4. **记忆 API**: `/api/memory/store`, `/api/memory/retrieve`, `/api/memory/deep-retrieve`
5. **Agent 集成**: Agent 执行前后自动存取记忆
6. **画布绑定**: MemoryNode 组件 + useMemoryBinding composable

## 后续计划

| 计划 | 内容 |
|------|------|
| M5 | 打磨发布：Docker 部署、Electron 打包、文档、V1.0 发布 |
