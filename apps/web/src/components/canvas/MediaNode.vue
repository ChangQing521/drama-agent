<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core';

interface Props {
  data: {
    label: string;
    mediaType: 'image' | 'video';
    mediaUrl: string | null;
    status: 'pending' | 'generating' | 'done' | 'error';
    prompt: string | null;
  };
}

defineProps<Props>();

const statusConfig: Record<string, { color: string; label: string }> = {
  pending: { color: 'var(--text-muted)', label: '待生成' },
  generating: { color: 'var(--warning)', label: '生成中' },
  done: { color: 'var(--success)', label: '完成' },
  error: { color: 'var(--error)', label: '失败' },
};
</script>

<template>
  <div class="media-node" :class="{ 'has-media': data.mediaUrl && data.status === 'done' }">
    <Handle type="target" :position="Position.Left" />

    <div class="node-header">
      <span class="node-icon">{{ data.mediaType === 'video' ? '🎥' : '🖼️' }}</span>
      <span class="node-label">{{ data.label }}</span>
      <span class="status-dot" :style="{ background: statusConfig[data.status]?.color }"></span>
    </div>

    <div class="media-preview">
      <img v-if="data.mediaType === 'image' && data.mediaUrl && data.status === 'done'" :src="data.mediaUrl" :alt="data.label" class="preview-img" />
      <video v-else-if="data.mediaType === 'video' && data.mediaUrl && data.status === 'done'" :src="data.mediaUrl" class="preview-img" muted loop autoplay />
      <div v-else class="placeholder">
        <span v-if="data.status === 'pending'">⏳</span>
        <span v-else-if="data.status === 'generating'" class="spin">⚙️</span>
        <span v-else-if="data.status === 'error'">❌</span>
        <span v-else>📷</span>
        <span class="placeholder-label">{{ statusConfig[data.status]?.label }}</span>
      </div>
    </div>

    <div v-if="data.prompt" class="prompt-text">{{ data.prompt }}</div>

    <div class="node-accent" :style="{ background: statusConfig[data.status]?.color }"></div>
    <Handle type="source" :position="Position.Right" />
  </div>
</template>

<style scoped>
.media-node {
  position: relative;
  width: 200px;
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: var(--sp-3);
  font-size: 13px;
  transition: all 0.2s ease;
  overflow: hidden;
}
.media-node.has-media { border-color: var(--success); }
.media-node:hover { border-color: var(--accent); box-shadow: var(--shadow-glow); }

.node-header {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin-bottom: var(--sp-2);
}
.node-icon { font-size: 14px; }
.node-label { font-weight: 600; color: var(--text-primary); flex: 1; }
.status-dot { width: 6px; height: 6px; border-radius: 50%; }

.media-preview {
  width: 100%;
  min-height: 80px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: var(--bg-secondary);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: var(--sp-2);
}
.preview-img { width: 100%; height: auto; display: block; }
.placeholder { display: flex; flex-direction: column; align-items: center; gap: var(--sp-1); padding: var(--sp-4); color: var(--text-muted); font-size: 20px; }
.placeholder-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; }
.spin { animation: spin 1.5s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.prompt-text { font-size: 11px; color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.node-accent { position: absolute; bottom: 0; left: 0; right: 0; height: 2px; opacity: 0.6; }
</style>
