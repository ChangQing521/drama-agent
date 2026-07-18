# Changelog

## 1.0.0 (2026-07-01)

First stable release of DramaEngine -- an open-source AI short drama engine with human-AI collaboration.

### M1: Foundation

- Initialize monorepo with Turborepo + Yarn Workspaces
- Add shared type definitions for project, storyboard, canvas, provider, agent, memory
- SQLite schema with Knex.js migrations (10 tables)
- Express 5 server with middleware, error handling, and health check
- Project CRUD API routes (`/api/projects`)
- Storyboard CRUD API routes (`/api/storyboards`)

### M2: Canvas & Frontend

- Vue 3 + TypeScript frontend with project list and infinite canvas view
- Custom StoryboardNode component for Vue Flow canvas
- Character, scene, and prop canvas nodes with dedicated editors
- Media canvas node with image/video preview support
- Character, scene, and prop CRUD API routes
- Socket.IO real-time communication between server and frontend

### M3: AI & Agent

- AI provider configuration API with database-backed settings
- AI provider router with automatic fallback chain across 10+ providers
- Image generation service with provider fallback
- Video generation service with 48-hour polling timeout
- Script import API for uploading screenplays
- Three-layer Agent architecture: Decision -> Execution -> Supervision
- Skill file system with Markdown-based decision/execution/supervision skills
- Agent execution API with async 202 response and Socket.IO streaming
- Agent chat panel with real-time progress streaming in the frontend

### M4: Memory & Polish

- Memory system with ONNX Runtime Web embedding (all-MiniLM-L6-v2)
- HNSW vector index for fast similarity search (fully offline)
- Canvas-node-bound memory with automatic binding
- Pipeline runner for multi-step generation workflows
- Tail frame linking for video continuity
- Database indexes and pagination for all list endpoints
- API key masking in provider responses
- Socket.IO singleton with proper CORS configuration
- Electron desktop shell with embedded server and frontend
- Docker deployment configuration (Dockerfile + docker-compose)
- README, API documentation, and development guide

### M5: Quality & Release

- Integration tests for project, storyboard, and agent APIs (45 tests, vitest + supertest)
- ESLint v9 flat config migration with TypeScript strict rules
- All lint errors resolved across server and web packages
- Version bumped to 1.0.0 across all packages
