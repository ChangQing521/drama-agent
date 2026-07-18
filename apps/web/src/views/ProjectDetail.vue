<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getProjects, getScripts, getStoryboards } from '@/api/client';

interface RawProject {
  id: string;
  name: string;
  description: string | null;
  aspect_ratio: string;
  create_time: number;
  update_time: number;
}

const route = useRoute();
const router = useRouter();
const projectId = route.params.id as string;

const project = ref<RawProject | null>(null);
const scriptCount = ref(0);
const storyboardCount = ref(0);

onMounted(async () => {
  const projects = (await getProjects()) as RawProject[];
  project.value = projects.find((p) => p.id === projectId) || null;

  try {
    const scripts = (await getScripts(projectId)) as unknown[];
    scriptCount.value = scripts.length;
  } catch { /* ignore */ }

  try {
    const storyboards = (await getStoryboards(projectId)) as unknown[];
    storyboardCount.value = storyboards.length;
  } catch { /* ignore */ }
});

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

const quickLinks = [
  { path: 'scripts', icon: 'S', title: '集数管理', desc: '导入和编辑各集剧本' },
  { path: 'assets', icon: 'A', title: '资产中心', desc: '管理角色、场景和道具' },
  { path: 'canvas', icon: 'C', title: '生产画布', desc: '查看和编辑分镜' },
  { path: 'tasks', icon: 'T', title: '任务房间', desc: '复核并跟踪所有生产任务' },
  { path: 'agent', icon: 'AI', title: 'Agent', desc: 'AI 辅助生成和分析' },
];
</script>

<template>
  <div class="detail-page">
    <div class="content">
      <div class="header" v-if="project">
        <div>
          <span class="page-kicker">Project Overview</span>
          <h1 class="title">{{ project.name }}</h1>
          <p class="desc">{{ project.description || '暂无描述' }}</p>
        </div>
        <div class="meta-panel">
          <span class="meta-item">比例 {{ project.aspect_ratio }}</span>
          <span class="meta-item">创建 {{ formatDate(project.create_time) }}</span>
        </div>
      </div>

      <div class="stats">
        <div class="stat-card">
          <span class="stat-value">{{ scriptCount }}</span>
          <span class="stat-label">集数</span>
        </div>
        <div class="stat-card">
          <span class="stat-value">{{ storyboardCount }}</span>
          <span class="stat-label">分镜</span>
        </div>
      </div>

      <div class="section">
        <h2 class="section-title">快速入口</h2>
        <div class="quick-grid">
          <div
            v-for="link in quickLinks"
            :key="link.path"
            class="quick-card"
            @click="router.push(`/project/${projectId}/${link.path}`)"
          >
            <span class="quick-icon">{{ link.icon }}</span>
            <div class="quick-info">
              <span class="quick-title">{{ link.title }}</span>
              <span class="quick-desc">{{ link.desc }}</span>
            </div>
            <span class="quick-arrow">→</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.detail-page {
  flex: 1;
  overflow-y: auto;
  padding: var(--sp-8);
}

.content {
  max-width: 960px;
}

/* Header */
.header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--sp-6);
  margin-bottom: var(--sp-6);
  padding: var(--sp-8);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background:
    linear-gradient(135deg, rgba(105, 185, 177, 0.10), transparent 36%),
    linear-gradient(180deg, rgba(31, 37, 49, 0.96), rgba(18, 21, 28, 0.98));
  box-shadow: var(--shadow-md);
}

.title {
  font-family: var(--font-display);
  margin-top: var(--sp-2);
  font-size: 30px;
  font-weight: 700;
  color: var(--text-primary);
  margin-bottom: var(--sp-2);
}

.desc {
  font-size: 15px;
  color: var(--text-secondary);
  margin-bottom: var(--sp-4);
}

.meta {
  display: flex;
  gap: var(--sp-5);
}

.meta-panel {
  min-width: 210px;
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: rgba(8, 10, 14, 0.28);
}

.meta-item {
  font-size: 13px;
  color: var(--text-secondary);
}

/* Stats */
.stats {
  display: flex;
  gap: var(--sp-4);
  margin-bottom: var(--sp-8);
}

.stat-card {
  min-width: 150px;
  background: linear-gradient(180deg, rgba(31, 37, 49, 0.96), rgba(18, 21, 28, 0.98));
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: var(--sp-5) var(--sp-6);
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  min-width: 120px;
}

.stat-value {
  font-family: var(--font-mono);
  font-size: 28px;
  font-weight: 700;
  color: var(--accent);
}

.stat-label {
  font-size: 13px;
  color: var(--text-secondary);
}

/* Quick Links */
.section {
  margin-bottom: var(--sp-8);
}

.section-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: var(--sp-4);
}

.quick-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sp-4);
}

.quick-card {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--sp-4);
  padding: var(--sp-4) var(--sp-5);
  min-height: 90px;
  background: linear-gradient(180deg, rgba(31, 37, 49, 0.96), rgba(18, 21, 28, 0.98));
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.2s ease;
}

.quick-card:hover {
  border-color: var(--accent);
  box-shadow: var(--shadow-glow);
  transform: translateY(-1px);
}

.quick-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-md);
  background: var(--accent-subtle);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 800;
}

.quick-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.quick-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.quick-desc {
  font-size: 12px;
  color: var(--text-secondary);
}

.quick-arrow {
  color: var(--accent);
  font-size: 16px;
  opacity: 0;
  transform: translateX(-4px);
  transition: all 0.2s ease;
}

.quick-card:hover .quick-arrow {
  opacity: 1;
  transform: translateX(0);
}

@media (max-width: 760px) {
  .detail-page {
    padding: var(--sp-4);
  }

  .header {
    align-items: flex-start;
    flex-direction: column;
    padding: var(--sp-6);
  }

  .meta-panel {
    width: 100%;
  }

  .stats,
  .quick-grid {
    grid-template-columns: 1fr;
    display: grid;
  }
}
</style>
