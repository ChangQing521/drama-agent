# DramaEngine M5: 打磨发布 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Docker 部署配置、Electron 打包优化、项目文档、集成测试、V1.0 发布准备。

**Architecture:** Dockerfile + docker-compose.yml 实现容器化部署。Electron 打包配置优化。README + API 文档 + 开发指南。关键路径集成测试。

**Tech Stack:** Docker, Electron Builder, Vitest, GitHub Actions

## Global Constraints

- `strict: true` TypeScript
- Docker 镜像基于 node:24-bookworm-slim
- Electron 打包输出: Windows NSIS + Portable, macOS DMG
- 测试覆盖关键路径: 项目 CRUD、分镜 CRUD、Agent 执行
- Git 提交 `type(scope): description`

---

### Task 1: Docker 部署配置

**Files:**
- Create: `Dockerfile`
- Create: `docker-compose.yml`
- Create: `.dockerignore`

**Interfaces:**
- Produces: 可运行的 Docker 容器，端口 5679

- [ ] **Step 1: 创建 Dockerfile**

`Dockerfile`:
```dockerfile
FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY package.json yarn.lock turbo.json tsconfig.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN yarn install --frozen-lockfile
COPY . .
RUN yarn build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package.json /app/yarn.lock /app/turbo.json ./
COPY --from=builder /app/apps/server/package.json apps/server/
COPY --from=builder /app/apps/server/dist apps/server/dist
COPY --from=builder /app/apps/web/dist apps/web/dist
COPY --from=builder /app/packages/shared/dist packages/shared/dist
COPY --from=builder /app/packages/shared/package.json packages/shared/
COPY --from=builder /app/node_modules node_modules
COPY --from=builder /app/apps/server/node_modules apps/server/node_modules
COPY --from=builder /app/data/skills data/skills
RUN mkdir -p data/projects data/models
EXPOSE 5679
CMD ["node", "apps/server/dist/index.js"]
```

- [ ] **Step 2: 创建 docker-compose.yml**

`docker-compose.yml`:
```yaml
services:
  drama-engine:
    build: .
    ports:
      - "5679:5679"
    volumes:
      - ./data/projects:/app/data/projects
      - ./data/drama.db:/app/data/drama.db
    environment:
      - NODE_ENV=production
      - PORT=5679
    restart: unless-stopped
```

- [ ] **Step 3: 创建 .dockerignore**

`.dockerignore`:
```
node_modules
dist
build
data/projects
data/drama.db
*.log
.git
LocalMiniDrama
Toonflow-app
Toonflow-web
```

- [ ] **Step 4: 提交**

```bash
git add -A && git commit -m "feat: add Docker deployment configuration"
```

---

### Task 2: Electron 打包优化

**Files:**
- Modify: `apps/desktop/electron-builder.yml`
- Modify: `apps/desktop/package.json`
- Create: `.github/workflows/release.yml`

**Interfaces:**
- Produces: 可打包的 Electron 应用 + GitHub Actions 自动发布

- [ ] **Step 1: 优化 electron-builder.yml**

`apps/desktop/electron-builder.yml`:
```yaml
appId: com.drama-engine.desktop
productName: DramaEngine
directories:
  output: dist-electron
files:
  - "dist/**/*"
  - "package.json"
extraResources:
  - from: "../server/dist"
    to: "server/dist"
  - from: "../web/dist"
    to: "web/dist"
  - from: "../../data/skills"
    to: "data/skills"
win:
  target:
    - nsis
    - portable
  icon: "build/icon.ico"
mac:
  target:
    - dmg
  icon: "build/icon.icns"
nsis:
  oneClick: false
  allowToChangeInstallationDirectory: true
  createDesktopShortcut: true
  createStartMenuShortcut: true
```

- [ ] **Step 2: 创建 GitHub Actions**

`.github/workflows/release.yml`:
```yaml
name: Release
on:
  push:
    tags:
      - 'v*'

jobs:
  release:
    runs-on: ${{ matrix.os }}
    strategy:
      matrix:
        os: [windows-latest, macos-latest]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: yarn install --frozen-lockfile
      - run: yarn build
      - run: yarn workspace @drama-engine/desktop dist:${{ matrix.os == 'windows-latest' && 'win' || 'mac' }}
      - uses: softprops/action-gh-release@v2
        with:
          files: apps/desktop/dist-electron/*
```

- [ ] **Step 3: 提交**

```bash
git add -A && git commit -m "feat: optimize Electron packaging and add release workflow"
```

---

### Task 3: 项目文档

**Files:**
- Create: `README.md`
- Create: `docs/API.md`
- Create: `docs/DEVELOPMENT.md`

**Interfaces:**
- Produces: 完整的项目文档

- [ ] **Step 1: 创建 README.md**

`README.md`:
```markdown
# DramaEngine

人机协同的 AI 短剧开源引擎。Agent 自动拆剧本、生分镜，用户在无限画布上精修，记忆系统保证长剧集角色一致性。

## 特性

- 🤖 **三层 Agent**: 决策层 → 执行层 → 监督层，自动拆解剧本生成分镜
- 🎨 **无限画布**: Vue Flow 节点式编辑，支持 6 种节点类型
- 🧠 **记忆系统**: ONNX 本地向量嵌入 + HNSW 索引，保证角色一致性
- 🔌 **多提供商**: 支持 10+ AI 提供商，自动降级链
- 🔒 **本地优先**: 数据不出本机，ONNX 推理完全离线
- 📦 **桌面+Docker**: Electron 桌面应用 + Docker 容器部署

## 快速开始

### 桌面端
1. 下载最新 Release
2. 安装并启动
3. 创建项目 → 导入剧本 → Agent 自动生成分镜

### Docker
```bash
docker-compose up -d
# 访问 http://localhost:5679
```

### 开发
```bash
yarn install
yarn dev          # 启动 server + web
yarn dev:server   # 仅后端
yarn dev:web      # 仅前端
```

## 技术栈

- **前端**: Vue 3 + TypeScript + Vite + Vue Flow + TDesign
- **后端**: Express 5 + TypeScript + SQLite + Knex
- **记忆**: ONNX Runtime + HNSW 向量索引
- **桌面**: Electron
- **协议**: MIT

## 文档

- [API 文档](docs/API.md)
- [开发指南](docs/DEVELOPMENT.md)
```

- [ ] **Step 2: 创建 API 文档**

`docs/API.md` — 列出所有 API 端点、参数、返回值。

- [ ] **Step 3: 创建开发指南**

`docs/DEVELOPMENT.md` — 环境搭建、项目结构、编码规范、测试指南。

- [ ] **Step 4: 提交**

```bash
git add -A && git commit -m "docs: add README, API docs, and development guide"
```

---

### Task 4: 集成测试

**Files:**
- Create: `apps/server/src/__tests__/project.test.ts`
- Create: `apps/server/src/__tests__/storyboard.test.ts`
- Create: `apps/server/src/__tests__/agent.test.ts`

**Interfaces:**
- Produces: 关键路径的集成测试

- [ ] **Step 1: 创建项目 CRUD 测试**

`apps/server/src/__tests__/project.test.ts`:
```typescript
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../app';
import db from '../db/knex';

describe('Project API', () => {
  beforeAll(async () => { await db.migrate.latest(); });
  afterAll(async () => { await db.destroy(); });

  let projectId: string;

  it('should create a project', async () => {
    const res = await request(app)
      .post('/api/projects')
      .send({ name: 'Test Drama', description: 'A test' })
      .expect(201);
    expect(res.body.name).toBe('Test Drama');
    projectId = res.body.id;
  });

  it('should list projects', async () => {
    const res = await request(app).get('/api/projects').expect(200);
    expect(res.body.length).toBeGreaterThan(0);
  });

  it('should get a project by id', async () => {
    const res = await request(app).get(`/api/projects/${projectId}`).expect(200);
    expect(res.body.id).toBe(projectId);
  });

  it('should update a project', async () => {
    const res = await request(app)
      .patch(`/api/projects/${projectId}`)
      .send({ name: 'Updated' })
      .expect(200);
    expect(res.body.name).toBe('Updated');
  });

  it('should delete a project', async () => {
    await request(app).delete(`/api/projects/${projectId}`).expect(200);
    await request(app).get(`/api/projects/${projectId}`).expect(404);
  });
});
```

- [ ] **Step 2: 创建分镜 CRUD 测试**

`apps/server/src/__tests__/storyboard.test.ts` — 同样的模式，测试分镜 CRUD。

- [ ] **Step 3: 创建 Agent 测试**

`apps/server/src/__tests__/agent.test.ts` — 测试 Agent API 返回 202。

- [ ] **Step 4: 安装 supertest 并提交**

```bash
yarn workspace @drama-engine/server add -D supertest @types/supertest
yarn workspace @drama-engine/server test
git add -A && git commit -m "test: add integration tests for project, storyboard, and agent APIs"
```

---

### Task 5: 代码质量检查

**Files:**
- Modify: `.eslintrc.json` (修复 ESLint 10 兼容性)

**Interfaces:**
- Produces: `yarn lint` 可正常运行

- [ ] **Step 1: 降级 ESLint 到 v9**

ESLint 10 使用 flat config，当前 .eslintrc.json 不兼容。降级到 v9：
```bash
yarn add -D -W eslint@^9.0.0
```

- [ ] **Step 2: 运行 lint 并修复问题**

```bash
yarn lint
# 修复发现的问题
```

- [ ] **Step 3: 提交**

```bash
git add -A && git commit -m "chore: fix ESLint compatibility and lint issues"
```

---

### Task 6: 版本发布

**Files:**
- Modify: `package.json` (版本号)
- Create: `CHANGELOG.md`

**Interfaces:**
- Produces: v1.0.0 标签

- [ ] **Step 1: 更新版本号**

```bash
# 更新所有 package.json 的版本号为 1.0.0
```

- [ ] **Step 2: 创建 CHANGELOG**

`CHANGELOG.md`:
```markdown
# Changelog

## 1.0.0 (2026-07-01)

### Features
- Monorepo 架构 (Turborepo + Yarn Workspaces)
- 无限画布 (Vue Flow) 支持 6 种节点类型
- 三层 Agent 系统 (决策/执行/监督)
- Skill 文件系统 (Markdown 定义 Agent 行为)
- 记忆系统 (ONNX + HNSW)
- 多 AI 提供商支持 (10+ 家)
- 尾帧衔接 (ffmpeg)
- Socket.IO 实时通信
- Electron 桌面应用
- Docker 部署
```

- [ ] **Step 3: 提交并打标签**

```bash
git add -A && git commit -m "chore: release v1.0.0"
git tag v1.0.0
```

---

## M5 完成标准

1. **Docker**: `docker-compose up` 启动成功，访问 localhost:5679
2. **Electron**: `yarn workspace @drama-engine/desktop dist:win` 打包成功
3. **文档**: README.md + API.md + DEVELOPMENT.md 完整
4. **测试**: 关键路径集成测试通过
5. **代码质量**: `yarn lint` 通过
6. **版本**: v1.0.0 标签创建
