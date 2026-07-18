<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core';

interface Props {
  data: {
    label: string;
    name: string;
    type: string | null;
    description: string | null;
  };
}

defineProps<Props>();
</script>

<template>
  <div class="node-card node-card--prop">
    <Handle type="target" :position="Position.Left" />
    <div class="node-header">
      <span class="node-icon">🎭</span>
      <span class="node-label">{{ data.name }}</span>
    </div>
    <div v-if="data.type" class="node-type">{{ data.type }}</div>
    <div v-if="data.description" class="node-desc">{{ data.description }}</div>
    <div class="node-accent node-accent--purple"></div>
    <Handle type="source" :position="Position.Right" />
  </div>
</template>

<style scoped>
.node-card {
  position: relative;
  width: 180px;
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: var(--sp-3) var(--sp-4);
  font-size: 13px;
  transition: all 0.2s ease;
  overflow: hidden;
}
.node-card:hover {
  border-color: #8b5cf6;
  box-shadow: 0 0 12px rgba(139, 92, 246, 0.15);
}
.node-header {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin-bottom: var(--sp-2);
}
.node-icon { font-size: 14px; }
.node-label { font-weight: 600; color: var(--text-primary); }
.node-type { font-size: 11px; color: #8b5cf6; margin-bottom: var(--sp-1); }
.node-desc { font-size: 11px; color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.node-accent { position: absolute; bottom: 0; left: 0; right: 0; height: 2px; }
.node-accent--purple { background: #8b5cf6; }
</style>
