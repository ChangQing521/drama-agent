<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getProjects } from '@/api/client';

interface RawProject {
  id: string;
  name: string;
  description: string | null;
}

const route = useRoute();
const router = useRouter();
const projectId = route.params.id as string;
const project = ref<RawProject | null>(null);

const navItems = [
  { path: '', icon: '⌂', label: '项目概览' },
  { path: 'scripts', icon: 'S', label: '集数管理' },
  { path: 'assets', icon: 'A', label: '资产中心' },
  { path: 'canvas', icon: 'P', label: '提示词工作台' },
  { path: 'tasks', icon: 'T', label: '任务房间' },
  { path: 'agent', icon: 'AI', label: 'Agent' },
];

onMounted(async () => {
  const projects = (await getProjects()) as RawProject[];
  project.value = projects.find((p) => p.id === projectId) || null;
});

function isActive(path: string): boolean {
  const currentPath = route.path;
  if (path === '') {
    return currentPath === `/project/${projectId}`;
  }
  return currentPath.includes(`/project/${projectId}/${path}`);
}
</script>

<template>
  <div class="layout">
    <!-- Sidebar -->
    <aside class="sidebar">
      <div class="sidebar-header">
        <button class="btn btn--ghost back-btn" @click="router.push('/')">‹</button>
        <div class="project-info">
          <span class="project-name">{{ project?.name || '加载中...' }}</span>
          <span class="project-badge">Drama Project</span>
        </div>
      </div>

      <nav class="sidebar-nav">
        <router-link
          v-for="item in navItems"
          :key="item.path"
          :to="`/project/${projectId}/${item.path}`"
          class="nav-item"
          :class="{ active: isActive(item.path) }"
        >
          <span class="nav-icon">{{ item.icon }}</span>
          <span class="nav-label">{{ item.label }}</span>
        </router-link>
      </nav>

      <div class="sidebar-footer">
        <span class="footer-text">DramaEngine Studio</span>
      </div>
    </aside>

    <!-- Main Content -->
    <main class="main">
      <router-view />
    </main>
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  width: 100vw;
  height: 100vh;
  background: var(--bg-primary);
}

/* ── Sidebar ────────────────────────────────────────── */
.sidebar {
  width: 232px;
  background:
    linear-gradient(180deg, rgba(17, 23, 34, 0.98), rgba(9, 13, 20, 0.98));
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}

.sidebar::before {
  content: "";
  height: 2px;
  background: linear-gradient(90deg, var(--accent), var(--secondary));
  flex-shrink: 0;
}

.sidebar-header {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  padding: var(--sp-4);
  border-bottom: 1px solid var(--border);
  min-height: 68px;
}

.back-btn {
  width: 32px;
  height: 32px;
  padding: 0;
  justify-content: center;
  font-size: 22px;
}

.project-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
}

.project-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.project-badge {
  font-size: 10px;
  color: var(--accent);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

/* ── Navigation ─────────────────────────────────────── */
.sidebar-nav {
  flex: 1;
  padding: var(--sp-4) var(--sp-3);
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}

.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-height: 42px;
  padding: var(--sp-3) var(--sp-4);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  text-decoration: none;
  font-size: 13px;
  font-weight: 500;
  border: 1px solid transparent;
  transition: all 0.15s ease;
}

.nav-item:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.nav-item.active {
  background: linear-gradient(90deg, var(--accent-subtle), rgba(47, 124, 246, 0.05));
  color: var(--accent);
  border: 1px solid var(--border-accent);
}

.nav-item.active::before {
  content: "";
  position: absolute;
  left: -4px;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 999px;
  background: var(--accent);
}

.nav-icon {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  background: rgba(8, 10, 14, 0.34);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 800;
  text-align: center;
}

.nav-label {
  flex: 1;
}

/* ── Footer ─────────────────────────────────────────── */
.sidebar-footer {
  padding: var(--sp-4);
  border-top: 1px solid var(--border);
}

.footer-text {
  font-size: 11px;
  color: var(--text-faint);
  font-family: var(--font-mono);
}

/* ── Main Content ───────────────────────────────────── */
.main {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background:
    linear-gradient(90deg, rgba(255,255,255,0.015) 1px, transparent 1px),
    linear-gradient(180deg, rgba(255,255,255,0.012) 1px, transparent 1px),
    var(--bg-primary);
  background-size: 40px 40px;
}
</style>
