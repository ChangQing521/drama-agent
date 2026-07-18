<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
import { useRoute } from 'vue-router';
import { getScripts, importScript, deleteScript, executeAgent } from '@/api/client';
import { useAgentSocket } from '@/composables/useAgentSocket';
import BatchImportDialog from '@/components/BatchImportDialog.vue';

interface RawScript {
  id: string;
  project_id: string;
  episode_number: number;
  title: string;
  content: string;
  status: string;
}

interface TaskLog {
  type: 'user' | 'agent' | 'system' | 'error';
  content: string;
  timestamp: number;
}

interface ExtractTask {
  id: string;
  title: string;
  status: 'running' | 'done' | 'error';
  progress: number; // 0-100
  logs: TaskLog[];
}

const route = useRoute();
const projectId = route.params.id as string;
const { socket } = useAgentSocket();

const scripts = ref<RawScript[]>([]);
const loading = ref(false);

// Single import
const showSingleImport = ref(false);
const singleTitle = ref('');
const singleContent = ref('');
const singleEpisode = ref(1);

// Batch import
const showBatchImport = ref(false);

// Selection
const selectedIds = ref<Set<string>>(new Set());

// Tasks
const tasks = ref<ExtractTask[]>([]);
const activeTaskId = ref<string | null>(null);
const toast = ref<{ message: string; type: 'success' | 'error' } | null>(null);

const allSelected = computed(() => scripts.value.length > 0 && selectedIds.value.size === scripts.value.length);
const selectedCount = computed(() => selectedIds.value.size);
const activeTask = computed(() => tasks.value.find((t) => t.id === activeTaskId.value));

const logsContainer = ref<HTMLElement | null>(null);

function scrollToBottom() {
  nextTick(() => {
    if (logsContainer.value) logsContainer.value.scrollTop = logsContainer.value.scrollHeight;
  });
}

function showToast(message: string, type: 'success' | 'error' = 'success') {
  toast.value = { message, type };
  setTimeout(() => { toast.value = null; }, 3000);
}

onMounted(() => {
  loadScripts();
  socket.on('agent:start', onAgentStart);
  socket.on('agent:thinking', onAgentThinking);
  socket.on('agent:decision', onAgentDecision);
  socket.on('agent:executing', onAgentExecuting);
  socket.on('agent:result', onAgentResult);
  socket.on('agent:supervision', onAgentSupervision);
  socket.on('agent:done', onAgentDone);
  socket.on('agent:error', onAgentError);
});

onUnmounted(() => {
  socket.off('agent:start', onAgentStart);
  socket.off('agent:thinking', onAgentThinking);
  socket.off('agent:decision', onAgentDecision);
  socket.off('agent:executing', onAgentExecuting);
  socket.off('agent:result', onAgentResult);
  socket.off('agent:supervision', onAgentSupervision);
  socket.off('agent:done', onAgentDone);
  socket.off('agent:error', onAgentError);
});

function addLog(taskId: string, type: TaskLog['type'], content: string) {
  const task = tasks.value.find((t) => t.id === taskId);
  if (!task) return;
  task.logs.push({ type, content, timestamp: Date.now() });
  scrollToBottom();
}

function onAgentStart(data: { sessionId: string; projectId: string }) {
  if (data.projectId !== projectId) return;
  const task = tasks.value.find((t) => t.id === data.sessionId);
  if (task) {
    task.status = 'running';
    task.progress = 10;
    addLog(task.id, 'system', 'Agent 会话已启动');
  }
}

function onAgentThinking(data: { sessionId: string; phase: string }) {
  const task = tasks.value.find((t) => t.id === data.sessionId);
  if (task) {
    task.progress = 20;
    addLog(task.id, 'system', `正在思考 (${data.phase})...`);
  }
}

function onAgentDecision(data: { sessionId: string; intent: string; confidence: number; taskCount: number }) {
  const task = tasks.value.find((t) => t.id === data.sessionId);
  if (task) {
    task.progress = 30;
    addLog(task.id, 'agent', `意图: ${data.intent} (${Math.round(data.confidence * 100)}%)\n计划执行 ${data.taskCount} 个任务`);
  }
}

function onAgentExecuting(data: { sessionId: string; taskType: string; description: string }) {
  const task = tasks.value.find((t) => t.id === data.sessionId);
  if (task) {
    task.progress = 50;
    addLog(task.id, 'system', `执行 ${data.taskType}: ${data.description}`);
  }
}

function onAgentResult(data: { sessionId: string; approved: boolean; outputPreview: string }) {
  const task = tasks.value.find((t) => t.id === data.sessionId);
  if (task) {
    task.progress = 70;
    addLog(task.id, 'agent', `${data.approved ? '✅ 通过' : '❌ 未通过'}\n${data.outputPreview}`);
  }
}

function onAgentSupervision(data: { sessionId: string; verdict: string; score: number; summary: string }) {
  const task = tasks.value.find((t) => t.id === data.sessionId);
  if (task) {
    task.progress = 85;
    addLog(task.id, 'system', `监督审查 [${data.verdict}] 评分: ${data.score}\n${data.summary}`);
  }
}

function onAgentDone(data: { sessionId: string; success: boolean; error?: string }) {
  const task = tasks.value.find((t) => t.id === data.sessionId);
  if (task) {
    task.status = data.success ? 'done' : 'error';
    task.progress = 100;
    addLog(task.id, data.success ? 'system' : 'error', data.success ? '✅ 任务完成' : `❌ 失败: ${data.error}`);
    if (data.success) showToast('资产提取完成');
    loadScripts();
  }
}

function onAgentError(data: { sessionId: string; error: string }) {
  const task = tasks.value.find((t) => t.id === data.sessionId);
  if (task) {
    task.status = 'error';
    task.progress = 100;
    addLog(task.id, 'error', `❌ ${data.error}`);
    showToast('任务执行失败', 'error');
  }
}

async function loadScripts() {
  loading.value = true;
  try {
    scripts.value = (await getScripts(projectId)) as RawScript[];
  } finally {
    loading.value = false;
  }
}

function toggleSelect(id: string) {
  if (selectedIds.value.has(id)) selectedIds.value.delete(id);
  else selectedIds.value.add(id);
  selectedIds.value = new Set(selectedIds.value);
}

function toggleAll() {
  if (allSelected.value) selectedIds.value = new Set();
  else selectedIds.value = new Set(scripts.value.map((s) => s.id));
}

async function handleExtractAssets() {
  if (selectedIds.value.size === 0) return;

  const selectedScripts = scripts.value.filter((s) => selectedIds.value.has(s.id));
  const content = selectedScripts
    .map((s) => `===== 第${s.episode_number}集: ${s.title} =====\n${s.content}`)
    .join('\n\n');

  try {
    const result = await executeAgent(projectId, `请从以下剧本中提取所有角色、场景和道具资产：\n\n${content}`);

    // Create task entry
    const task: ExtractTask = {
      id: result.sessionId,
      title: `提取资产 (${selectedCount.value}集)`,
      status: 'running',
      progress: 0,
      logs: [{ type: 'user', content: `提交任务：从 ${selectedCount.value} 集剧本中提取资产`, timestamp: Date.now() }],
    };
    tasks.value.unshift(task);
    activeTaskId.value = task.id;
    showToast('任务已提交');
    selectedIds.value = new Set();
  } catch (err) {
    showToast('提交失败: ' + (err instanceof Error ? err.message : String(err)), 'error');
  }
}

// Single import
async function handleSingleImport() {
  if (!singleTitle.value.trim() || !singleContent.value.trim()) return;
  await importScript(projectId, singleTitle.value.trim(), singleContent.value.trim(), singleEpisode.value);
  singleTitle.value = '';
  singleContent.value = '';
  singleEpisode.value++;
  showSingleImport.value = false;
  await loadScripts();
}

function handleSingleFileUpload(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const name = file.name.toLowerCase();
  if (name.endsWith('.docx')) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const mammoth = await import('mammoth');
        const result = await mammoth.extractRawText({ arrayBuffer: reader.result as ArrayBuffer });
        singleContent.value = result.value;
        if (!singleTitle.value) singleTitle.value = file.name.replace(/\.\w+$/, '');
      } catch (err) { alert('DOCX 解析失败'); }
    };
    reader.readAsArrayBuffer(file);
  } else {
    const reader = new FileReader();
    reader.onload = () => {
      singleContent.value = reader.result as string;
      if (!singleTitle.value) singleTitle.value = file.name.replace(/\.\w+$/, '');
    };
    reader.readAsText(file);
  }
}

async function handleDelete(id: string) {
  if (!confirm('确定删除该集？')) return;
  await deleteScript(id);
  await loadScripts();
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) + '...' : text;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function selectTask(id: string) {
  activeTaskId.value = id;
}
</script>

<template>
  <div class="script-page">
    <!-- Toast -->
    <Transition name="fade">
      <div v-if="toast" class="toast" :class="`toast--${toast.type}`">
        {{ toast.message }}
      </div>
    </Transition>

    <div class="layout">
      <!-- Left: Task Panel -->
      <aside class="task-panel">
        <div class="panel-header">
          <span class="panel-title">任务列表</span>
          <span class="task-count" v-if="tasks.length > 0">{{ tasks.length }}</span>
        </div>

        <div v-if="tasks.length === 0" class="panel-empty">
          <span>暂无任务</span>
        </div>

        <div v-else class="task-list">
          <div
            v-for="task in tasks"
            :key="task.id"
            class="task-item"
            :class="{ active: activeTaskId === task.id, [`status--${task.status}`]: true }"
            @click="selectTask(task.id)"
          >
            <div class="task-header">
              <span class="task-status-dot" :class="`dot--${task.status}`"></span>
              <span class="task-title">{{ task.title }}</span>
            </div>
            <div class="task-progress">
              <div class="progress-bar">
                <div class="progress-fill" :style="{ width: task.progress + '%' }"></div>
              </div>
              <span class="progress-text">{{ task.progress }}%</span>
            </div>
          </div>
        </div>

        <!-- Active Task Logs -->
        <div v-if="activeTask" class="task-logs">
          <div class="logs-header">
            <span>任务日志</span>
          </div>
          <div ref="logsContainer" class="logs-content">
            <div v-for="(log, i) in activeTask.logs" :key="i" class="log-entry" :class="`log--${log.type}`">
              <span class="log-time">{{ formatTime(log.timestamp) }}</span>
              <span class="log-role">
                {{ log.type === 'user' ? 'U' : log.type === 'agent' ? 'AI' : log.type === 'error' ? '!' : 'SYS' }}
              </span>
              <span class="log-text">{{ log.content }}</span>
            </div>
          </div>
        </div>
      </aside>

      <!-- Right: Script List -->
      <main class="script-main">
        <!-- Header -->
        <div class="page-header">
          <div>
            <span class="page-kicker">Script Library</span>
            <h1 class="page-title">集数管理</h1>
          </div>
          <div class="header-actions">
            <button class="btn" @click="showSingleImport = !showSingleImport">＋ 单集导入</button>
            <button class="btn" @click="showBatchImport = true">批量导入</button>
            <button
              class="btn btn--primary"
              :disabled="selectedCount === 0"
              @click="handleExtractAssets"
            >
              提取资产 {{ selectedCount > 0 ? `(${selectedCount})` : '' }}
            </button>
          </div>
        </div>

        <!-- Select All -->
        <div v-if="scripts.length > 0" class="select-bar">
          <label class="select-all">
            <input type="checkbox" :checked="allSelected" @change="toggleAll" />
            <span>{{ allSelected ? '取消全选' : '全选' }}</span>
          </label>
          <span v-if="selectedCount > 0" class="select-count">已选 {{ selectedCount }} 集</span>
        </div>

        <!-- Single Import Form -->
        <Transition name="slide">
          <div v-if="showSingleImport" class="import-form">
            <div class="form-row">
              <input v-model="singleTitle" class="input" placeholder="集数标题" />
              <input v-model.number="singleEpisode" class="input episode-input" type="number" min="1" placeholder="集数" />
            </div>
            <div class="form-row">
              <textarea v-model="singleContent" class="input textarea" placeholder="粘贴剧本内容，或上传文件..." rows="6"></textarea>
            </div>
            <div class="form-row">
              <label class="file-label">上传文件 (.txt / .md / .docx)
                <input type="file" accept=".txt,.md,.docx" @change="handleSingleFileUpload" hidden />
              </label>
              <div class="form-actions">
                <button class="btn" @click="showSingleImport = false">取消</button>
                <button class="btn btn--primary" @click="handleSingleImport" :disabled="!singleTitle.trim() || !singleContent.trim()">导入</button>
              </div>
            </div>
          </div>
        </Transition>

        <!-- Script List -->
        <div v-if="loading" class="loading"><div class="loading-spinner"></div></div>

        <div v-else-if="scripts.length === 0" class="empty">
          <span class="empty-icon">S</span>
          <h3>还没有集数</h3>
          <p>点击上方按钮开始导入</p>
        </div>

        <div v-else class="script-grid">
          <div v-for="script in scripts" :key="script.id" class="script-card" :class="{ selected: selectedIds.has(script.id) }" @click="toggleSelect(script.id)">
            <div class="card-checkbox">
              <input type="checkbox" :checked="selectedIds.has(script.id)" @click.stop />
            </div>
            <div class="card-body">
              <div class="card-header">
                <span class="card-episode">第 {{ script.episode_number }} 集</span>
                <span class="card-status" :class="`status--${script.status}`">
                  {{ script.status === 'imported' ? '已导入' : script.status === 'parsed' ? '已解析' : script.status }}
                </span>
              </div>
              <h3 class="card-title">{{ script.title }}</h3>
              <p class="card-preview">{{ truncate(script.content, 120) }}</p>
              <div class="card-footer">
                <span class="card-length">{{ script.content.length }} 字</span>
                <button class="card-delete" @click.stop="handleDelete(script.id)" title="删除">×</button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>

    <!-- Batch Import Dialog -->
    <BatchImportDialog :visible="showBatchImport" :project-id="projectId" @close="showBatchImport = false" @imported="loadScripts" />
  </div>
</template>

<style scoped>
.script-page { flex: 1; overflow: hidden; display: flex; flex-direction: column; }

/* Toast */
.toast {
  position: fixed; top: 16px; right: 16px; z-index: 9999;
  padding: 12px 20px; border-radius: 8px; font-size: 14px; font-weight: 600;
  box-shadow: var(--shadow-lg);
}
.toast--success { background: var(--success); color: white; }
.toast--error { background: var(--error); color: white; }
.fade-enter-active, .fade-leave-active { transition: opacity 0.3s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

/* Layout */
.layout { display: flex; flex: 1; overflow: hidden; }

/* Task Panel */
.task-panel {
  width: 320px; border-right: 1px solid var(--border);
  background: linear-gradient(180deg, rgba(18, 21, 28, 0.95), rgba(12, 15, 21, 0.98));
  display: flex; flex-direction: column; flex-shrink: 0;
}
.panel-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: var(--sp-5) var(--sp-4); border-bottom: 1px solid var(--border);
}
.panel-title { font-size: 14px; font-weight: 600; color: var(--text-primary); }
.task-count {
  background: var(--accent); color: var(--text-inverse); font-size: 11px; font-weight: 700;
  padding: 2px 6px; border-radius: 999px;
}
.panel-empty { padding: var(--sp-8); text-align: center; color: var(--text-muted); font-size: 13px; }

/* Task List */
.task-list { flex: 0 0 auto; max-height: 40%; overflow-y: auto; }
.task-item {
  margin: var(--sp-2);
  padding: var(--sp-3); cursor: pointer; border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: rgba(8, 10, 14, 0.20);
  transition: background 0.15s;
}
.task-item:hover { background: var(--bg-hover); }
.task-item.active { background: var(--accent-subtle); border-color: var(--border-accent); }
.task-header { display: flex; align-items: center; gap: var(--sp-2); margin-bottom: var(--sp-1); }
.task-status-dot { width: 8px; height: 8px; border-radius: 50%; }
.dot--running { background: var(--warning); animation: pulse 1.5s infinite; }
.dot--done { background: var(--success); }
.dot--error { background: var(--error); }
@keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.4; } }
.task-title { font-size: 13px; font-weight: 500; color: var(--text-primary); }
.task-progress { display: flex; align-items: center; gap: var(--sp-2); }
.progress-bar { flex: 1; height: 4px; background: var(--bg-elevated); border-radius: 2px; overflow: hidden; }
.progress-fill { height: 100%; background: var(--accent); border-radius: 2px; transition: width 0.3s; }
.progress-text { font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); }

/* Task Logs */
.task-logs { flex: 1; display: flex; flex-direction: column; overflow: hidden; border-top: 1px solid var(--border); }
.logs-header { padding: var(--sp-3) var(--sp-4); font-size: 13px; font-weight: 600; color: var(--text-primary); border-bottom: 1px solid var(--border-subtle); }
.logs-content { flex: 1; overflow-y: auto; padding: var(--sp-3) var(--sp-4); }
.log-entry { display: flex; gap: var(--sp-2); padding: 4px 0; font-size: 12px; line-height: 1.4; }
.log-time { color: var(--text-muted); font-family: var(--font-mono); font-size: 10px; flex-shrink: 0; padding-top: 2px; }
.log-role {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 18px;
  border: 1px solid var(--border-subtle);
  border-radius: 3px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 800;
  flex-shrink: 0;
}
.log-text { color: var(--text-secondary); word-break: break-word; white-space: pre-wrap; }
.log--user .log-text { color: var(--accent); }
.log--agent .log-text { color: var(--text-primary); }
.log--error .log-text { color: var(--error); }

/* Script Main */
.script-main { flex: 1; overflow-y: auto; padding: var(--sp-8); }

.page-header { display: flex; align-items: flex-end; justify-content: space-between; margin-bottom: var(--sp-5); gap: var(--sp-4); }
.page-title { margin-top: var(--sp-1); font-size: 26px; font-weight: 700; color: var(--text-primary); }
.header-actions { display: flex; gap: var(--sp-3); }

/* Select Bar */
.select-bar {
  display: flex; align-items: center; gap: var(--sp-4);
  padding: var(--sp-3) var(--sp-4); background: rgba(18, 21, 28, 0.72);
  border: 1px solid var(--border); border-radius: var(--radius-md); margin-bottom: var(--sp-4);
}
.select-all { display: flex; align-items: center; gap: var(--sp-2); cursor: pointer; font-size: 13px; color: var(--text-secondary); }
.select-all input[type="checkbox"] { accent-color: var(--accent); }
.select-count { font-size: 12px; color: var(--accent); font-weight: 500; }

/* Import Form */
.import-form {
  background: linear-gradient(180deg, rgba(31, 37, 49, 0.96), rgba(18, 21, 28, 0.98));
  border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--sp-5); margin-bottom: var(--sp-4); display: flex; flex-direction: column; gap: var(--sp-4);
  box-shadow: var(--shadow-md);
}
.form-row { display: flex; gap: var(--sp-3); align-items: flex-start; }
.episode-input { width: 80px; text-align: center; }
.textarea { width: 100%; resize: vertical; min-height: 100px; font-family: var(--font-ui); }
.file-label { font-size: 13px; color: var(--accent); cursor: pointer; padding: var(--sp-2) var(--sp-3); border: 1px dashed var(--border-accent); border-radius: var(--radius-sm); }
.file-label:hover { background: var(--accent-subtle); }
.form-actions { display: flex; gap: var(--sp-3); margin-left: auto; }
.slide-enter-active, .slide-leave-active { transition: all 0.2s ease; }
.slide-enter-from, .slide-leave-to { opacity: 0; transform: translateY(-8px); }

/* Empty / Loading */
.empty { display: flex; flex-direction: column; align-items: center; padding: var(--sp-12); text-align: center; gap: var(--sp-3); }
.empty-icon {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-md);
  background: var(--accent-subtle);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 20px;
  font-weight: 800;
}
.empty h3 { font-size: 18px; color: var(--text-primary); }
.empty p { color: var(--text-muted); }
.loading { display: flex; justify-content: center; padding: var(--sp-12); }
.loading-spinner { width: 24px; height: 24px; border: 2px solid var(--border); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

/* Script Grid */
.script-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: var(--sp-4); }
.script-card {
  display: flex; gap: var(--sp-3);
  min-height: 190px;
  background: linear-gradient(180deg, rgba(31, 37, 49, 0.96), rgba(18, 21, 28, 0.98));
  border: 1px solid var(--border); border-radius: var(--radius-md); padding: var(--sp-4); cursor: pointer; transition: all 0.2s;
}
.script-card:hover { border-color: var(--border-strong); transform: translateY(-1px); box-shadow: var(--shadow-md); }
.script-card.selected { border-color: var(--accent); background: linear-gradient(180deg, rgba(242, 184, 75, 0.13), rgba(18, 21, 28, 0.98)); }
.card-checkbox { display: flex; align-items: flex-start; padding-top: 2px; }
.card-checkbox input[type="checkbox"] { accent-color: var(--accent); width: 16px; height: 16px; }
.card-body { flex: 1; overflow: hidden; }
.card-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--sp-2); }
.card-episode { font-family: var(--font-mono); font-size: 11px; font-weight: 700; color: var(--accent); letter-spacing: 0.05em; }
.card-status { font-size: 11px; padding: 2px 8px; border-radius: 3px; font-weight: 600; }
.status--imported { background: rgba(74, 154, 122, 0.15); color: var(--success); }
.status--parsed { background: rgba(232, 168, 56, 0.15); color: var(--accent); }
.card-title { font-size: 16px; font-weight: 600; color: var(--text-primary); margin-bottom: var(--sp-2); }
.card-preview { font-size: 13px; color: var(--text-secondary); line-height: 1.5; margin-bottom: var(--sp-3); }
.card-footer { display: flex; align-items: center; justify-content: space-between; padding-top: var(--sp-3); border-top: 1px solid var(--border-subtle); }
.card-length { font-size: 12px; color: var(--text-muted); font-family: var(--font-mono); }
.card-delete {
  width: 26px;
  height: 26px;
  background: rgba(8, 10, 14, 0.28);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  cursor: pointer;
  font-size: 16px;
  opacity: 0.75;
  transition: all 0.15s;
}
.card-delete:hover { opacity: 1; color: white; background: var(--error); border-color: var(--error); }

@media (max-width: 980px) {
  .layout {
    flex-direction: column;
  }

  .task-panel {
    width: 100%;
    max-height: 260px;
    border-right: none;
    border-bottom: 1px solid var(--border);
  }

  .script-main {
    padding: var(--sp-4);
  }

  .page-header,
  .header-actions,
  .form-row {
    align-items: stretch;
    flex-direction: column;
  }

  .script-grid {
    grid-template-columns: 1fr;
  }
}
</style>
