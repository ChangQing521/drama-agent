<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core';

interface Props {
  data: {
    label: string;
    status: string;
    dialogue: string | null;
    emotion: string | null;
  };
}

defineProps<Props>();

const statusConfig: Record<string, { color: string; label: string }> = {
  pending: { color: 'var(--text-muted)', label: '待处理' },
  generating: { color: 'var(--warning)', label: '生成中' },
  done: { color: 'var(--success)', label: '完成' },
  error: { color: 'var(--error)', label: '失败' },
};
</script>

<template>
  <div class="film-frame">
    <Handle type="target" :position="Position.Left" />

    <!-- Sprocket Holes (left) -->
    <div class="sprockets">
      <span class="sprocket"></span>
      <span class="sprocket"></span>
      <span class="sprocket"></span>
    </div>

    <!-- Frame Number -->
    <span class="frame-num">{{ data.label }}</span>

    <!-- Status Indicator -->
    <div class="status-bar">
      <span
        class="status-dot"
        :style="{ background: statusConfig[data.status]?.color || 'var(--text-muted)' }"
      ></span>
      <span class="status-text">{{ statusConfig[data.status]?.label || data.status }}</span>
    </div>

    <!-- Content -->
    <div class="frame-content">
      <div v-if="data.dialogue" class="dialogue">
        <span class="quote">"</span>{{ data.dialogue }}
      </div>
      <div v-if="data.emotion" class="emotion">{{ data.emotion }}</div>
      <div v-if="!data.dialogue && !data.emotion" class="placeholder">空白分镜</div>
    </div>

    <!-- Bottom Accent -->
    <div class="frame-accent" :style="{ background: statusConfig[data.status]?.color || 'var(--text-muted)' }"></div>

    <Handle type="source" :position="Position.Right" />
  </div>
</template>

<style scoped>
.film-frame {
  position: relative;
  width: 220px;
  background:
    linear-gradient(180deg, rgba(34, 40, 52, 0.98), rgba(16, 19, 26, 0.98));
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
  transition: all 0.2s ease;
  box-shadow: var(--shadow-sm);
}

.film-frame:hover {
  border-color: var(--accent);
  box-shadow: var(--shadow-glow);
  transform: translateY(-1px);
}

/* Sprocket Holes */
.sprockets {
  position: absolute;
  left: 6px;
  top: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
  pointer-events: none;
  z-index: 1;
}

.sprocket {
  display: block;
  width: 7px;
  height: 10px;
  background: var(--bg-void);
  border: 1px solid var(--border-subtle);
  border-radius: 2px;
}

/* Frame Number */
.frame-num {
  position: absolute;
  top: 8px;
  left: 22px;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 700;
  color: var(--accent);
  letter-spacing: 0.08em;
  z-index: 1;
}

/* Status Bar */
.status-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  padding-left: 22px;
  margin-top: 24px;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.status-text {
  font-size: 10px;
  font-weight: 500;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

/* Content */
.frame-content {
  padding: 12px 16px;
  padding-left: 22px;
  min-height: 58px;
}

.dialogue {
  font-size: 13px;
  color: var(--text-primary);
  line-height: 1.5;
  font-style: italic;
}

.quote {
  color: var(--accent);
  font-size: 18px;
  font-style: normal;
  line-height: 0;
  vertical-align: -4px;
  margin-right: 2px;
}

.emotion {
  font-size: 11px;
  color: var(--text-secondary);
  margin-top: 4px;
}

.placeholder {
  font-size: 12px;
  color: var(--text-muted);
  font-style: italic;
}

/* Bottom Accent */
.frame-accent {
  height: 4px;
  width: 100%;
  opacity: 0.6;
}
</style>
