<script setup lang="ts">
import { ref, watch } from 'vue';
import { uploadImage } from '@/api/client';

interface Props {
  visible: boolean;
  assetType: 'characters' | 'scenes' | 'props';
  editData?: {
    id: string;
    name: string;
    description: string | null;
    appearance?: string | null;
    personality?: string | null;
    image_url?: string | null;
  } | null;
}

const props = defineProps<Props>();

interface Emits {
  (e: 'close'): void;
  (e: 'save', data: { name: string; description: string; appearance?: string; personality?: string; imageUrl?: string }): void;
}

const emit = defineEmits<Emits>();

const name = ref('');
const description = ref('');
const appearance = ref('');
const personality = ref('');
const imageUrl = ref('');
const uploading = ref(false);

const typeLabels: Record<string, { create: string; edit: string; icon: string }> = {
  characters: { create: '创建角色', edit: '编辑角色', icon: '👤' },
  scenes: { create: '创建场景', edit: '编辑场景', icon: '🏠' },
  props: { create: '创建道具', edit: '编辑道具', icon: '🎭' },
};

watch(() => props.visible, (val) => {
  if (val && props.editData) {
    name.value = props.editData.name;
    description.value = props.editData.description || '';
    appearance.value = props.editData.appearance || '';
    personality.value = props.editData.personality || '';
    imageUrl.value = props.editData.image_url || '';
  } else if (val) {
    name.value = '';
    description.value = '';
    appearance.value = '';
    personality.value = '';
    imageUrl.value = '';
  }
});

async function handleImageUpload(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;

  uploading.value = true;
  try {
    const result = await uploadImage(file);
    imageUrl.value = result.url;
  } catch (err) {
    alert('上传失败: ' + (err instanceof Error ? err.message : String(err)));
  } finally {
    uploading.value = false;
  }
}

function handleDrop(e: DragEvent) {
  e.preventDefault();
  const file = e.dataTransfer?.files[0];
  if (file && file.type.startsWith('image/')) {
    const input = document.createElement('input');
    input.type = 'file';
    input.files = e.dataTransfer.files;
    handleImageUpload({ target: input } as unknown as Event);
  }
}

function removeImage() {
  imageUrl.value = '';
}

function handleSave() {
  if (!name.value.trim()) return;
  const data: { name: string; description: string; appearance?: string; personality?: string; imageUrl?: string } = {
    name: name.value.trim(),
    description: description.value.trim(),
  };
  if (props.assetType === 'characters') {
    data.appearance = appearance.value.trim();
    data.personality = personality.value.trim();
  }
  if (imageUrl.value) {
    data.imageUrl = imageUrl.value;
  }
  emit('save', data);
}

function handleClose() {
  emit('close');
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="visible" class="overlay" @click.self="handleClose">
        <div class="dialog">
          <div class="dialog-header">
            <h2>{{ editData ? typeLabels[assetType]?.edit : typeLabels[assetType]?.create }}</h2>
            <button class="close-btn" @click="handleClose">×</button>
          </div>

          <div class="dialog-body">
            <!-- Image Upload -->
            <div class="form-group">
              <label class="form-label">图片</label>
              <div class="image-area">
                <div v-if="imageUrl" class="image-preview">
                  <img :src="imageUrl" alt="" />
                  <button class="image-remove" @click="removeImage">×</button>
                </div>
                <label v-else class="image-upload" @dragover.prevent @drop="handleDrop">
                  <span v-if="uploading" class="upload-spinner"></span>
                  <template v-else>
                    <span class="upload-icon">IMG</span>
                    <span class="upload-text">点击或拖拽上传图片</span>
                    <span class="upload-hint">支持 jpg / png / webp，最大 10MB</span>
                  </template>
                  <input type="file" accept="image/*" @change="handleImageUpload" hidden />
                </label>
              </div>
            </div>

            <div class="form-group">
              <label class="form-label">名称 <span class="required">*</span></label>
              <input v-model="name" class="input" placeholder="输入名称" autofocus @keyup.enter="handleSave" />
            </div>

            <div class="form-group">
              <label class="form-label">描述</label>
              <textarea v-model="description" class="input textarea" placeholder="描述外观、特征等" rows="3"></textarea>
            </div>

            <template v-if="assetType === 'characters'">
              <div class="form-group">
                <label class="form-label">外貌</label>
                <textarea v-model="appearance" class="input textarea" placeholder="发型、服装、体型等" rows="2"></textarea>
              </div>
              <div class="form-group">
                <label class="form-label">性格</label>
                <textarea v-model="personality" class="input textarea" placeholder="性格特点、口头禅等" rows="2"></textarea>
              </div>
            </template>
          </div>

          <div class="dialog-footer">
            <button class="btn" @click="handleClose">取消</button>
            <button class="btn btn--primary" :disabled="!name.trim() || uploading" @click="handleSave">
              {{ editData ? '保存' : '创建' }}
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
  width: 480px;
  background: linear-gradient(180deg, rgba(31, 37, 49, 0.98), rgba(18, 21, 28, 0.98));
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-4) var(--sp-6);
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
  padding: var(--sp-6);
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
}

.required { color: var(--accent); }

.textarea {
  resize: vertical;
  min-height: 50px;
  font-family: var(--font-ui);
}

/* Image Upload */
.image-area {
  width: 100%;
}

.image-upload {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--sp-2);
  padding: var(--sp-6);
  border: 1px dashed var(--border);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all 0.2s ease;
}

.image-upload:hover {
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

.upload-spinner {
  width: 24px;
  height: 24px;
  border: 2px solid var(--border);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }

.image-preview {
  position: relative;
  width: 100%;
  max-height: 200px;
  border-radius: var(--radius-md);
  overflow: hidden;
  border: 1px solid var(--border);
}

.image-preview img {
  width: 100%;
  height: auto;
  max-height: 200px;
  object-fit: cover;
  display: block;
}

.image-remove {
  position: absolute;
  top: var(--sp-2);
  right: var(--sp-2);
  width: 24px;
  height: 24px;
  background: rgba(0, 0, 0, 0.6);
  border: none;
  border-radius: 50%;
  color: white;
  font-size: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.image-remove:hover {
  background: var(--error);
}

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
