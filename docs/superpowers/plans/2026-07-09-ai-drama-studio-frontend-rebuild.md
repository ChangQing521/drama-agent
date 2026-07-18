# AI Drama Studio Frontend Rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild `apps/web` as a desktop-first, multi-user AI short-drama production studio with room-based navigation from script import through video delivery.

**Architecture:** Keep Vue 3, TypeScript, Pinia, Vue Router, the existing API routes, Vue Flow, and Agent sockets. Introduce a normalized domain layer, a shared project-context store, a global task store, a reusable studio shell, and focused room modules; migrate one room at a time so the application remains runnable after every task.

**Tech Stack:** Vue 3.5, TypeScript 6, Pinia 3, Vue Router 5, Vite 8, Axios, Socket.IO Client, Vue Flow, Vitest, Vue Test Utils, happy-dom

## Global Constraints

- The primary users are multi-person teams whose members have equal permissions.
- Optimize for desktop only, with a 1440px primary canvas and verified layouts at 1280px and 1920px.
- Keep Director Canvas and AI Assistant as advanced tools outside the primary production path.
- Keep the backend and its existing HTTP/WebSocket contracts; add frontend adapters instead of rewriting services.
- Use the “Signal Room” palette: navy `#10242F`, fog `#E8EDF0`, paper `#F7F8F8`, orange `#F0A545`, teal `#2E7C82`, slate `#60737E`.
- Use orange only for primary actions, warnings, and work that needs attention.
- Every batch action must show target count, episode scope, model, concurrency or timing information, and replacement behavior before submission.
- Preserve successful batch items when other items fail and expose failed items through the global task drawer.
- Respect keyboard focus, WCAG AA text contrast, and `prefers-reduced-motion`.
- Use Chinese user-facing copy and stable English route names and source identifiers.
- Commit only files named by the active task; do not stage the user's unrelated deleted files.

---

## Planned File Structure

```text
apps/web/src/
  app/
    router.ts
    StudioShell.vue
  api/
    client.ts
    adapters.ts
  domain/
    models.ts
    workflow.ts
  stores/
    project.ts
    projectContext.ts
    tasks.ts
  ui/
    ActionButton.vue
    EmptyState.vue
    StatusBadge.vue
    tokens.css
    base.css
  components/
    EpisodeFilter.vue
    SignalStrip.vue
    TaskDrawer.vue
    BatchActionDialog.vue
  rooms/
    projects/ProjectsRoom.vue
    scripts/ScriptsRoom.vue
    assets/AssetsRoom.vue
    storyboards/StoryboardsRoom.vue
    videos/VideosRoom.vue
    delivery/DeliveryRoom.vue
    canvas/DirectorCanvasRoom.vue
    assistant/AssistantRoom.vue
  test/
    setup.ts
    fixtures.ts
```

Existing `views/*.vue` files remain available until their replacement room passes its tests. Remove a legacy view only in the task that replaces its final route.

---

### Task 1: Frontend Test Harness and Signal Room Tokens

**Files:**
- Modify: `apps/web/package.json`
- Modify: `apps/web/vite.config.ts`
- Modify: `apps/web/src/main.ts`
- Replace: `apps/web/src/styles/theme.css`
- Create: `apps/web/src/test/setup.ts`
- Create: `apps/web/src/ui/tokens.css`
- Create: `apps/web/src/ui/base.css`
- Create: `apps/web/src/ui/ActionButton.vue`
- Create: `apps/web/src/ui/StatusBadge.vue`
- Create: `apps/web/src/ui/EmptyState.vue`
- Test: `apps/web/src/ui/__tests__/primitives.test.ts`

**Interfaces:**
- Produces: CSS tokens `--signal-navy`, `--signal-fog`, `--signal-paper`, `--signal-orange`, `--signal-teal`, `--signal-slate`.
- Produces: `ActionButton` props `{ tone?: 'primary' | 'secondary' | 'danger'; busy?: boolean }`.
- Produces: `StatusBadge` props `{ status: 'incomplete' | 'ready' | 'queued' | 'running' | 'done' | 'error' | 'cancelled'; label?: string }`.
- Produces: `EmptyState` props `{ title: string; description: string; actionLabel?: string }` and event `action`.

- [ ] **Step 1: Add the web test command and dependencies**

Update `apps/web/package.json`:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vue-tsc --noEmit && vite build",
    "lint": "eslint src",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "devDependencies": {
    "@vue/test-utils": "^2.4.6",
    "happy-dom": "^18.0.1",
    "vitest": "^4.1.9"
  }
}
```

Run:

```powershell
npm install --workspace @drama-engine/web
```

Expected: `package-lock.json` updates and installation exits with code 0.

- [ ] **Step 2: Configure Vitest**

Add to `apps/web/vite.config.ts`:

```ts
/// <reference types="vitest/config" />

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    environment: 'happy-dom',
    setupFiles: ['./src/test/setup.ts'],
    clearMocks: true,
  },
  server: {
    port: 3013,
    proxy: {
      '/api': 'http://localhost:5679',
      '/storage': 'http://localhost:5679',
    },
  },
});
```

Create `apps/web/src/test/setup.ts`:

```ts
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});
```

- [ ] **Step 3: Write failing primitive tests**

Create `apps/web/src/ui/__tests__/primitives.test.ts`:

```ts
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import ActionButton from '@/ui/ActionButton.vue';
import EmptyState from '@/ui/EmptyState.vue';
import StatusBadge from '@/ui/StatusBadge.vue';

describe('studio primitives', () => {
  it('blocks repeat actions while busy', () => {
    const wrapper = mount(ActionButton, { props: { busy: true }, slots: { default: '生成' } });
    expect(wrapper.get('button').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('处理中');
  });

  it('exposes an explicit empty-state action', async () => {
    const wrapper = mount(EmptyState, {
      props: { title: '暂无剧本', description: '导入第一集后开始解析', actionLabel: '导入剧本' },
    });
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('action')).toHaveLength(1);
  });

  it('maps error status to an accessible label', () => {
    const wrapper = mount(StatusBadge, { props: { status: 'error' } });
    expect(wrapper.attributes('aria-label')).toBe('状态：失败');
  });
});
```

- [ ] **Step 4: Run the tests and verify failure**

Run:

```powershell
npm test --workspace @drama-engine/web -- primitives.test.ts
```

Expected: FAIL because the three Vue components do not exist.

- [ ] **Step 5: Implement tokens and primitives**

Create `apps/web/src/ui/tokens.css` with the approved six colors, spacing from `4px` to `32px`, radii `6px`, `10px`, `14px`, focus ring `0 0 0 3px rgba(240,165,69,.35)`, and font stacks:

```css
:root {
  --signal-navy: #10242f;
  --signal-fog: #e8edf0;
  --signal-paper: #f7f8f8;
  --signal-orange: #f0a545;
  --signal-teal: #2e7c82;
  --signal-slate: #60737e;
  --text-strong: #16242d;
  --text-muted: #60737e;
  --line: #cad4da;
  --danger: #b74438;
  --font-display: "Smiley Sans", "Noto Sans SC", sans-serif;
  --font-body: "Noto Sans SC", "Microsoft YaHei UI", sans-serif;
  --font-mono: "IBM Plex Mono", "Cascadia Mono", monospace;
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
}
```

Implement the three components with native buttons, visible focus styles, the exact props above, and status labels:

```ts
type BadgeStatus = 'incomplete' | 'ready' | 'queued' | 'running' | 'done' | 'error' | 'cancelled';

const labels: Record<BadgeStatus, string> = {
  incomplete: '待补全',
  ready: '可生成',
  queued: '排队中',
  running: '生成中',
  done: '已完成',
  error: '失败',
  cancelled: '已取消',
};
```

Replace `theme.css` with imports of `tokens.css` and `base.css`. Import `theme.css` once from `main.ts`.

- [ ] **Step 6: Verify and commit**

Run:

```powershell
npm test --workspace @drama-engine/web -- primitives.test.ts
npm run build --workspace @drama-engine/web
```

Expected: three tests PASS and the production build exits with code 0.

Commit:

```powershell
git add apps/web/package.json package-lock.json apps/web/vite.config.ts apps/web/src/main.ts apps/web/src/styles/theme.css apps/web/src/test apps/web/src/ui
git commit -m "feat(web): add signal room design foundations"
```

---

### Task 2: Normalized Domain Models and Project Context

**Files:**
- Create: `apps/web/src/domain/models.ts`
- Create: `apps/web/src/domain/workflow.ts`
- Create: `apps/web/src/api/adapters.ts`
- Modify: `apps/web/src/api/client.ts`
- Create: `apps/web/src/stores/projectContext.ts`
- Create: `apps/web/src/stores/tasks.ts`
- Test: `apps/web/src/api/__tests__/adapters.test.ts`
- Test: `apps/web/src/stores/__tests__/projectContext.test.ts`
- Test: `apps/web/src/stores/__tests__/tasks.test.ts`

**Interfaces:**
- Produces: `ProjectSummary`, `EpisodeSummary`, `StudioAsset`, `StudioStoryboard`, `StudioTask`.
- Produces: `normalizeProject`, `normalizeStoryboard`, `normalizeTask`, `normalizeAsset`.
- Produces: `useProjectContextStore()` with `projectId`, `episodeScope`, `setProject`, `setEpisodeScope`.
- Produces: `useTaskStore()` with `items`, `activeCount`, `failedCount`, `replace`, `upsert`, `refresh`.

- [ ] **Step 1: Define domain contracts**

Create `apps/web/src/domain/models.ts`:

```ts
export type AssetKind = 'character' | 'scene' | 'prop';
export type WorkflowStatus = 'incomplete' | 'ready' | 'queued' | 'running' | 'done' | 'error' | 'cancelled';
export type EpisodeScope = { mode: 'all' } | { mode: 'single'; episodeNumber: number };

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  coverImage: string | null;
  aspectRatio: '16:9' | '9:16' | '1:1';
  createdAt: number;
  updatedAt: number;
}

export interface StudioAsset {
  id: string;
  projectId: string;
  kind: AssetKind;
  name: string;
  description: string;
  prompt: string;
  imageUrl: string | null;
  episodeNumbers: number[];
  status: WorkflowStatus;
  errorMessage: string | null;
  updatedAt: number;
}

export interface StudioStoryboard {
  id: string;
  projectId: string;
  scriptId: string;
  episodeNumber: number;
  sceneNumber: number;
  action: string;
  dialogue: string;
  narration: string;
  imagePrompt: string;
  videoPrompt: string;
  imageUrl: string | null;
  videoUrl: string | null;
  duration: number | null;
  characterIds: string[];
  sceneId: string | null;
  propIds: string[];
  status: WorkflowStatus;
}

export interface StudioTask {
  id: string;
  projectId: string;
  storyboardId: string | null;
  title: string;
  status: WorkflowStatus;
  model: string | null;
  resultUrl: string | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}
```

Create `workflow.ts` with `isActiveStatus`, `isTerminalStatus`, and `summarizeStatuses(items)` returning exact counts for every `WorkflowStatus`.

- [ ] **Step 2: Write failing adapter and store tests**

Test snake_case conversion, `metadata` JSON parsing fallback, episode-scope persistence to `sessionStorage`, duplicate task replacement by ID, and failed/active counts:

```ts
expect(normalizeTask({
  id: 't1', project_id: 'p1', storyboard_id: null, status: 'running',
  remote_status: null, model: 'seedance', result_url: null, error_message: null,
  create_time: 1, update_time: 2,
})).toMatchObject({ id: 't1', projectId: 'p1', status: 'running', model: 'seedance' });
```

- [ ] **Step 3: Run tests and verify failure**

Run:

```powershell
npm test --workspace @drama-engine/web -- adapters.test.ts projectContext.test.ts tasks.test.ts
```

Expected: FAIL because domain adapters and stores do not exist.

- [ ] **Step 4: Implement adapters and typed API methods**

Move all raw row interfaces out of Vue files. Add typed methods:

```ts
export async function listAssets(projectId: string, kind: AssetKind): Promise<StudioAsset[]>;
export async function createAsset(projectId: string, kind: AssetKind, input: AssetDraft): Promise<StudioAsset>;
export async function updateAsset(kind: AssetKind, id: string, input: Partial<AssetDraft>): Promise<StudioAsset>;
export async function removeAsset(kind: AssetKind, id: string): Promise<void>;
export async function listStoryboards(projectId: string, episodeNumber?: number): Promise<StudioStoryboard[]>;
export async function listTasks(projectId: string, type?: string): Promise<StudioTask[]>;
```

Map singular domain kinds to current plural routes:

```ts
const assetRoute: Record<AssetKind, string> = {
  character: 'characters',
  scene: 'scenes',
  prop: 'props',
};
```

- [ ] **Step 5: Implement project-context and task stores**

`projectContext.ts` must restore only the current project's episode scope and reset to `{ mode: 'all' }` when the project changes. `tasks.ts` must poll only while `activeCount > 0`, stop its timer on disposal, and expose `retryableTasks`.

- [ ] **Step 6: Verify and commit**

Run:

```powershell
npm test --workspace @drama-engine/web -- adapters.test.ts projectContext.test.ts tasks.test.ts
npm run build --workspace @drama-engine/web
```

Expected: all named tests PASS and build exits with code 0.

Commit:

```powershell
git add apps/web/src/domain apps/web/src/api apps/web/src/stores apps/web/src/test
git commit -m "refactor(web): add normalized studio domain state"
```

---

### Task 3: Studio Shell, Routing, Signal Strip, and Task Drawer

**Files:**
- Create: `apps/web/src/app/router.ts`
- Create: `apps/web/src/app/StudioShell.vue`
- Create: `apps/web/src/components/EpisodeFilter.vue`
- Create: `apps/web/src/components/SignalStrip.vue`
- Create: `apps/web/src/components/TaskDrawer.vue`
- Modify: `apps/web/src/main.ts`
- Modify: `apps/web/src/App.vue`
- Test: `apps/web/src/app/__tests__/StudioShell.test.ts`

**Interfaces:**
- Consumes: `useProjectContextStore`, `useTaskStore`.
- Produces routes: `/`, `/project/:projectId/{overview,scripts,assets,storyboards,videos,delivery,canvas,assistant}`.
- Produces: `SignalStrip` props `{ room: StudioRoom; pendingCount: number; completion: number }`.

- [ ] **Step 1: Write the shell integration test**

Mount the shell with memory history and assert:

```ts
expect(wrapper.get('[aria-label="项目工作室导航"]').text()).toContain('剧本室');
expect(wrapper.get('[data-testid="signal-strip"]').text()).toContain('运行中 2');
expect(wrapper.get('[data-testid="task-drawer"]').attributes('aria-expanded')).toBe('false');
```

Trigger the task button, assert the drawer opens, then set route episode query `?episode=3` and assert `EpisodeFilter` shows `第 03 集`.

- [ ] **Step 2: Run the test and verify failure**

Run:

```powershell
npm test --workspace @drama-engine/web -- StudioShell.test.ts
```

Expected: FAIL because `StudioShell.vue` does not exist.

- [ ] **Step 3: Implement named routes**

Use lazy room imports and redirect `/project/:projectId` to `overview`. Keep legacy route redirects:

```ts
{ path: 'scripts', name: 'scripts', component: () => import('@/rooms/scripts/ScriptsRoom.vue') },
{ path: 'assets', name: 'assets', component: () => import('@/rooms/assets/AssetsRoom.vue') },
{ path: 'canvas', name: 'canvas', component: () => import('@/rooms/canvas/DirectorCanvasRoom.vue') },
{ path: 'agent', redirect: { name: 'assistant' } },
```

- [ ] **Step 4: Implement the studio shell**

Build a 216px navy sidebar, a 48px top project bar, the signal strip, a scrollable room outlet, and a bottom task drawer. Use text labels plus restrained line icons; do not use letter avatars such as `S`, `A`, or `P`.

Navigation labels:

```ts
const primaryRooms = [
  ['overview', '项目'],
  ['scripts', '剧本室'],
  ['assets', '资产室'],
  ['storyboards', '分镜室'],
  ['videos', '视频室'],
  ['delivery', '交付室'],
] as const;

const advancedRooms = [
  ['canvas', '导演画布'],
  ['assistant', 'AI 助理'],
] as const;
```

- [ ] **Step 5: Implement task drawer behavior**

The collapsed bar shows active and failed counts. The expanded drawer groups active, failed, and completed tasks, exposes cancel/delete actions using existing endpoints, and never covers the sidebar. Store expansion in `sessionStorage` under `studio.taskDrawer.expanded`.

- [ ] **Step 6: Verify and commit**

Run:

```powershell
npm test --workspace @drama-engine/web -- StudioShell.test.ts
npm run build --workspace @drama-engine/web
```

Expected: shell test PASS and build exits with code 0.

Commit:

```powershell
git add apps/web/src/app apps/web/src/components/EpisodeFilter.vue apps/web/src/components/SignalStrip.vue apps/web/src/components/TaskDrawer.vue apps/web/src/main.ts apps/web/src/App.vue
git commit -m "feat(web): add department studio shell"
```

---

### Task 4: Projects Room

**Files:**
- Create: `apps/web/src/rooms/projects/ProjectsRoom.vue`
- Create: `apps/web/src/rooms/projects/ProjectOverviewRoom.vue`
- Move and revise: `apps/web/src/components/CreateProjectDialog.vue`
- Modify: `apps/web/src/stores/project.ts`
- Test: `apps/web/src/rooms/projects/__tests__/ProjectsRoom.test.ts`

**Interfaces:**
- Consumes: `ProjectSummary`, normalized project API.
- Produces: project selection into `useProjectContextStore.setProject(projectId)`.

- [ ] **Step 1: Write project-room tests**

Cover loading, empty state, real project cards, create, delete confirmation, and navigation:

```ts
expect(wrapper.get('h1').text()).toBe('短剧项目');
expect(wrapper.get('[data-testid="project-p1"]').text()).toContain('雾港来信');
await wrapper.get('[data-testid="project-p1"]').trigger('click');
expect(router.currentRoute.value.name).toBe('overview');
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```powershell
npm test --workspace @drama-engine/web -- ProjectsRoom.test.ts
```

Expected: FAIL because the room does not exist.

- [ ] **Step 3: Implement project list and creation**

Use a dense two-column layout at 1440px. Each card shows aspect ratio, description, updated time, active task count, script count when available, and the most recent production state. The create dialog fields are `name`, `description`, and `aspectRatio`; submit through the typed project store.

- [ ] **Step 4: Implement project overview**

Show room completion cards, active tasks, recent activity derived from current entities, and direct links into rooms. Do not invent backend statistics: unavailable counts display `—`, not fake numbers.

- [ ] **Step 5: Verify and commit**

Run:

```powershell
npm test --workspace @drama-engine/web -- ProjectsRoom.test.ts
npm run build --workspace @drama-engine/web
```

Expected: tests PASS and build exits with code 0.

Commit:

```powershell
git add apps/web/src/rooms/projects apps/web/src/components/CreateProjectDialog.vue apps/web/src/stores/project.ts
git commit -m "feat(web): rebuild project workspace"
```

---

### Task 5: Scripts Room

**Files:**
- Create: `apps/web/src/rooms/scripts/ScriptsRoom.vue`
- Create: `apps/web/src/rooms/scripts/ScriptEditor.vue`
- Create: `apps/web/src/rooms/scripts/ParseResultPanel.vue`
- Move and revise: `apps/web/src/components/BatchImportDialog.vue`
- Test: `apps/web/src/rooms/scripts/__tests__/ScriptsRoom.test.ts`

**Interfaces:**
- Consumes: `getScripts`, `importScript`, `updateScript`, `deleteScript`, `executeAgent`, `useAgentSocket`.
- Produces: selected script ID in route query `script`.

- [ ] **Step 1: Write scripts-room tests**

Cover episode selection, unsaved edit preservation, import action, Agent extraction progress, and socket cleanup:

```ts
await wrapper.get('[data-testid="episode-3"]').trigger('click');
expect(wrapper.get('textarea').element.value).toContain('第三集');
await wrapper.get('textarea').setValue('未保存改稿');
expect(sessionStorage.getItem('studio.scriptDraft.s3')).toBe('未保存改稿');
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```powershell
npm test --workspace @drama-engine/web -- ScriptsRoom.test.ts
```

Expected: FAIL because the room does not exist.

- [ ] **Step 3: Implement the three-pane room**

Use a 220px episode rail, a flexible editor, and a 320px analysis panel. Episode rows show status, title, character count, and unsaved marker. The editor provides explicit `保存修改`, `解析本集`, and `提取资产` actions.

- [ ] **Step 4: Integrate import and Agent progress**

Reuse existing `.txt`, `.md`, and `.docx` parsing. Convert socket events into task-store entries rather than keeping a second private task list. On unmount, unregister every listener registered on mount.

- [ ] **Step 5: Verify and commit**

Run:

```powershell
npm test --workspace @drama-engine/web -- ScriptsRoom.test.ts
npm run build --workspace @drama-engine/web
```

Expected: tests PASS and build exits with code 0.

Commit:

```powershell
git add apps/web/src/rooms/scripts apps/web/src/components/BatchImportDialog.vue
git commit -m "feat(web): rebuild collaborative script room"
```

---

### Task 6: Assets Room and Batch Action Confirmation

**Files:**
- Create: `apps/web/src/components/BatchActionDialog.vue`
- Create: `apps/web/src/rooms/assets/AssetsRoom.vue`
- Create: `apps/web/src/rooms/assets/AssetCard.vue`
- Create: `apps/web/src/rooms/assets/AssetEditor.vue`
- Move and revise: `apps/web/src/components/AssetDialog.vue`
- Test: `apps/web/src/components/__tests__/BatchActionDialog.test.ts`
- Test: `apps/web/src/rooms/assets/__tests__/AssetsRoom.test.ts`

**Interfaces:**
- Consumes: typed asset API and `StudioAsset`.
- Produces: selected asset IDs and batch summaries `{ count, episodeLabel, model, estimate, replacementPolicy }`.

- [ ] **Step 1: Write batch dialog and asset-room tests**

Assert exact impact information and partial-failure handling:

```ts
expect(dialog.text()).toContain('已选 8 项');
expect(dialog.text()).toContain('第 03 集');
expect(dialog.text()).toContain('保留已有结果');
expect(dialog.text()).toContain('预计 4–6 分钟');
```

For a batch response with six successes and two errors, assert six cards move to `生成中` or `已完成` and two remain in `失败`.

- [ ] **Step 2: Run tests and verify failure**

Run:

```powershell
npm test --workspace @drama-engine/web -- BatchActionDialog.test.ts AssetsRoom.test.ts
```

Expected: FAIL because the dialog and room do not exist.

- [ ] **Step 3: Implement the asset board**

Use status columns `待补全`, `可生成`, `生成中`, `已完成`, `失败`. Add filters for asset kind, episode scope, status, and keyword. Each card shows preview, prompt completeness, referenced shot count, updated time, and error text when present.

- [ ] **Step 4: Implement editing and batch actions**

The editor supports name, description, appearance/personality when relevant, prompt, negative prompt when provided by the API, image upload, and version metadata. Route create/update/delete through `client.ts`; remove direct Axios calls from room components.

Batch confirmation must receive:

```ts
interface BatchActionSummary {
  count: number;
  episodeLabel: string;
  model: string;
  estimate: string;
  replacementPolicy: 'preserve' | 'replace';
}
```

- [ ] **Step 5: Verify and commit**

Run:

```powershell
npm test --workspace @drama-engine/web -- BatchActionDialog.test.ts AssetsRoom.test.ts
npm run build --workspace @drama-engine/web
```

Expected: tests PASS and build exits with code 0.

Commit:

```powershell
git add apps/web/src/components/BatchActionDialog.vue apps/web/src/rooms/assets apps/web/src/components/AssetDialog.vue
git commit -m "feat(web): add asset production board"
```

---

### Task 7: Storyboards Room

**Files:**
- Create: `apps/web/src/rooms/storyboards/StoryboardsRoom.vue`
- Create: `apps/web/src/rooms/storyboards/StoryboardCard.vue`
- Create: `apps/web/src/rooms/storyboards/StoryboardInspector.vue`
- Test: `apps/web/src/rooms/storyboards/__tests__/StoryboardsRoom.test.ts`

**Interfaces:**
- Consumes: `StudioStoryboard`, `batchGenerateVideoPrompts`, `updateStoryboard`.
- Produces: selected storyboard ID in route query `shot`.

- [ ] **Step 1: Write storyboard-room tests**

Cover episode filtering, shot selection, reference display, prompt save, multi-select, and partial prompt-generation failure:

```ts
expect(wrapper.get('[data-testid="shot-s8"]').text()).toContain('镜头 08');
expect(wrapper.get('[data-testid="shot-s8"]').text()).toContain('沈弥');
expect(wrapper.get('[data-testid="shot-s8"]').text()).toContain('雾港候船厅');
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```powershell
npm test --workspace @drama-engine/web -- StoryboardsRoom.test.ts
```

Expected: FAIL because the room does not exist.

- [ ] **Step 3: Implement shot list and inspector**

Use a responsive desktop split with a virtualizable shot grid/list on the left and a 380px inspector on the right. The inspector edits action, dialogue, narration, duration, image prompt, and video prompt; display character, scene, and prop references as navigable chips.

- [ ] **Step 4: Implement batch prompt generation**

Use `BatchActionDialog`, pass the current model and prompt mode, write successful prompts to cards immediately, and add each failed storyboard to the task store with its returned error.

- [ ] **Step 5: Verify and commit**

Run:

```powershell
npm test --workspace @drama-engine/web -- StoryboardsRoom.test.ts
npm run build --workspace @drama-engine/web
```

Expected: tests PASS and build exits with code 0.

Commit:

```powershell
git add apps/web/src/rooms/storyboards
git commit -m "feat(web): add storyboard production room"
```

---

### Task 8: Videos Room and Delivery Room

**Files:**
- Create: `apps/web/src/rooms/videos/VideosRoom.vue`
- Create: `apps/web/src/rooms/videos/VideoResultCard.vue`
- Create: `apps/web/src/rooms/delivery/DeliveryRoom.vue`
- Create: `apps/web/src/rooms/delivery/deliveryManifest.ts`
- Test: `apps/web/src/rooms/videos/__tests__/VideosRoom.test.ts`
- Test: `apps/web/src/rooms/delivery/__tests__/deliveryManifest.test.ts`

**Interfaces:**
- Consumes: `submitVideoGeneration`, `submitBatchVideo`, `listTasks`, `cancelGenerationTask`.
- Produces: `buildDeliveryManifest(project, storyboards, tasks): DeliveryManifest`.

- [ ] **Step 1: Write video and delivery tests**

Video tests cover status groups, model settings, batch confirmation, cancel, retry, and multiple results per shot. Delivery tests use:

```ts
expect(buildDeliveryManifest(project, storyboards, tasks)).toEqual({
  projectName: '雾港来信',
  episodes: [{
    episodeNumber: 3,
    complete: false,
    missingShots: [9],
    files: [{ shotNumber: 8, url: '/storage/s8.mp4', filename: '03-008.mp4' }],
  }],
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```powershell
npm test --workspace @drama-engine/web -- VideosRoom.test.ts deliveryManifest.test.ts
```

Expected: FAIL because video and delivery modules do not exist.

- [ ] **Step 3: Implement the video room**

Group shots by `待提交`, `排队中`, `生成中`, `待选择`, `已选用`, and `失败`. Reuse task-store polling. Show prompt, references, model, duration, resolution, error, and result preview. Keep more than one successful result and store the chosen result in storyboard metadata when the current API supports it; otherwise keep the choice in project-scoped local compatibility state.

- [ ] **Step 4: Implement delivery completeness and downloads**

Build a manifest from selected video URLs. The room must list missing shots before enabling `下载本集`. Use deterministic filenames `EE-SSS.ext`. Download individual files through native links; export prompts and manifest as UTF-8 JSON/CSV generated in the browser. Do not add an online editor.

- [ ] **Step 5: Verify and commit**

Run:

```powershell
npm test --workspace @drama-engine/web -- VideosRoom.test.ts deliveryManifest.test.ts
npm run build --workspace @drama-engine/web
```

Expected: tests PASS and build exits with code 0.

Commit:

```powershell
git add apps/web/src/rooms/videos apps/web/src/rooms/delivery
git commit -m "feat(web): add video production and delivery rooms"
```

---

### Task 9: Director Canvas and AI Assistant Integration

**Files:**
- Create: `apps/web/src/rooms/canvas/DirectorCanvasRoom.vue`
- Create: `apps/web/src/rooms/assistant/AssistantRoom.vue`
- Modify: `apps/web/src/views/CanvasView.vue`
- Modify: `apps/web/src/views/AgentPanel.vue`
- Modify: `apps/web/src/composables/useAgentSocket.ts`
- Test: `apps/web/src/rooms/canvas/__tests__/DirectorCanvasRoom.test.ts`
- Test: `apps/web/src/rooms/assistant/__tests__/AssistantRoom.test.ts`

**Interfaces:**
- Consumes: shared project context, selected episode scope, task store.
- Produces: Agent metadata `{ room, episodeScope, selectedEntityIds }`.

- [ ] **Step 1: Write advanced-tool integration tests**

Assert the canvas receives current project and episode scope, and Agent execution includes:

```ts
expect(executeAgent).toHaveBeenCalledWith('p1', '检查本集缺失项', {
  room: 'storyboards',
  episodeScope: { mode: 'single', episodeNumber: 3 },
  selectedEntityIds: ['s8'],
});
```

- [ ] **Step 2: Run tests and verify failure**

Run:

```powershell
npm test --workspace @drama-engine/web -- DirectorCanvasRoom.test.ts AssistantRoom.test.ts
```

Expected: FAIL because integrated rooms do not exist.

- [ ] **Step 3: Wrap the existing canvas**

Preserve Vue Flow nodes, media upload, prompt generation, video submission, and task controls. Remove its duplicate project/task state and consume the shared stores. Apply Signal Room tokens without changing node semantics.

- [ ] **Step 4: Wrap the existing Agent panel**

Keep socket-driven messages and execution. Add context chips for project, episode, source room, and selection. Empty state suggestions must be concrete: `检查缺失资产`, `检查分镜提示词`, `汇总失败任务`.

- [ ] **Step 5: Verify and commit**

Run:

```powershell
npm test --workspace @drama-engine/web -- DirectorCanvasRoom.test.ts AssistantRoom.test.ts
npm run build --workspace @drama-engine/web
```

Expected: tests PASS and build exits with code 0.

Commit:

```powershell
git add apps/web/src/rooms/canvas apps/web/src/rooms/assistant apps/web/src/views/CanvasView.vue apps/web/src/views/AgentPanel.vue apps/web/src/composables/useAgentSocket.ts
git commit -m "feat(web): integrate director canvas and assistant"
```

---

### Task 10: Remove Legacy Routes and Complete Desktop QA

**Files:**
- Delete after replacement verification: `apps/web/src/views/ProjectList.vue`
- Delete after replacement verification: `apps/web/src/views/ProjectLayout.vue`
- Delete after replacement verification: `apps/web/src/views/ProjectDetail.vue`
- Delete after replacement verification: `apps/web/src/views/ScriptView.vue`
- Delete after replacement verification: `apps/web/src/views/AssetView.vue`
- Add: `apps/web/src/app/__tests__/workflow.integration.test.ts`
- Modify: `apps/web/src/ui/base.css`
- Modify: `apps/web/src/styles/theme.css`
- Modify: `README.md`

**Interfaces:**
- Consumes: every room and shared store from Tasks 1–9.
- Produces: one verified route path from project creation to delivery.

- [ ] **Step 1: Write the end-to-end component integration test**

Mock HTTP and socket boundaries. Exercise:

```text
create project
→ import episode 1
→ extract assets
→ select ready assets
→ confirm batch generation
→ generate storyboard prompts
→ submit video batch
→ mark a result selected
→ build delivery manifest
```

Assert route names and user-visible state after each transition. Include one failed video task and assert it appears in the global drawer without hiding successful results.

- [ ] **Step 2: Run the integration test**

Run:

```powershell
npm test --workspace @drama-engine/web -- workflow.integration.test.ts
```

Expected: PASS with the mocked complete flow and partial failure.

- [ ] **Step 3: Remove superseded views**

Confirm `rg "views/(ProjectList|ProjectLayout|ProjectDetail|ScriptView|AssetView)" apps/web/src` has no matches, then delete the five legacy views. Keep `CanvasView.vue` and `AgentPanel.vue` only if the wrappers still import them; otherwise move their implementations into the room files and delete them in this step.

- [ ] **Step 4: Perform desktop visual QA**

Run the web and server:

```powershell
npm run dev --workspace @drama-engine/server
npm run dev --workspace @drama-engine/web
```

Inspect project list, every room, task drawer, canvas, and assistant at `1280×800`, `1440×900`, and `1920×1080`. Correct horizontal overflow, clipped controls, inaccessible focus, low-contrast text, stale empty states, and animation that ignores reduced motion.

- [ ] **Step 5: Run the full verification suite**

Run:

```powershell
npm test --workspace @drama-engine/web
npm run lint --workspace @drama-engine/web
npm run build --workspace @drama-engine/web
npm test --workspace @drama-engine/server
```

Expected: all web tests PASS, web lint exits with code 0, web production build exits with code 0, and existing server tests PASS.

- [ ] **Step 6: Update documentation and commit**

Update `README.md` screenshots/feature copy and document the room workflow, desktop-only target, task drawer, Director Canvas, and AI Assistant.

Commit:

```powershell
git add apps/web/src README.md
git commit -m "feat(web): complete AI drama studio frontend rebuild"
```

---

## Final Acceptance Checklist

- [ ] A team member can create a project and import one or more scripts.
- [ ] Extracted characters, scenes, and props appear in the Assets Room with actionable states.
- [ ] Asset and storyboard prompts can be edited and generated in batches.
- [ ] Video tasks retain successes when other items fail.
- [ ] Failed tasks are visible and retryable from the global task drawer.
- [ ] Delivery identifies missing shots and exports deterministic per-episode files.
- [ ] Director Canvas and AI Assistant receive current project and episode context.
- [ ] Every room uses the approved Signal Room tokens and Chinese copy.
- [ ] Keyboard focus is visible and reduced-motion behavior is respected.
- [ ] Layouts are verified at 1280px, 1440px, and 1920px widths.
- [ ] Web tests, web lint, web build, and existing server tests pass.
