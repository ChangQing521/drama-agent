# DramaEngine API 文档

基础路径: `http://localhost:5679/api`

所有请求和响应均为 JSON 格式。错误响应格式:

```json
{ "error": "错误信息", "code": "ERROR_CODE" }
```

---

## 健康检查

### GET /api/health

返回服务状态。

**响应** `200`
```json
{ "status": "ok", "version": "0.1.0", "uptime": 123.456 }
```

---

## 项目 (Projects)

### GET /api/projects

获取所有项目列表，按更新时间倒序。

**响应** `200`
```json
[
  {
    "id": "uuid",
    "name": "我的短剧",
    "description": "描述",
    "cover_image": null,
    "aspect_ratio": "16:9",
    "metadata": {},
    "create_time": 1719849600000,
    "update_time": 1719849600000
  }
]
```

### POST /api/projects

创建项目。

**请求体**
```json
{
  "name": "项目名称",
  "description": "可选描述",
  "aspectRatio": "16:9"
}
```

`aspectRatio` 可选值: `"16:9"` | `"9:16"` | `"1:1"`，默认 `"16:9"`。

**响应** `201` -- 返回创建的项目对象。

### GET /api/projects/:id

获取单个项目。

**响应** `200` -- 项目对象，或 `404`。

### PATCH /api/projects/:id

更新项目。

**请求体** (所有字段可选)
```json
{
  "name": "新名称",
  "description": "新描述",
  "coverImage": "url",
  "aspectRatio": "9:16",
  "metadata": {}
}
```

**响应** `200` -- 更新后的项目对象。

### DELETE /api/projects/:id

删除项目（级联删除关联的剧本、角色、场景等）。

**响应** `200`
```json
{ "deleted": true }
```

---

## 剧本 (Scripts)

### POST /api/scripts/import

导入剧本。

**请求体**
```json
{
  "projectId": "uuid",
  "title": "第一集",
  "content": "剧本正文内容...",
  "episodeNumber": 1
}
```

**响应** `201` -- 创建的剧本对象。

### GET /api/scripts?projectId=...

获取项目下的剧本列表，按集数排序。

**查询参数**
| 参数 | 类型 | 必需 | 说明 |
|------|------|------|------|
| projectId | string | 是 | 项目 ID |

**响应** `200` -- 剧本数组。

### GET /api/scripts/:id

获取单个剧本。

**响应** `200` -- 剧本对象，或 `404`。

### PATCH /api/scripts/:id

更新剧本。

**请求体** (所有字段可选)
```json
{
  "content": "更新后的剧本内容",
  "title": "新标题",
  "episodeNumber": 2,
  "status": "structured",
  "structuredData": {}
}
```

`status` 可选值: `"pending"` | `"imported"` | `"structured"` | `"error"`。

**响应** `200` -- 更新后的剧本对象。

### DELETE /api/scripts/:id

删除剧本（级联删除关联的分镜）。

**响应** `200`
```json
{ "deleted": true }
```

---

## 分镜 (Storyboards)

### GET /api/storyboards?projectId=...&episodeNumber=...

获取分镜列表。

**查询参数**
| 参数 | 类型 | 必需 | 说明 |
|------|------|------|------|
| projectId | string | 是 | 项目 ID |
| episodeNumber | number | 否 | 按集数筛选 |
| limit | number | 否 | 每页数量，默认 50，最大 100 |
| offset | number | 否 | 偏移量 |

**响应** `200` -- 分镜数组。

### POST /api/storyboards

创建分镜。

**请求体**
```json
{
  "scriptId": "uuid",
  "episodeNumber": 1,
  "sceneNumber": 1,
  "shotType": "medium",
  "cameraAngle": "eye-level",
  "cameraMovement": "static",
  "dialogue": "台词",
  "narration": "旁白",
  "action": "动作描述",
  "emotion": "情绪",
  "duration": 5,
  "imagePrompt": "图像生成提示词",
  "videoPrompt": "视频生成提示词",
  "characterIds": ["uuid"],
  "sceneId": "uuid",
  "propIds": ["uuid"],
  "canvasPosition": { "x": 100, "y": 200 }
}
```

`shotType` 可选值: `"close-up"` | `"medium"` | `"wide"` | `"extreme-close"` | `"over-shoulder"`

`cameraAngle` 可选值: `"eye-level"` | `"high"` | `"low"` | `"dutch"` | `"bird-eye"`

`cameraMovement` 可选值: `"static"` | `"pan"` | `"tilt"` | `"dolly"` | `"tracking"` | `"zoom"`

**响应** `201` -- 创建的分镜对象。

### GET /api/storyboards/:id

获取单个分镜。

**响应** `200` -- 分镜对象，或 `404`。

### PATCH /api/storyboards/:id

更新分镜。

**请求体** (所有字段可选)
```json
{
  "shotType": "close-up",
  "dialogue": "新台词",
  "imageUrl": "http://...",
  "videoUrl": "http://...",
  "firstFrameUrl": "http://...",
  "lastFrameUrl": "http://...",
  "status": "done",
  "canvasPosition": { "x": 300, "y": 400 },
  "metadata": {}
}
```

`status` 可选值: `"pending"` | `"generating"` | `"done"` | `"error"`

**响应** `200` -- 更新后的分镜对象。

### DELETE /api/storyboards/:id

删除分镜。

**响应** `200`
```json
{ "deleted": true }
```

---

## 角色 (Characters)

### GET /api/characters?projectId=...

获取角色列表。

**查询参数**
| 参数 | 类型 | 必需 | 说明 |
|------|------|------|------|
| projectId | string | 是 | 项目 ID |
| limit | number | 否 | 每页数量，默认 50，最大 100 |
| offset | number | 否 | 偏移量 |

**响应** `200` -- 角色数组。

### POST /api/characters

创建角色。

**请求体**
```json
{
  "projectId": "uuid",
  "name": "角色名",
  "description": "角色描述",
  "appearance": "外貌描述",
  "personality": "性格描述"
}
```

**响应** `201` -- 创建的角色对象。

### GET /api/characters/:id

获取单个角色。

**响应** `200` -- 角色对象，或 `404`。

### PATCH /api/characters/:id

更新角色。

**请求体** (所有字段可选)
```json
{
  "name": "新名称",
  "description": "新描述",
  "appearance": "新外貌",
  "personality": "新性格",
  "imageUrl": "http://...",
  "metadata": {}
}
```

**响应** `200` -- 更新后的角色对象。

### DELETE /api/characters/:id

删除角色。

**响应** `200`
```json
{ "deleted": true }
```

---

## 场景 (Scenes)

### GET /api/scenes?projectId=...

获取场景列表。

**查询参数** 同角色。

**响应** `200` -- 场景数组。

### POST /api/scenes

创建场景。

**请求体**
```json
{
  "projectId": "uuid",
  "name": "场景名",
  "description": "场景描述"
}
```

**响应** `201` -- 创建的场景对象。

### GET /api/scenes/:id

获取单个场景。

**响应** `200` -- 场景对象，或 `404`。

### PATCH /api/scenes/:id

更新场景。

**请求体** (所有字段可选)
```json
{
  "name": "新名称",
  "description": "新描述",
  "imageUrl": "http://...",
  "metadata": {}
}
```

**响应** `200` -- 更新后的场景对象。

### DELETE /api/scenes/:id

删除场景。

**响应** `200`
```json
{ "deleted": true }
```

---

## 道具 (Props)

### GET /api/props?projectId=...

获取道具列表。

**查询参数** 同角色。

**响应** `200` -- 道具数组。

### POST /api/props

创建道具。

**请求体**
```json
{
  "projectId": "uuid",
  "name": "道具名",
  "description": "道具描述"
}
```

**响应** `201` -- 创建的道具对象。

### GET /api/props/:id

获取单个道具。

**响应** `200` -- 道具对象，或 `404`。

### PATCH /api/props/:id

更新道具。

**请求体** (所有字段可选)
```json
{
  "name": "新名称",
  "description": "新描述",
  "imageUrl": "http://...",
  "metadata": {}
}
```

**响应** `200` -- 更新后的道具对象。

### DELETE /api/props/:id

删除道具。

**响应** `200`
```json
{ "deleted": true }
```

---

## AI 提供商 (Providers)

### GET /api/providers?category=...

获取提供商列表。`api_key` 字段不会返回给前端。

**查询参数**
| 参数 | 类型 | 必需 | 说明 |
|------|------|------|------|
| category | string | 否 | 按类别筛选: `"text"` / `"image"` / `"video"` |

**响应** `200` -- 提供商数组。

### POST /api/providers

创建提供商。

**请求体**
```json
{
  "name": "OpenAI",
  "category": "text",
  "config": { "baseUrl": "https://api.openai.com/v1", "model": "gpt-4o" },
  "apiKey": "sk-...",
  "isDefault": true
}
```

`category` 可选值: `"text"` | `"image"` | `"video"`

**响应** `201` -- 创建的提供商对象。

### GET /api/providers/:id

获取单个提供商（不含 api_key）。

**响应** `200` -- 提供商对象，或 `404`。

### POST /api/providers/:id/reveal-key

显式获取提供商的 API Key。

**响应** `200`
```json
{ "apiKey": "sk-..." }
```

### PATCH /api/providers/:id

更新提供商。

**请求体** (所有字段可选)
```json
{
  "name": "新名称",
  "config": {},
  "apiKey": "新key",
  "isDefault": true
}
```

**响应** `200` -- 更新后的提供商对象。

### DELETE /api/providers/:id

删除提供商。

**响应** `200`
```json
{ "deleted": true }
```

### POST /api/providers/:id/test

测试提供商连接。对 text 类型提供商会尝试调用 `/v1/models` 端点。

**响应** `200`
```json
{ "connected": true, "provider": "OpenAI" }
```

---

## 生成 (Generation)

### POST /api/generate/image

提交图像生成任务。异步执行，通过 Socket.IO 推送状态。

**请求体**
```json
{
  "projectId": "uuid",
  "storyboardId": "uuid",
  "prompt": "一个女孩站在樱花树下",
  "aspectRatio": "16:9"
}
```

**响应** `202`
```json
{ "taskId": "uuid" }
```

### POST /api/generate/video

提交视频生成任务。异步执行。

**请求体**
```json
{
  "projectId": "uuid",
  "storyboardId": "uuid",
  "prompt": "镜头缓慢推进，女孩转身微笑"
}
```

**响应** `202`
```json
{ "taskId": "uuid" }
```

### GET /api/generate/tasks/:id

查询生成任务状态。

**响应** `200`
```json
{
  "id": "uuid",
  "project_id": "uuid",
  "storyboard_id": "uuid",
  "type": "image",
  "provider": "openai",
  "status": "done",
  "external_task_id": "...",
  "result_url": "http://...",
  "retry_count": 0,
  "error_message": null,
  "create_time": 1719849600000,
  "update_time": 1719849600000
}
```

`status` 可选值: `"pending"` | `"processing"` | `"done"` | `"error"`

---

## 流水线 (Pipeline)

### POST /api/pipeline/run

批量执行生成流水线。

**请求体**
```json
{
  "projectId": "uuid",
  "steps": [
    {
      "storyboardId": "uuid",
      "type": "image",
      "prompt": "提示词",
      "aspectRatio": "16:9"
    },
    {
      "storyboardId": "uuid",
      "type": "video",
      "prompt": "提示词"
    }
  ]
}
```

`type` 可选值: `"image"` | `"video"`

**响应** `202` -- 流水线执行结果。

### POST /api/pipeline/link-tail-frames

链接指定集数的分镜尾帧（使用 ffmpeg 提取视频最后一帧作为下一分镜的首帧）。

**请求体**
```json
{
  "projectId": "uuid",
  "episodeNumber": 1
}
```

**响应** `200` -- 尾帧链接结果。

---

## Agent

### POST /api/agent/execute

执行三层 Agent 流水线。异步执行，返回 202 后通过 Socket.IO 推送进度。

**请求体**
```json
{
  "projectId": "uuid",
  "userMessage": "帮我把这个剧本拆成分镜",
  "metadata": {}
}
```

**响应** `202`
```json
{ "sessionId": "uuid", "status": "started" }
```

**Socket.IO 事件**
| 事件 | 说明 |
|------|------|
| `agent:start` | Agent 开始执行 |
| `agent:thinking` | 决策阶段开始 |
| `agent:decision` | 决策结果（意图、任务列表） |
| `agent:executing` | 执行任务中 |
| `agent:result` | 单个任务执行结果 |
| `agent:supervising` | 监督阶段开始 |
| `agent:supervision` | 监督结果（评分、问题） |
| `agent:done` | 全部完成 |
| `agent:error` | 执行出错 |

---

## 记忆 (Memory)

### POST /api/memory/store

存储记忆消息。

**请求体**
```json
{
  "projectId": "uuid",
  "agentType": "script",
  "role": "assistant",
  "content": "记忆内容",
  "isolationKey": "project:uuid:script",
  "canvasBinding": {
    "sourceNodeId": "node-uuid",
    "linkedNodeIds": ["node-uuid-2"],
    "chapter": 1,
    "scene": 1,
    "characterIds": ["char-uuid"]
  }
}
```

`agentType` 可选值: `"script"` | `"director"` | `"storyboard"` | `"asset"`

`role` 可选值: `"user"` | `"assistant"` | `"system"` | `"agent"`

**响应** `200` -- 存储的记忆条目。

### POST /api/memory/retrieve

向量相似度检索记忆。

**请求体**
```json
{
  "isolationKey": "project:uuid:script",
  "query": "主角的性格是什么",
  "topK": 10
}
```

**响应** `200` -- 匹配的记忆数组。

### POST /api/memory/deep-retrieve

深度检索：先搜索摘要，再展开原始消息。

**请求体** 同 `/api/memory/retrieve`。

**响应** `200` -- 匹配的记忆数组。

### GET /api/memory/node/:nodeId?isolationKey=...

获取绑定到指定画布节点的记忆。

**查询参数**
| 参数 | 类型 | 必需 | 说明 |
|------|------|------|------|
| isolationKey | string | 是 | 记忆隔离键 |

**响应** `200` -- 绑定的记忆数组。

---

## 静态文件

### GET /storage/:projectId/...

访问项目资产文件（图片、视频等）。

---

## 错误码

| HTTP 状态码 | code | 说明 |
|------------|------|------|
| 400 | VALIDATION_ERROR | 请求参数校验失败 |
| 404 | NOT_FOUND | 资源不存在 |
| 500 | INTERNAL_ERROR | 服务器内部错误 |
| 500 | MEMORY_STORE_ERROR | 记忆存储失败 |
| 500 | MEMORY_RETRIEVE_ERROR | 记忆检索失败 |
| 500 | MEMORY_DEEP_RETRIEVE_ERROR | 深度检索失败 |
| 500 | MEMORY_NODE_ERROR | 节点记忆获取失败 |
| 400 | CONNECTION_FAILED | 提供商连接测试失败 |
