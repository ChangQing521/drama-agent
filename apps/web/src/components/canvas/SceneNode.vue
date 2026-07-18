<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core';

interface Props {
  data: {
    label: string;
    name: string;
    location: string | null;
    timeOfDay: string | null;
    mood: string | null;
  };
}

defineProps<Props>();
</script>

<template>
  <div class="node-card node-card--scene">
    <Handle type="target" :position="Position.Left" />
    <div class="node-header">
      <span class="node-icon">🏠</span>
      <span class="node-label">{{ data.name }}</span>
    </div>
    <div v-if="data.location" class="node-detail">{{ data.location }}</div>
    <div v-if="data.timeOfDay" class="node-detail">{{ data.timeOfDay }}</div>
    <div v-if="data.mood" class="node-mood">{{ data.mood }}</div>
    <div class="node-accent node-accent--amber"></div>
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
  border-color: var(--accent);
  box-shadow: var(--shadow-glow);
}
.node-header {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin-bottom: var(--sp-2);
}
.node-icon { font-size: 14px; }
.node-label { font-weight: 600; color: var(--text-primary); }
.node-detail { font-size: 11px; color: var(--text-secondary); margin-bottom: 2px; }
.node-mood { font-size: 11px; color: var(--accent); font-style: italic; margin-top: var(--sp-1); }
.node-accent { position: absolute; bottom: 0; left: 0; right: 0; height: 2px; }
.node-accent--amber { background: var(--accent); }
</style>
