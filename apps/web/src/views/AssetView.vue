<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useRoute } from 'vue-router';
import axios from 'axios';
import AssetDialog from '@/components/AssetDialog.vue';

const route = useRoute();
const projectId = route.params.id as string;

type AssetTab = 'characters' | 'scenes' | 'props';

interface Asset {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  appearance?: string | null;
  personality?: string | null;
  image_url: string | null;
  create_time: number;
}

const activeTab = ref<AssetTab>('characters');
const assets = ref<Asset[]>([]);
const loading = ref(false);
const searchQuery = ref('');

// Dialog state
const showDialog = ref(false);
const editData = ref<Asset | null>(null);

const tabs: Array<{ key: AssetTab; icon: string; label: string }> = [
  { key: 'characters', icon: 'C', label: '角色' },
  { key: 'scenes', icon: 'S', label: '场景' },
  { key: 'props', icon: 'P', label: '道具' },
];

const filteredAssets = computed(() => {
  if (!searchQuery.value.trim()) return assets.value;
  const q = searchQuery.value.toLowerCase();
  return assets.value.filter((a) =>
    a.name.toLowerCase().includes(q) ||
    (a.description && a.description.toLowerCase().includes(q))
  );
});

onMounted(() => loadAssets());

async function loadAssets() {
  loading.value = true;
  try {
    const { data } = await axios.get(`/api/${activeTab.value}`, { params: { projectId } });
    assets.value = data;
  } catch {
    assets.value = [];
  } finally {
    loading.value = false;
  }
}

function switchTab(tab: AssetTab) {
  activeTab.value = tab;
  searchQuery.value = '';
  loadAssets();
}

function openCreate() {
  editData.value = null;
  showDialog.value = true;
}

function openEdit(asset: Asset) {
  editData.value = asset;
  showDialog.value = true;
}

async function handleSave(data: { name: string; description: string; appearance?: string; personality?: string; imageUrl?: string }) {
  if (editData.value) {
    // Update
    await axios.patch(`/api/${activeTab.value}/${editData.value.id}`, data);
  } else {
    // Create
    await axios.post(`/api/${activeTab.value}`, { projectId, ...data });
  }
  showDialog.value = false;
  editData.value = null;
  await loadAssets();
}

async function handleDelete(id: string) {
  if (!confirm('确定删除？')) return;
  await axios.delete(`/api/${activeTab.value}/${id}`);
  await loadAssets();
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
}
</script>

<template>
  <div class="asset-page">
    <div class="page-header">
      <div>
        <span class="page-kicker">Asset Library</span>
        <h1 class="page-title">资产中心</h1>
      </div>
      <span class="asset-count">{{ filteredAssets.length }} 项</span>
    </div>

    <!-- Tabs -->
    <div class="tabs">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        class="tab"
        :class="{ active: activeTab === tab.key }"
        @click="switchTab(tab.key)"
      >
        <span class="tab-icon">{{ tab.icon }}</span>
        <span class="tab-label">{{ tab.label }}</span>
      </button>
    </div>

    <!-- Toolbar -->
    <div class="toolbar">
      <input
        v-model="searchQuery"
        class="input search-input"
        placeholder="搜索..."
      />
      <button class="btn btn--primary" @click="openCreate">
        ＋ 新建{{ tabs.find(t => t.key === activeTab)?.label }}
      </button>
    </div>

    <!-- Content -->
    <div v-if="loading" class="loading">
      <div class="loading-spinner"></div>
    </div>

    <div v-else-if="filteredAssets.length === 0" class="empty">
      <span class="empty-icon">{{ tabs.find(t => t.key === activeTab)?.icon }}</span>
      <h3>{{ searchQuery ? '没有匹配结果' : `暂无${tabs.find(t => t.key === activeTab)?.label}` }}</h3>
      <p v-if="!searchQuery">点击上方按钮创建</p>
    </div>

    <div v-else class="asset-grid">
      <div v-for="asset in filteredAssets" :key="asset.id" class="asset-card">
        <div class="card-main">
          <div v-if="asset.image_url" class="card-image">
            <img :src="asset.image_url" :alt="asset.name" />
          </div>
          <span v-else class="card-icon">{{ tabs.find(t => t.key === activeTab)?.icon }}</span>
          <div class="card-info">
            <h3 class="card-name">{{ asset.name }}</h3>
            <p class="card-desc">{{ asset.description || '暂无描述' }}</p>
            <div v-if="asset.appearance" class="card-detail">外貌: {{ asset.appearance }}</div>
            <div v-if="asset.personality" class="card-detail">性格: {{ asset.personality }}</div>
            <span class="card-time">{{ formatDate(asset.create_time) }}</span>
          </div>
        </div>
        <div class="card-actions">
          <button class="action-btn" @click="openEdit(asset)" title="编辑">✎</button>
          <button class="action-btn" @click="handleDelete(asset.id)" title="删除">×</button>
        </div>
      </div>
    </div>

    <!-- Dialog -->
    <AssetDialog
      :visible="showDialog"
      :asset-type="activeTab"
      :edit-data="editData"
      @close="showDialog = false; editData = null"
      @save="handleSave"
    />
  </div>
</template>

<style scoped>
.asset-page {
  flex: 1;
  overflow-y: auto;
  padding: var(--sp-8);
}

.page-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: var(--sp-5);
}

.page-title {
  margin-top: var(--sp-1);
  font-size: 26px;
  font-weight: 700;
  color: var(--text-primary);
}

.asset-count {
  padding: var(--sp-2) var(--sp-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: rgba(8, 10, 14, 0.30);
  color: var(--text-secondary);
  font-family: var(--font-mono);
  font-size: 12px;
}

/* Tabs */
.tabs {
  display: flex;
  gap: var(--sp-2);
  margin-bottom: var(--sp-4);
  padding: var(--sp-1);
  width: fit-content;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: rgba(8, 10, 14, 0.28);
}

.tab {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  min-width: 92px;
  padding: var(--sp-2) var(--sp-4);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.tab:hover { background: var(--bg-hover); color: var(--text-primary); }

.tab.active {
  background: linear-gradient(180deg, var(--accent-subtle), rgba(242, 184, 75, 0.05));
  border-color: var(--border-accent);
  color: var(--accent);
}

.tab-icon {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: var(--radius-sm);
  background: rgba(8, 10, 14, 0.26);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 800;
}

/* Toolbar */
.toolbar {
  display: flex;
  gap: var(--sp-3);
  margin-bottom: var(--sp-5);
  padding: var(--sp-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: rgba(18, 21, 28, 0.72);
}

.search-input {
  flex: 1;
  max-width: 300px;
}

/* Empty */
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--sp-12);
  text-align: center;
  gap: var(--sp-3);
}

.empty-icon { font-size: 48px; opacity: 0.4; }
.empty h3 { font-size: 18px; color: var(--text-primary); }
.empty p { color: var(--text-muted); }

/* Loading */
.loading {
  display: flex;
  justify-content: center;
  padding: var(--sp-12);
}

.loading-spinner {
  width: 24px;
  height: 24px;
  border: 2px solid var(--border);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }

/* Asset Grid */
.asset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
  gap: var(--sp-3);
}

.asset-card {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  background: linear-gradient(180deg, rgba(31, 37, 49, 0.96), rgba(18, 21, 28, 0.98));
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: var(--sp-4);
  transition: all 0.2s ease;
}

.asset-card:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-md);
}

.card-main {
  display: flex;
  gap: var(--sp-4);
  flex: 1;
  overflow: hidden;
}

.card-image {
  width: 72px;
  height: 72px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  flex-shrink: 0;
}

.card-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.card-icon {
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-sm);
  background: var(--accent-subtle);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 18px;
  font-weight: 800;
  flex-shrink: 0;
}

.card-info {
  flex: 1;
  overflow: hidden;
}

.card-name {
  font-size: 15px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: var(--sp-1);
}

.card-desc {
  font-size: 13px;
  color: var(--text-secondary);
  margin-bottom: var(--sp-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-detail {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-time {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: var(--sp-1);
  display: inline-block;
}

.card-actions {
  display: flex;
  gap: var(--sp-2);
  flex-shrink: 0;
  opacity: 1;
  transition: opacity 0.15s ease;
}

.asset-card:hover .card-actions {
  opacity: 1;
}

.action-btn {
  width: 28px;
  height: 28px;
  background: rgba(8, 10, 14, 0.26);
  border: 1px solid var(--border);
  color: var(--text-secondary);
  cursor: pointer;
  font-size: 14px;
  padding: var(--sp-1);
  border-radius: var(--radius-sm);
  transition: background 0.1s;
}

.action-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

@media (max-width: 820px) {
  .asset-page {
    padding: var(--sp-4);
  }

  .page-header,
  .toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .search-input {
    max-width: none;
  }

  .asset-grid {
    grid-template-columns: 1fr;
  }
}
</style>
