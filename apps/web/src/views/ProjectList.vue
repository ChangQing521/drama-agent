<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useProjectStore } from '@/stores/project';
import CreateProjectDialog from '@/components/CreateProjectDialog.vue';

const store = useProjectStore();
const router = useRouter();
const showCreate = ref(false);

onMounted(() => store.fetchProjects());

async function handleCreate(data: { name: string; description: string; aspectRatio: string }) {
  const project = await store.addProject(data.name, data.description);
  showCreate.value = false;
  router.push(`/project/${project.id}`);
}

async function handleDelete(id: string) {
  if (confirm('确定删除该项目？此操作不可撤销。')) {
    await store.removeProject(id);
  }
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  return d.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
}

const ratioIcons: Record<string, string> = {
  '16:9': '▭',
  '9:16': '▯',
  '1:1': '□',
};
</script>

<template>
  <div class="page">
    <header class="header">
      <div class="header-left">
        <div class="logo">
          <span class="logo-mark">DE</span>
          <span class="logo-text">DramaEngine</span>
        </div>
        <span class="header-badge">Local Studio</span>
      </div>
      <div class="header-right">
        <button class="btn btn--primary" @click="showCreate = true">
          <span>＋</span> 新建项目
        </button>
      </div>
    </header>

    <main class="content">
      <section class="workspace-head">
        <div>
          <span class="page-kicker">Production Workspace</span>
          <h1>短剧项目</h1>
          <p>管理剧本、资产、分镜和 Agent 生产流程。</p>
        </div>
        <div class="workspace-stats">
          <div class="mini-stat">
            <span class="mini-stat-value">{{ store.projects.length }}</span>
            <span class="mini-stat-label">Projects</span>
          </div>
        </div>
      </section>

      <div v-if="!store.loading && store.projects.length === 0" class="empty">
        <div class="empty-icon">DE</div>
        <h2>开始你的第一部短剧</h2>
        <p>导入剧本，让 AI 自动拆解分镜，你在画布上精修每一帧。</p>
        <button class="btn btn--primary" @click="showCreate = true">创建第一个项目</button>
      </div>

      <div v-else-if="!store.loading" class="grid">
        <div
          v-for="(p, i) in store.projects"
          :key="p.id"
          class="project-card"
          @click="router.push(`/project/${p.id}`)"
        >
          <div class="card-header">
            <span class="card-index">{{ String(i + 1).padStart(2, '0') }}</span>
            <div class="card-badges">
              <span class="card-ratio">{{ ratioIcons[p.aspect_ratio] || '🖥️' }} {{ p.aspect_ratio }}</span>
            </div>
          </div>
          <h3 class="card-title">{{ p.name }}</h3>
          <p class="card-desc">{{ p.description || '暂无描述' }}</p>
          <div class="card-footer">
            <span class="card-time">{{ formatDate(p.update_time) }}</span>
            <button class="card-delete" @click.stop="handleDelete(p.id)" title="删除">×</button>
          </div>
        </div>
      </div>

      <!-- Loading -->
      <div v-if="store.loading" class="loading">
        <div class="loading-spinner"></div>
      </div>
    </main>

    <!-- Create Dialog -->
    <CreateProjectDialog
      :visible="showCreate"
      @close="showCreate = false"
      @create="handleCreate"
    />
  </div>
</template>

<style scoped>
.page {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background:
    linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px),
    linear-gradient(180deg, rgba(255,255,255,0.018) 1px, transparent 1px),
    var(--bg-primary);
  background-size: 48px 48px;
}

/* Header */
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-4) var(--sp-8);
  border-bottom: 1px solid var(--border);
  background: rgba(15, 18, 25, 0.88);
  backdrop-filter: blur(16px);
  height: var(--topbar-height);
  flex-shrink: 0;
}

.header-left {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
}

.logo {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
}

.logo-mark {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-sm);
  background: var(--accent-subtle);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 800;
}

.logo-text {
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.header-badge {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 500;
  color: var(--secondary);
  background: var(--secondary-subtle);
  padding: 2px 6px;
  border-radius: 3px;
  letter-spacing: 0.05em;
}

/* Content */
.content {
  flex: 1;
  overflow-y: auto;
  padding: var(--sp-8);
  display: flex;
  flex-direction: column;
  gap: var(--sp-6);
}

.workspace-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--sp-8);
  padding: var(--sp-8);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background:
    linear-gradient(135deg, rgba(242, 184, 75, 0.09), transparent 34%),
    linear-gradient(180deg, rgba(32, 38, 51, 0.94), rgba(18, 21, 28, 0.94));
  box-shadow: var(--shadow-md);
}

.workspace-head h1 {
  margin-top: var(--sp-2);
  font-size: 30px;
  line-height: 1.15;
  letter-spacing: 0;
}

.workspace-head p {
  margin-top: var(--sp-2);
  color: var(--text-secondary);
}

.workspace-stats {
  display: flex;
  gap: var(--sp-3);
}

.mini-stat {
  min-width: 112px;
  padding: var(--sp-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: rgba(8, 10, 14, 0.38);
}

.mini-stat-value {
  display: block;
  font-family: var(--font-mono);
  font-size: 26px;
  font-weight: 800;
  color: var(--accent);
}

.mini-stat-label {
  display: block;
  margin-top: 2px;
  font-size: 11px;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

/* Empty State */
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 360px;
  text-align: center;
  gap: var(--sp-4);
}

.empty-icon {
  display: grid;
  place-items: center;
  width: 68px;
  height: 68px;
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-md);
  background: var(--accent-subtle);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 18px;
  font-weight: 800;
  margin-bottom: var(--sp-2);
}

.empty h2 {
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 600;
  color: var(--text-primary);
}

.empty p {
  color: var(--text-secondary);
  max-width: 400px;
}

/* Grid */
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: var(--sp-5);
}

/* Project Card */
.project-card {
  position: relative;
  min-height: 190px;
  background:
    linear-gradient(180deg, rgba(31, 37, 49, 0.96), rgba(18, 21, 28, 0.98));
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: var(--sp-5);
  cursor: pointer;
  transition: all 0.2s ease;
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}

.project-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: var(--sp-4);
  bottom: var(--sp-4);
  width: 3px;
  border-radius: 0 4px 4px 0;
  background: linear-gradient(180deg, var(--accent), var(--secondary));
  opacity: 0.7;
}

.project-card:hover {
  border-color: var(--accent);
  box-shadow: var(--shadow-glow), var(--shadow-md);
  transform: translateY(-2px);
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.card-index {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
  color: var(--accent);
  letter-spacing: 0.1em;
  opacity: 0.6;
}

.card-badges {
  display: flex;
  gap: var(--sp-2);
}

.card-ratio {
  font-size: 11px;
  color: var(--text-muted);
  background: rgba(8, 10, 14, 0.36);
  border: 1px solid var(--border-subtle);
  padding: 2px 8px;
  border-radius: 3px;
}

.card-title {
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.3;
}

.card-desc {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.5;
  flex: 1;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: var(--sp-3);
  border-top: 1px solid var(--border-subtle);
}

.card-time {
  font-size: 12px;
  color: var(--text-muted);
}

.card-delete {
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  font-size: 16px;
  cursor: pointer;
  opacity: 0;
  transition: all 0.15s ease;
}

.project-card:hover .card-delete {
  opacity: 1;
}

.card-delete:hover {
  background: var(--error);
  color: white;
}

/* Loading */
.loading {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}

.loading-spinner {
  width: 24px;
  height: 24px;
  border: 2px solid var(--border);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 760px) {
  .header {
    padding: var(--sp-4);
  }

  .content {
    padding: var(--sp-4);
  }

  .workspace-head {
    align-items: flex-start;
    flex-direction: column;
    padding: var(--sp-6);
  }

  .workspace-stats,
  .mini-stat {
    width: 100%;
  }
}
</style>
