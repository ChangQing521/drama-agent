<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import {
  listUnifiedTasks,
  commandUnifiedTask,
  reviewProductionTask,
  type UnifiedTask,
} from '@/api/client';

const route = useRoute();
const projectId = route.params.id as string;
const tasks = ref<UnifiedTask[]>([]);
const loading = ref(true);
const error = ref('');
const busyTask = ref<string | null>(null);

const approvals = computed(() => tasks.value.filter((task) => task.actions.includes('approve')));
const activeTasks = computed(() => tasks.value.filter((task) => ['queued', 'running'].includes(task.status)));
const history = computed(() => tasks.value.filter((task) => !['queued', 'running', 'waiting_approval'].includes(task.status)));

async function refresh(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    tasks.value = await listUnifiedTasks(projectId);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '无法读取任务状态';
  } finally {
    loading.value = false;
  }
}

async function review(task: UnifiedTask, approval: 'approved' | 'rejected'): Promise<void> {
  if (!task.runId) return;
  busyTask.value = task.id;
  try {
    await reviewProductionTask(task.runId, task.sourceId, approval);
    await refresh();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '提交审批失败';
  } finally {
    busyTask.value = null;
  }
}

async function retry(task: UnifiedTask): Promise<void> {
  busyTask.value = task.id;
  try {
    await commandUnifiedTask(task, 'retry');
    await refresh();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '重试任务失败';
  } finally {
    busyTask.value = null;
  }
}

async function cancel(task: UnifiedTask): Promise<void> {
  busyTask.value = task.id;
  try {
    await commandUnifiedTask(task, 'cancel');
    await refresh();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '取消任务失败';
  } finally {
    busyTask.value = null;
  }
}

function statusLabel(status: UnifiedTask['status']): string {
  return ({ queued: '待执行', running: '执行中', waiting_approval: '待复核', succeeded: '已完成', failed: '失败', cancelled: '已取消' })[status];
}

function time(value: number): string {
  return new Date(value).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

onMounted(refresh);
</script>

<template>
  <div class="task-room">
    <header class="room-header">
      <div>
        <span class="page-kicker">Production control room</span>
        <h1>任务房间</h1>
        <p>在同一个队列里查看 Agent、生成和流水线任务；需要创作判断的结果会停在这里。</p>
      </div>
      <button class="btn btn--ghost" :disabled="loading" @click="refresh">刷新状态</button>
    </header>

    <p v-if="error" class="notice notice--error">{{ error }}</p>

    <section class="approval-desk">
      <div class="section-heading">
        <span class="eyebrow-mark">人工门槛</span>
        <h2>等待复核</h2>
        <span class="count">{{ approvals.length }}</span>
      </div>
      <div v-if="approvals.length" class="approval-grid">
        <article v-for="task in approvals" :key="task.id" class="approval-card">
          <div class="task-meta"><span>{{ task.kind }}</span><span>{{ time(task.updatedAt) }}</span></div>
          <h3>{{ task.title }}</h3>
          <p>{{ task.statusReason || '该结果需要确认后才会进入下一步。' }}</p>
          <div class="actions">
            <button class="btn btn--ghost" :disabled="busyTask === task.id" @click="review(task, 'rejected')">退回修改</button>
            <button class="btn btn--primary" :disabled="busyTask === task.id" @click="review(task, 'approved')">确认通过</button>
          </div>
        </article>
      </div>
      <div v-else class="empty-state">没有待复核的任务。生产队列可以继续推进。</div>
    </section>

    <section class="task-section">
      <div class="section-heading"><span class="eyebrow-mark">实时队列</span><h2>进行中的工作</h2><span class="count">{{ activeTasks.length }}</span></div>
      <div v-if="activeTasks.length" class="task-list">
        <article v-for="task in activeTasks" :key="task.id" class="task-row">
          <span class="status-dot" :class="`status-dot--${task.status}`"></span>
          <div class="task-title"><strong>{{ task.title }}</strong><span>{{ task.source }} · {{ task.kind }}</span></div>
          <span class="status-label">{{ statusLabel(task.status) }}</span>
          <button v-if="task.actions.includes('cancel')" class="btn btn--ghost retry" :disabled="busyTask === task.id" @click="cancel(task)">取消</button>
          <time>{{ time(task.updatedAt) }}</time>
        </article>
      </div>
      <div v-else class="empty-state">当前没有正在执行的任务。</div>
    </section>

    <section class="task-section history">
      <div class="section-heading"><span class="eyebrow-mark">轨迹</span><h2>已结束任务</h2><span class="count">{{ history.length }}</span></div>
      <div v-if="history.length" class="task-list">
        <article v-for="task in history" :key="task.id" class="task-row task-row--muted">
          <span class="status-dot" :class="`status-dot--${task.status}`"></span>
          <div class="task-title"><strong>{{ task.title }}</strong><span>{{ task.statusReason || `${task.source} · ${task.kind}` }}</span></div>
          <span class="status-label">{{ statusLabel(task.status) }}</span>
          <button v-if="task.actions.includes('retry')" class="btn btn--ghost retry" :disabled="busyTask === task.id" @click="retry(task)">重试</button>
          <time v-else>{{ time(task.updatedAt) }}</time>
        </article>
      </div>
      <div v-else class="empty-state">完成的生成、Agent 和流程任务会保留在这里。</div>
    </section>
  </div>
</template>

<style scoped>
.task-room { flex: 1; overflow-y: auto; padding: var(--sp-8); max-width: 1180px; }
.room-header { display: flex; justify-content: space-between; align-items: flex-end; gap: var(--sp-5); padding-bottom: var(--sp-6); border-bottom: 1px solid var(--border); }
h1 { margin: 4px 0 8px; font-size: 30px; letter-spacing: -0.03em; }
.room-header p { margin: 0; color: var(--text-secondary); font-size: 14px; }
.notice { margin: var(--sp-4) 0; padding: var(--sp-3); border-radius: var(--radius-sm); }
.notice--error { color: var(--error); background: rgba(196, 92, 92, .1); border: 1px solid rgba(196, 92, 92, .3); }
.approval-desk { margin-top: var(--sp-6); padding: var(--sp-6); border: 1px solid var(--border-accent); border-radius: var(--radius-md); background: linear-gradient(115deg, rgba(105,185,177,.12), rgba(18,21,28,.94) 42%); }
.section-heading { display: flex; align-items: center; gap: var(--sp-3); }
.section-heading h2 { margin: 0; font-size: 16px; }
.eyebrow-mark { font: 700 10px var(--font-mono); color: var(--accent); letter-spacing: .1em; text-transform: uppercase; }
.count { min-width: 20px; padding: 2px 6px; border-radius: 999px; background: var(--accent-subtle); color: var(--accent); font: 700 11px var(--font-mono); text-align: center; }
.approval-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--sp-4); margin-top: var(--sp-5); }
.approval-card { padding: var(--sp-5); border: 1px solid var(--border); border-radius: var(--radius-md); background: rgba(9, 13, 20, .7); }
.task-meta, .task-title span, time { color: var(--text-muted); font: 11px var(--font-mono); }
.task-meta { display: flex; justify-content: space-between; text-transform: uppercase; }
.approval-card h3 { margin: var(--sp-3) 0 var(--sp-2); font-size: 16px; }
.approval-card p { min-height: 38px; margin: 0; color: var(--text-secondary); font-size: 13px; line-height: 1.5; }
.actions { display: flex; justify-content: flex-end; gap: var(--sp-2); margin-top: var(--sp-5); }
.task-section { margin-top: var(--sp-8); }
.task-list { margin-top: var(--sp-4); border-top: 1px solid var(--border); }
.task-row { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto 125px; align-items: center; gap: var(--sp-4); padding: var(--sp-4) 0; border-bottom: 1px solid var(--border); }
.task-title { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.task-title strong { color: var(--text-primary); font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.status-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--text-muted); }
.status-dot--running { background: var(--accent); box-shadow: 0 0 0 4px var(--accent-subtle); }
.status-dot--queued, .status-dot--waiting_approval { background: var(--warning); }
.status-dot--succeeded { background: var(--success); }.status-dot--failed { background: var(--error); }
.status-label { font-size: 12px; color: var(--text-secondary); }.task-row--muted { opacity: .8; }.retry { justify-self: end; }.empty-state { margin-top: var(--sp-4); padding: var(--sp-6); color: var(--text-muted); border: 1px dashed var(--border); text-align: center; font-size: 13px; }
@media (max-width: 720px) { .task-room { padding: var(--sp-4); }.room-header { align-items: flex-start; flex-direction: column; }.task-row { grid-template-columns: 10px 1fr auto; }.task-row time { display: none; } }
</style>
