<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import parseScript from '@/utils/parseScript';

interface Props {
  visible: boolean;
  projectId: string;
}

interface Emits {
  (e: 'close'): void;
  (e: 'imported'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

// State
const step = ref(1);
const content = ref('');
const customReg = ref('');
const regError = ref('');
const selectedIndices = ref<Set<number>>(new Set());

// Parse episodes reactively
const episodes = computed(() => {
  if (!content.value.trim()) return [];
  try {
    regError.value = '';
    return parseScript(content.value, customReg.value || undefined);
  } catch (e) {
    regError.value = e instanceof Error ? e.message : '正则表达式无效';
    return [];
  }
});

// Validate custom regex
watch(customReg, (val) => {
  if (!val) { regError.value = ''; return; }
  try {
    parseScript(content.value, val);
    regError.value = '';
  } catch (e) {
    regError.value = e instanceof Error ? e.message : '正则表达式无效';
  }
});

// Select all when episodes change
watch(episodes, (eps) => {
  selectedIndices.value = new Set(eps.map((_, i) => i));
});

function toggleSelect(index: number) {
  if (selectedIndices.value.has(index)) {
    selectedIndices.value.delete(index);
  } else {
    selectedIndices.value.add(index);
  }
  selectedIndices.value = new Set(selectedIndices.value);
}

function toggleAll() {
  if (selectedIndices.value.size === episodes.value.length) {
    selectedIndices.value = new Set();
  } else {
    selectedIndices.value = new Set(episodes.value.map((_, i) => i));
  }
}

// File upload
function handleFileDrop(e: DragEvent) {
  e.preventDefault();
  const file = e.dataTransfer?.files[0];
  if (file) readFile(file);
}

function handleFileSelect(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) readFile(file);
}

function readFile(file: File) {
  if (file.size > 10 * 1024 * 1024) {
    alert('文件大小不能超过 10MB');
    return;
  }

  const name = file.name.toLowerCase();
  if (name.endsWith('.docx')) {
    // DOCX: use mammoth to extract raw text
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const mammoth = await import('mammoth');
        const result = await mammoth.extractRawText({ arrayBuffer: reader.result as ArrayBuffer });
        content.value = result.value;
      } catch (err) {
        alert('DOCX 解析失败: ' + (err instanceof Error ? err.message : String(err)));
      }
    };
    reader.readAsArrayBuffer(file);
  } else {
    // TXT/MD: read as plain text
    const reader = new FileReader();
    reader.onload = () => {
      content.value = reader.result as string;
    };
    reader.readAsText(file);
  }
}

// Import
async function handleImport() {
  const selected = episodes.value.filter((_, i) => selectedIndices.value.has(i));
  if (selected.length === 0) return;

  try {
    for (const ep of selected) {
      await fetch(`/api/scripts/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: props.projectId,
          title: ep.chapter || `第${ep.index}集`,
          content: ep.text,
          episodeNumber: ep.index,
        }),
      });
    }
    emit('imported');
    handleClose();
  } catch (err) {
    alert('导入失败: ' + (err instanceof Error ? err.message : String(err)));
  }
}

function handleClose() {
  step.value = 1;
  content.value = '';
  customReg.value = '';
  regError.value = '';
  selectedIndices.value = new Set();
  emit('close');
}

function nextStep() {
  if (episodes.value.length > 0) step.value = 2;
}

function prevStep() {
  step.value = 1;
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) + '...' : text;
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="visible" class="overlay" @click.self="handleClose">
        <div class="dialog">
          <!-- Header -->
          <div class="dialog-header">
            <h2>批量导入集数</h2>
            <button class="close-btn" @click="handleClose">×</button>
          </div>

          <!-- Step 1: Input -->
          <div v-if="step === 1" class="dialog-body">
            <!-- Custom Regex -->
            <div class="form-group">
              <label class="form-label">集数正则表达式（可选）</label>
              <div class="regex-row">
                <input
                  v-model="customReg"
                  class="input"
                  placeholder="留空使用默认: 第X集"
                />
              </div>
              <span v-if="regError" class="form-error">{{ regError }}</span>
              <span v-else-if="customReg && episodes.length > 0" class="form-hint">
                匹配到 {{ episodes.length }} 集
              </span>
            </div>

            <!-- Upload Area -->
            <div
              class="upload-area"
              @click="$refs.fileInput?.click()"
              @dragover.prevent
              @drop="handleFileDrop"
            >
              <span class="upload-icon">TXT</span>
              <span class="upload-text">拖拽文件到此处，或点击上传</span>
              <span class="upload-hint">支持 .txt / .md / .docx，最大 10MB</span>
              <input
                ref="fileInput"
                type="file"
                accept=".txt,.md,.docx"
                @change="handleFileSelect"
                hidden
              />
            </div>

            <!-- Content Textarea -->
            <div class="form-group">
              <label class="form-label">
                剧本内容
                <span class="char-count">{{ content.length }} 字</span>
              </label>
              <textarea
                v-model="content"
                class="input textarea"
                placeholder="粘贴完整剧本内容..."
                rows="10"
              ></textarea>
            </div>

            <!-- Footer -->
            <div class="dialog-footer">
              <button class="btn" @click="handleClose">取消</button>
              <button
                class="btn btn--primary"
                :disabled="episodes.length === 0"
                @click="nextStep"
              >
                下一步（{{ episodes.length }} 集）
              </button>
            </div>
          </div>

          <!-- Step 2: Review & Select -->
          <div v-if="step === 2" class="dialog-body">
            <div class="review-header">
              <span>已解析 {{ episodes.length }} 集，已选 {{ selectedIndices.size }} 集</span>
              <button class="btn btn--ghost" @click="toggleAll">
                {{ selectedIndices.size === episodes.length ? '取消全选' : '全选' }}
              </button>
            </div>

            <!-- Episode Table -->
            <div class="episode-table">
              <div class="table-header">
                <span class="col-check"></span>
                <span class="col-index">集数</span>
                <span class="col-title">标题</span>
                <span class="col-preview">内容预览</span>
                <span class="col-length">字数</span>
              </div>
              <div class="table-body">
                <div
                  v-for="(ep, i) in episodes"
                  :key="i"
                  class="table-row"
                  :class="{ selected: selectedIndices.has(i) }"
                  @click="toggleSelect(i)"
                >
                  <span class="col-check">
                    <input type="checkbox" :checked="selectedIndices.has(i)" @click.stop />
                  </span>
                  <span class="col-index">第 {{ ep.index }} 集</span>
                  <span class="col-title">{{ ep.chapter }}</span>
                  <span class="col-preview">{{ truncate(ep.text, 60) }}</span>
                  <span class="col-length">{{ ep.text.length }}</span>
                </div>
              </div>
            </div>

            <!-- Footer -->
            <div class="dialog-footer">
              <button class="btn" @click="prevStep">上一步</button>
              <button
                class="btn btn--primary"
                :disabled="selectedIndices.size === 0"
                @click="handleImport"
              >
                导入 {{ selectedIndices.size }} 集
              </button>
            </div>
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
  width: 600px;
  max-height: 80vh;
  background: linear-gradient(180deg, rgba(31, 37, 49, 0.98), rgba(18, 21, 28, 0.98));
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  display: flex;
  flex-direction: column;
  box-shadow: var(--shadow-lg);
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-4) var(--sp-5);
  border-bottom: 1px solid var(--border);
}

.dialog-header h2 {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-primary);
}

.close-btn {
  background: none;
  border: none;
  color: var(--text-muted);
  font-size: 20px;
  cursor: pointer;
  padding: 0 var(--sp-2);
}

.close-btn:hover { color: var(--text-primary); }

.dialog-body {
  flex: 1;
  overflow-y: auto;
  padding: var(--sp-5);
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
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
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.char-count {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-muted);
}

.form-error {
  font-size: 12px;
  color: var(--error);
}

.form-hint {
  font-size: 12px;
  color: var(--success);
}

.regex-row {
  display: flex;
  gap: var(--sp-3);
}

.regex-row .input { flex: 1; }

/* Upload Area */
.upload-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-6);
  border: 1px dashed var(--border);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.2s ease;
}

.upload-area:hover {
  border-color: var(--accent);
  background: var(--accent-subtle);
}

.upload-icon {
  display: grid;
  place-items: center;
  width: 46px;
  height: 32px;
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-sm);
  background: var(--accent-subtle);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 800;
}
.upload-text { font-size: 13px; color: var(--text-secondary); }
.upload-hint { font-size: 11px; color: var(--text-muted); }

.textarea {
  resize: vertical;
  min-height: 150px;
  font-family: var(--font-ui);
}

/* Review */
.review-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: var(--text-secondary);
}

/* Table */
.episode-table {
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.table-header {
  display: flex;
  align-items: center;
  padding: var(--sp-2) var(--sp-3);
  background: var(--bg-elevated);
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.table-body {
  max-height: 300px;
  overflow-y: auto;
}

.table-row {
  display: flex;
  align-items: center;
  padding: var(--sp-2) var(--sp-3);
  border-top: 1px solid var(--border-subtle);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.1s ease;
}

.table-row:hover { background: var(--bg-hover); }
.table-row.selected { background: var(--accent-subtle); }

.col-check { width: 30px; }
.col-index { width: 80px; font-family: var(--font-mono); font-size: 12px; color: var(--accent); }
.col-title { width: 120px; font-weight: 500; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.col-preview { flex: 1; color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.col-length { width: 60px; text-align: right; font-family: var(--font-mono); font-size: 11px; color: var(--text-muted); }

/* Footer */
.dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-3);
  padding-top: var(--sp-4);
  border-top: 1px solid var(--border);
}

.fade-enter-active, .fade-leave-active { transition: opacity 0.2s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
