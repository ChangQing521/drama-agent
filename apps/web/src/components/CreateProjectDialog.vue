<script setup lang="ts">
import { ref } from 'vue';

interface Props {
  visible: boolean;
}

defineProps<Props>();

interface Emits {
  (e: 'close'): void;
  (e: 'create', data: { name: string; description: string; aspectRatio: string }): void;
}

const emit = defineEmits<Emits>();

const name = ref('');
const description = ref('');
const aspectRatio = ref<'16:9' | '9:16' | '1:1'>('16:9');

const ratios = [
  { value: '16:9', label: '横屏', icon: '▭', desc: '适合短视频平台横版内容' },
  { value: '9:16', label: '竖屏', icon: '▯', desc: '适合抖音/快手等竖屏短剧' },
  { value: '1:1', label: '方形', icon: '□', desc: '适合社交媒体方形内容' },
];

function handleCreate() {
  if (!name.value.trim()) return;
  emit('create', {
    name: name.value.trim(),
    description: description.value.trim(),
    aspectRatio: aspectRatio.value,
  });
  name.value = '';
  description.value = '';
  aspectRatio.value = '16:9';
}

function handleClose() {
  name.value = '';
  description.value = '';
  aspectRatio.value = '16:9';
  emit('close');
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="visible" class="overlay" @click.self="handleClose">
        <div class="dialog">
          <!-- Header -->
          <div class="dialog-header">
            <div>
              <h2>创建新项目</h2>
              <p class="header-desc">配置项目基本信息，开始你的短剧创作</p>
            </div>
            <button class="close-btn" @click="handleClose">×</button>
          </div>

          <!-- Body -->
          <div class="dialog-body">
            <!-- Project Name -->
            <div class="form-group">
              <label class="form-label">
                项目名称
                <span class="required">*</span>
              </label>
              <input
                v-model="name"
                class="input"
                placeholder="例如：都市情感短剧"
                autofocus
                @keyup.enter="handleCreate"
              />
              <span class="form-hint">给你的短剧起一个名字</span>
            </div>

            <!-- Description -->
            <div class="form-group">
              <label class="form-label">项目简介</label>
              <textarea
                v-model="description"
                class="input textarea"
                placeholder="简要描述剧情概要、目标受众等（可选）"
                rows="3"
              ></textarea>
            </div>

            <!-- Aspect Ratio -->
            <div class="form-group">
              <label class="form-label">
                画面比例
                <span class="required">*</span>
              </label>
              <div class="ratio-grid">
                <div
                  v-for="ratio in ratios"
                  :key="ratio.value"
                  class="ratio-card"
                  :class="{ active: aspectRatio === ratio.value }"
                  @click="aspectRatio = ratio.value as typeof aspectRatio"
                >
                  <span class="ratio-icon">{{ ratio.icon }}</span>
                  <div class="ratio-info">
                    <span class="ratio-label">{{ ratio.label }}</span>
                    <span class="ratio-value">{{ ratio.value }}</span>
                  </div>
                  <span class="ratio-desc">{{ ratio.desc }}</span>
                  <div v-if="aspectRatio === ratio.value" class="ratio-check">✓</div>
                </div>
              </div>
            </div>
          </div>

          <!-- Footer -->
          <div class="dialog-footer">
            <button class="btn" @click="handleClose">取消</button>
            <button
              class="btn btn--primary"
              :disabled="!name.trim()"
              @click="handleCreate"
            >
              创建项目
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(3, 5, 8, 0.72);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.dialog {
  width: 520px;
  background: linear-gradient(180deg, rgba(31, 37, 49, 0.98), rgba(18, 21, 28, 0.98));
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
}

.dialog-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: var(--sp-5) var(--sp-6);
  border-bottom: 1px solid var(--border);
}

.dialog-header h2 {
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: var(--sp-1);
}

.header-desc {
  font-size: 13px;
  color: var(--text-secondary);
}

.close-btn {
  background: none;
  border: none;
  color: var(--text-muted);
  font-size: 20px;
  cursor: pointer;
  padding: 0 var(--sp-2);
  line-height: 1;
}

.close-btn:hover { color: var(--text-primary); }

.dialog-body {
  padding: var(--sp-6);
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}

.form-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-secondary);
}

.required {
  color: var(--accent);
  margin-left: 2px;
}

.form-hint {
  font-size: 11px;
  color: var(--text-muted);
}

.textarea {
  resize: vertical;
  min-height: 70px;
  font-family: var(--font-ui);
}

/* Ratio Grid */
.ratio-grid {
  display: flex;
  gap: var(--sp-3);
}

.ratio-card {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-4) var(--sp-3);
  background: rgba(8, 10, 14, 0.26);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.2s ease;
  position: relative;
}

.ratio-card:hover {
  border-color: var(--text-muted);
}

.ratio-card.active {
  border-color: var(--accent);
  background: var(--accent-subtle);
}

.ratio-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 28px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--accent);
  font-size: 18px;
  font-family: var(--font-mono);
}

.ratio-info {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.ratio-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.ratio-value {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text-muted);
}

.ratio-desc {
  font-size: 11px;
  color: var(--text-secondary);
  text-align: center;
  line-height: 1.3;
}

.ratio-check {
  position: absolute;
  top: var(--sp-2);
  right: var(--sp-2);
  width: 20px;
  height: 20px;
  background: var(--accent);
  color: var(--text-inverse);
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
}

/* Footer */
.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-3);
  padding: var(--sp-4) var(--sp-6);
  border-top: 1px solid var(--border);
}

.fade-enter-active, .fade-leave-active { transition: opacity 0.2s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
