<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core';

interface Props {
  data: {
    label: string;
    entityName: string;
    memoryCount: number;
    summaryPreview: string | null;
  };
}

defineProps<Props>();
</script>

<template>
  <div class="memory-node">
    <Handle type="target" :position="Position.Left" />
    <div class="node-header">
      <span class="node-icon">🧠</span>
      <span class="node-label">{{ data.entityName }}</span>
      <span v-if="data.memoryCount > 0" class="badge">{{ data.memoryCount }}</span>
    </div>
    <div v-if="data.summaryPreview" class="summary">{{ data.summaryPreview }}</div>
    <div class="node-accent node-accent--pink"></div>
    <Handle type="source" :position="Position.Right" />
  </div>
</template>

<style scoped>
.memory-node {
  position: relative;
  width: 200px;
  background: var(--bg-tertiary);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: var(--sp-3) var(--sp-4);
  font-size: 13px;
  transition: all 0.2s ease;
  overflow: hidden;
}
.memory-node:hover {
  border-color: #ec4899;
  box-shadow: 0 0 12px rgba(236, 72, 153, 0.15);
}
.node-header {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin-bottom: var(--sp-2);
}
.node-icon { font-size: 14px; }
.node-label { font-weight: 600; color: var(--text-primary); flex: 1; }
.badge {
  background: #ec4899;
  color: white;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  min-width: 18px;
  text-align: center;
}
.summary { font-size: 11px; color: var(--text-secondary); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.node-accent { position: absolute; bottom: 0; left: 0; right: 0; height: 2px; }
.node-accent--pink { background: #ec4899; }
</style>
