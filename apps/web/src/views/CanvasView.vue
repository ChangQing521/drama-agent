<script setup lang="ts">
import { computed, markRaw, onMounted, onUnmounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { VueFlow } from '@vue-flow/core';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import { MiniMap } from '@vue-flow/minimap';
import StoryboardNodeComponent from '@/components/canvas/StoryboardNode.vue';
import CharacterNodeComponent from '@/components/canvas/CharacterNode.vue';
import SceneNodeComponent from '@/components/canvas/SceneNode.vue';
import PropNodeComponent from '@/components/canvas/PropNode.vue';
import MediaNodeComponent from '@/components/canvas/MediaNode.vue';
import MemoryNodeComponent from '@/components/canvas/MemoryNode.vue';
import {
  batchGenerateVideoPrompts,
  generateVideoPrompt,
  getStoryboards,
  updateStoryboard,
  submitVideoGeneration,
  listGenerationTasks,
  cancelGenerationTask,
  deleteGenerationTask,
  submitBatchVideo,
  uploadMediaFile,
  createMediaAsset,
  listMediaAssets,
  reconcileGenerationTasks,
  type GenerationTask,
  type MediaAsset,
  type VideoReference,
  type VideoPromptMode,
} from '@/api/client';

import '@vue-flow/core/dist/style.css';
import '@vue-flow/controls/dist/style.css';
import '@vue-flow/minimap/dist/style.css';

interface RawStoryboard {
  id: string;
  script_id: string;
  episode_number: number;
  scene_number: number;
  shot_type: string | null;
  camera_angle: string | null;
  camera_movement: string | null;
  dialogue: string | null;
  narration: string | null;
  action: string | null;
  emotion: string | null;
  duration: number | null;
  image_prompt: string | null;
  video_prompt: string | null;
  image_url: string | null;
  video_url: string | null;
  first_frame_url: string | null;
  last_frame_url: string | null;
  status: string;
  create_time: number;
  update_time: number;
}

interface CanvasNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: {
    label: string;
    status: string;
    dialogue: string | null;
    emotion: string | null;
  };
}

const route = useRoute();
const projectId = route.params.id as string;

const nodeTypes = {
  storyboard: markRaw(StoryboardNodeComponent),
  character: markRaw(CharacterNodeComponent),
  scene: markRaw(SceneNodeComponent),
  prop: markRaw(PropNodeComponent),
  media: markRaw(MediaNodeComponent),
  memory: markRaw(MemoryNodeComponent),
};

const storyboards = ref<RawStoryboard[]>([]);
const nodes = ref<CanvasNode[]>([]);
const edges = ref<Array<{ id: string; source: string; target: string; animated: boolean }>>([]);
const selectedStoryboardId = ref<string>('');
const checkedIds = ref<Set<string>>(new Set());
const promptDraft = ref('');
const modelName = ref('Seedance 2.0');
const promptMode = ref<VideoPromptMode>('multi-reference');
const styleText = ref('电影感短剧，真实光影，情绪化表演');
const loading = ref(false);
const generatingId = ref<string>('');
const batchGenerating = ref(false);
const saving = ref(false);
const toast = ref<{ type: 'success' | 'error'; text: string } | null>(null);
const activePanel = ref<'prompt' | 'generate' | 'tasks'>('prompt');
const videoTasks = ref<GenerationTask[]>([]);
const submittingVideo = ref(false);
const taskActionId = ref('');
const videoRatio = ref<'16:9' | '4:3' | '1:1' | '3:4' | '9:16' | '21:9' | 'adaptive'>('adaptive');
const videoResolution = ref<'480p' | '720p' | '1080p' | '4k'>('720p');
const videoDuration = ref(5);
const generateAudio = ref(true);
const returnLastFrame = ref(true);
const mediaAssets = ref<MediaAsset[]>([]);
const selectedMediaIds = ref<Set<string>>(new Set());
const uploadingMedia = ref(false);
const publicVideoUrl = ref('');
const batchSubmittingVideo = ref(false);
const reconciling = ref(false);
let taskTimer: number | undefined;

const promptModes: Array<{ value: VideoPromptMode; label: string }> = [
  { value: 'multi-reference', label: '多参参考' },
  { value: 'first-last-frame', label: '首尾帧' },
  { value: 'single-image', label: '单图' },
  { value: 'text-only', label: '纯文本' },
  { value: 'wan-2.6', label: 'Wan 2.6' },
];

const selectedStoryboard = computed(() => storyboards.value.find((item) => item.id === selectedStoryboardId.value) ?? null);
const selectedCount = computed(() => checkedIds.value.size);
const allChecked = computed(() => storyboards.value.length > 0 && checkedIds.value.size === storyboards.value.length);
const hasPrompt = computed(() => Boolean(selectedStoryboard.value?.video_prompt?.trim()));

onMounted(() => {
  loadStoryboards();
  loadVideoTasks();
  loadMediaAssets();
  taskTimer = window.setInterval(loadVideoTasks, 10000);
});
onUnmounted(() => window.clearInterval(taskTimer));

async function loadStoryboards() {
  loading.value = true;
  try {
    storyboards.value = (await getStoryboards(projectId)) as RawStoryboard[];
    buildFlow();
    if (!selectedStoryboardId.value && storyboards.value[0]) selectStoryboard(storyboards.value[0].id);
  } finally {
    loading.value = false;
  }
}

function buildFlow() {
  nodes.value = storyboards.value.map((sb, i) => ({
    id: sb.id,
    type: 'storyboard',
    position: { x: (i % 4) * 280, y: Math.floor(i / 4) * 210 + 80 },
    data: {
      label: `E${sb.episode_number}-${String(sb.scene_number).padStart(2, '0')}`,
      status: sb.status,
      dialogue: sb.dialogue,
      emotion: sb.emotion,
    },
  }));

  edges.value = [];
  for (let i = 1; i < nodes.value.length; i++) {
    edges.value.push({
      id: `e-${nodes.value[i - 1].id}-${nodes.value[i].id}`,
      source: nodes.value[i - 1].id,
      target: nodes.value[i].id,
      animated: storyboards.value[i].status === 'generating',
    });
  }
}

function selectStoryboard(id: string) {
  selectedStoryboardId.value = id;
  promptDraft.value = storyboards.value.find((item) => item.id === id)?.video_prompt ?? '';
}

function handleNodeClick(event: { node?: CanvasNode }) {
  if (event.node?.id) selectStoryboard(event.node.id);
}

function toggleChecked(id: string) {
  if (checkedIds.value.has(id)) checkedIds.value.delete(id);
  else checkedIds.value.add(id);
  checkedIds.value = new Set(checkedIds.value);
}

function toggleAllChecked() {
  checkedIds.value = allChecked.value ? new Set() : new Set(storyboards.value.map((item) => item.id));
}

async function handleGenerate() {
  const storyboard = selectedStoryboard.value;
  if (!storyboard || generatingId.value) return;
  generatingId.value = storyboard.id;
  try {
    const result = await generateVideoPrompt({
      projectId,
      storyboardId: storyboard.id,
      model: modelName.value,
      mode: promptMode.value,
      style: styleText.value,
      save: true,
    });
    applyPrompt(result.storyboardId, result.prompt);
    showToast('提示词已生成');
  } catch (err) {
    showToast(err instanceof Error ? err.message : '提示词生成失败', 'error');
  } finally {
    generatingId.value = '';
  }
}

async function handleBatchGenerate() {
  if (checkedIds.value.size === 0 || batchGenerating.value) return;
  batchGenerating.value = true;
  try {
    const result = await batchGenerateVideoPrompts({
      projectId,
      storyboardIds: [...checkedIds.value],
      model: modelName.value,
      mode: promptMode.value,
      style: styleText.value,
      save: true,
    });
    let successCount = 0;
    for (const item of result.results) {
      if (item.prompt) {
        applyPrompt(item.storyboardId, item.prompt);
        successCount++;
      }
    }
    checkedIds.value = new Set();
    showToast(`已生成 ${successCount} 条提示词`);
  } catch (err) {
    showToast(err instanceof Error ? err.message : '批量生成失败', 'error');
  } finally {
    batchGenerating.value = false;
  }
}

async function handleSavePrompt() {
  const storyboard = selectedStoryboard.value;
  if (!storyboard || saving.value) return;
  saving.value = true;
  try {
    await updateStoryboard(storyboard.id, { videoPrompt: promptDraft.value });
    applyPrompt(storyboard.id, promptDraft.value);
    showToast('提示词已保存');
  } catch (err) {
    showToast(err instanceof Error ? err.message : '保存失败', 'error');
  } finally {
    saving.value = false;
  }
}

async function copyPrompt() {
  if (!promptDraft.value.trim()) return;
  await navigator.clipboard?.writeText(promptDraft.value);
  showToast('已复制到剪贴板');
}

function applyPrompt(storyboardId: string, prompt: string) {
  const target = storyboards.value.find((item) => item.id === storyboardId);
  if (target) target.video_prompt = prompt;
  if (selectedStoryboardId.value === storyboardId) promptDraft.value = prompt;
}

function showToast(text: string, type: 'success' | 'error' = 'success') {
  toast.value = { type, text };
  window.setTimeout(() => {
    toast.value = null;
  }, 2600);
}

function formatShot(sb: RawStoryboard): string {
  return [sb.shot_type, sb.camera_angle, sb.camera_movement].filter(Boolean).join(' / ') || '未设置镜头';
}

async function loadVideoTasks() {
  try {
    videoTasks.value = await listGenerationTasks(projectId);
  } catch {
    // Background refresh should not interrupt prompt editing.
  }
}

function buildVideoReferences(sb: RawStoryboard): VideoReference[] {
  if (promptMode.value === 'text-only') return [];
  if (promptMode.value === 'first-last-frame') {
    const refs: VideoReference[] = [];
    const first = sb.first_frame_url || sb.image_url;
    if (first) refs.push({ type: 'scene', assetId: `${sb.id}-first`, url: first, role: 'first_frame' });
    if (sb.last_frame_url) {
      refs.push({ type: 'scene', assetId: `${sb.id}-last`, url: sb.last_frame_url, role: 'last_frame' });
    }
    return refs;
  }
  const refs: VideoReference[] = [];
  if (sb.image_url) {
    refs.push({
      type: 'scene',
      assetId: sb.id,
      url: sb.image_url,
      role: promptMode.value === 'single-image' ? 'first_frame' : 'reference_image',
    });
  }
  if (promptMode.value === 'multi-reference') {
    for (const asset of mediaAssets.value.filter((item) => selectedMediaIds.value.has(item.id))) {
      refs.push({
        type: asset.type === 'image' ? 'scene' : asset.type,
        assetId: asset.id,
        url: asset.url,
        role: asset.type === 'image' ? 'reference_image' : undefined,
      });
    }
  }
  return refs;
}

async function handleSubmitVideo() {
  const storyboard = selectedStoryboard.value;
  if (!storyboard || !promptDraft.value.trim() || submittingVideo.value) return;
  submittingVideo.value = true;
  try {
    await handleSavePrompt();
    await submitVideoGeneration({
      projectId,
      storyboardId: storyboard.id,
      prompt: promptDraft.value.trim(),
      references: buildVideoReferences(storyboard),
      ratio: videoRatio.value,
      duration: videoDuration.value,
      resolution: videoResolution.value,
      model: 'seedance-2.0',
      generateAudio: generateAudio.value,
      returnLastFrame: returnLastFrame.value,
    });
    await loadVideoTasks();
    activePanel.value = 'tasks';
    showToast('视频任务已提交');
  } catch (err) {
    showToast(err instanceof Error ? err.message : '视频任务提交失败', 'error');
  } finally {
    submittingVideo.value = false;
  }
}

async function handleBatchSubmitVideo() {
  if (checkedIds.value.size === 0 || batchSubmittingVideo.value) return;
  const selected = storyboards.value.filter((sb) => checkedIds.value.has(sb.id));
  const ready = selected.filter((sb) => sb.video_prompt?.trim());
  if (ready.length === 0) {
    showToast('所选分镜还没有视频提示词', 'error');
    return;
  }
  batchSubmittingVideo.value = true;
  try {
    await submitBatchVideo(projectId, ready.map((sb) => ({
      storyboardId: sb.id,
      prompt: sb.video_prompt!.trim(),
      references: buildVideoReferences(sb),
      ratio: videoRatio.value,
      duration: videoDuration.value,
      resolution: videoResolution.value,
      model: 'seedance-2.0',
      generateAudio: generateAudio.value,
      returnLastFrame: returnLastFrame.value,
    })));
    await loadVideoTasks();
    activePanel.value = 'tasks';
    checkedIds.value = new Set();
    showToast(`已提交 ${ready.length} 个视频任务`);
  } catch (err) {
    showToast(err instanceof Error ? err.message : '批量提交失败', 'error');
  } finally {
    batchSubmittingVideo.value = false;
  }
}

async function loadMediaAssets() {
  try {
    mediaAssets.value = await listMediaAssets(projectId);
  } catch {
    mediaAssets.value = [];
  }
}

async function handleMediaUpload(event: Event, type: 'image' | 'video' | 'audio') {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || uploadingMedia.value) return;
  uploadingMedia.value = true;
  try {
    const uploaded = await uploadMediaFile(type, file);
    const asset = await createMediaAsset({
      projectId,
      name: file.name,
      type,
      url: uploaded.url,
      mimeType: uploaded.mimeType,
      size: uploaded.size,
    });
    mediaAssets.value.unshift(asset);
    if (type !== 'video') toggleMediaAsset(asset.id);
    showToast(type === 'video' ? '视频已保存；提交时请使用公网地址' : '素材已上传并选中');
  } catch (err) {
    showToast(err instanceof Error ? err.message : '上传失败', 'error');
  } finally {
    uploadingMedia.value = false;
    input.value = '';
  }
}

async function addPublicVideoReference() {
  const url = publicVideoUrl.value.trim();
  if (!url.startsWith('https://') && !url.startsWith('http://') && !url.startsWith('asset://')) {
    showToast('请输入公网 URL 或 asset:// 素材 ID', 'error');
    return;
  }
  const asset = await createMediaAsset({
    projectId,
    name: `参考视频 ${mediaAssets.value.filter((item) => item.type === 'video').length + 1}`,
    type: 'video',
    url,
  });
  mediaAssets.value.unshift(asset);
  toggleMediaAsset(asset.id);
  publicVideoUrl.value = '';
  showToast('参考视频已添加');
}

function toggleMediaAsset(id: string) {
  if (selectedMediaIds.value.has(id)) selectedMediaIds.value.delete(id);
  else selectedMediaIds.value.add(id);
  selectedMediaIds.value = new Set(selectedMediaIds.value);
}

async function handleReconcile() {
  reconciling.value = true;
  try {
    const result = await reconcileGenerationTasks();
    await loadVideoTasks();
    showToast(`已核对 ${result.checked} 个任务，更新 ${result.updated} 个`);
  } catch (err) {
    showToast(err instanceof Error ? err.message : '任务对账失败', 'error');
  } finally {
    reconciling.value = false;
  }
}

async function handleCancelTask(task: GenerationTask) {
  taskActionId.value = task.id;
  try {
    await cancelGenerationTask(task.id);
    await loadVideoTasks();
    showToast('任务已取消');
  } catch (err) {
    showToast(err instanceof Error ? err.message : '取消失败', 'error');
  } finally {
    taskActionId.value = '';
  }
}

async function handleDeleteTask(task: GenerationTask) {
  taskActionId.value = task.id;
  try {
    await deleteGenerationTask(task.id);
    await loadVideoTasks();
    showToast('任务记录已删除');
  } catch (err) {
    showToast(err instanceof Error ? err.message : '删除失败', 'error');
  } finally {
    taskActionId.value = '';
  }
}

function taskLabel(task: GenerationTask): string {
  const labels: Record<string, string> = {
    pending: '准备中',
    queued: '排队中',
    running: '生成中',
    done: '已完成',
    error: '失败',
    cancelled: '已取消',
  };
  return labels[task.status] || task.remote_status || task.status;
}
</script>

<template>
  <div class="workbench-page">
    <Transition name="fade">
      <div v-if="toast" class="toast" :class="`toast--${toast.type}`">{{ toast.text }}</div>
    </Transition>

    <header class="topbar">
      <div>
        <span class="page-kicker">Prompt Workbench</span>
        <h1 class="title">生产画布</h1>
      </div>
      <div class="topbar-actions">
        <label class="field compact">
          <span>模型</span>
          <input v-model="modelName" class="input" placeholder="Seedance 2.0" />
        </label>
        <label class="field compact">
          <span>模式</span>
          <select v-model="promptMode" class="input select">
            <option v-for="mode in promptModes" :key="mode.value" :value="mode.value">{{ mode.label }}</option>
          </select>
        </label>
        <label class="field style-field">
          <span>风格</span>
          <input v-model="styleText" class="input" placeholder="电影感短剧，真实光影" />
        </label>
      </div>
    </header>

    <main class="workbench">
      <aside class="track-panel">
        <div class="panel-menu">
          <label class="check-all">
            <input type="checkbox" :checked="allChecked" @change="toggleAllChecked" />
            <span>{{ allChecked ? '取消全选' : '全选' }}</span>
          </label>
          <div class="batch-actions">
            <button class="btn" :disabled="selectedCount === 0 || batchGenerating" @click="handleBatchGenerate">
              {{ batchGenerating ? '生成中...' : `批量提示词${selectedCount ? ` (${selectedCount})` : ''}` }}
            </button>
            <button class="btn btn--primary" :disabled="selectedCount === 0 || batchSubmittingVideo" @click="handleBatchSubmitVideo">
              {{ batchSubmittingVideo ? '提交中...' : '批量视频' }}
            </button>
          </div>
        </div>

        <div v-if="loading" class="loading-state">加载分镜...</div>
        <div v-else-if="storyboards.length === 0" class="loading-state">暂无分镜</div>

        <div v-else class="track-list">
          <button
            v-for="sb in storyboards"
            :key="sb.id"
            class="track-item"
            :class="{ active: selectedStoryboardId === sb.id, checked: checkedIds.has(sb.id) }"
            @click="selectStoryboard(sb.id)"
          >
            <input type="checkbox" :checked="checkedIds.has(sb.id)" @click.stop="toggleChecked(sb.id)" />
            <span class="track-index">#{{ sb.scene_number }}</span>
            <span class="track-body">
              <span class="track-title">第 {{ sb.episode_number }} 集 / 分镜 {{ sb.scene_number }}</span>
              <span class="track-desc">{{ sb.action || sb.dialogue || '空白分镜' }}</span>
            </span>
            <span class="prompt-state" :class="{ ready: sb.video_prompt }">{{ sb.video_prompt ? '已生成' : '待生成' }}</span>
          </button>
        </div>
      </aside>

      <section class="canvas-column">
        <div class="canvas-area">
          <VueFlow :nodes="nodes" :edges="edges" :node-types="nodeTypes" fit-view-on-init @node-click="handleNodeClick">
            <Background :gap="22" :size="1" />
            <Controls />
            <MiniMap
              :pannable="true"
              :zoomable="true"
              :node-color="(n: CanvasNode) => n.data.status === 'done' ? '#36b37e' : n.data.status === 'generating' ? '#f5ba18' : '#4c566a'"
            />
          </VueFlow>
        </div>
      </section>

      <aside class="prompt-panel">
        <div class="prompt-header">
          <div>
            <span class="panel-eyebrow">Video Prompt</span>
            <h2>{{ selectedStoryboard ? `分镜 ${selectedStoryboard.scene_number}` : '未选择分镜' }}</h2>
          </div>
          <span class="status-pill" :class="{ ready: hasPrompt }">{{ hasPrompt ? 'Ready' : 'Draft' }}</span>
        </div>

        <div class="panel-tabs">
          <button :class="{ active: activePanel === 'prompt' }" @click="activePanel = 'prompt'">提示词</button>
          <button :class="{ active: activePanel === 'generate' }" @click="activePanel = 'generate'">生成设置</button>
          <button :class="{ active: activePanel === 'tasks' }" @click="activePanel = 'tasks'">
            任务 {{ videoTasks.length }}
          </button>
        </div>

        <template v-if="activePanel === 'prompt'">
        <div v-if="selectedStoryboard" class="shot-summary">
          <div class="summary-row">
            <span>镜头</span>
            <strong>{{ formatShot(selectedStoryboard) }}</strong>
          </div>
          <div class="summary-row">
            <span>时长</span>
            <strong>{{ selectedStoryboard.duration || 4 }}s</strong>
          </div>
          <p>{{ selectedStoryboard.action || selectedStoryboard.dialogue || '这个分镜还没有画面描述。' }}</p>
        </div>

        <textarea
          v-model="promptDraft"
          class="prompt-editor"
          :disabled="!selectedStoryboard"
          placeholder="选择分镜后生成或编辑视频提示词..."
        ></textarea>

        <div class="prompt-actions">
          <button class="btn" :disabled="!selectedStoryboard || !promptDraft.trim()" @click="copyPrompt">复制</button>
          <button class="btn" :disabled="!selectedStoryboard || saving" @click="handleSavePrompt">
            {{ saving ? '保存中...' : '保存' }}
          </button>
          <button class="btn btn--primary" :disabled="!selectedStoryboard || Boolean(generatingId)" @click="handleGenerate">
            {{ generatingId ? '生成中...' : '生成提示词' }}
          </button>
        </div>
        </template>

        <template v-else-if="activePanel === 'generate'">
          <div class="generation-form">
            <label class="field">
              <span>生成模型</span>
              <input class="input" value="Seedance 2.0" disabled />
            </label>
            <div class="form-grid">
              <label class="field">
                <span>画面比例</span>
                <select v-model="videoRatio" class="input select">
                  <option value="adaptive">智能适配</option>
                  <option v-for="ratio in ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9']" :key="ratio" :value="ratio">{{ ratio }}</option>
                </select>
              </label>
              <label class="field">
                <span>分辨率</span>
                <select v-model="videoResolution" class="input select">
                  <option value="480p">480p</option>
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                  <option value="4k">4K</option>
                </select>
              </label>
            </div>
            <label class="field">
              <span>时长：{{ videoDuration }} 秒</span>
              <input v-model.number="videoDuration" type="range" min="4" max="15" step="1" />
            </label>
            <label class="toggle-row">
              <input v-model="generateAudio" type="checkbox" />
              <span>生成同步声音</span>
            </label>
            <label class="toggle-row">
              <input v-model="returnLastFrame" type="checkbox" />
              <span>保存尾帧，用于连续镜头</span>
            </label>
            <div class="reference-summary">
              <span>输入素材</span>
              <strong>{{ selectedStoryboard ? buildVideoReferences(selectedStoryboard).length : 0 }} 个</strong>
              <p>素材会按照当前“{{ promptModes.find((item) => item.value === promptMode)?.label }}”模式提交。</p>
            </div>
            <div v-if="promptMode === 'multi-reference'" class="media-picker">
              <div class="media-picker-head">
                <span>参考素材</span>
                <span>{{ selectedMediaIds.size }} 已选</span>
              </div>
              <div class="upload-row">
                <label class="btn upload-btn">图片<input type="file" accept="image/*" @change="handleMediaUpload($event, 'image')" /></label>
                <label class="btn upload-btn">音频<input type="file" accept=".wav,.mp3,audio/*" @change="handleMediaUpload($event, 'audio')" /></label>
                <label class="btn upload-btn">视频<input type="file" accept=".mp4,.mov,video/*" @change="handleMediaUpload($event, 'video')" /></label>
              </div>
              <div class="public-url-row">
                <input v-model="publicVideoUrl" class="input" placeholder="公网视频 URL 或 asset:// ID" />
                <button class="btn" @click="addPublicVideoReference">添加</button>
              </div>
              <div class="media-list">
                <button
                  v-for="asset in mediaAssets"
                  :key="asset.id"
                  class="media-item"
                  :class="{ selected: selectedMediaIds.has(asset.id) }"
                  @click="toggleMediaAsset(asset.id)"
                >
                  <span class="media-type">{{ asset.type }}</span>
                  <span>{{ asset.name }}</span>
                  <strong>{{ selectedMediaIds.has(asset.id) ? '✓' : '+' }}</strong>
                </button>
              </div>
            </div>
          </div>
          <button
            class="btn btn--primary submit-video"
            :disabled="!selectedStoryboard || !promptDraft.trim() || submittingVideo"
            @click="handleSubmitVideo"
          >
            {{ submittingVideo ? '提交中...' : '生成视频' }}
          </button>
        </template>

        <div v-else class="task-center">
          <div class="task-toolbar">
            <span>最近 100 个视频任务</span>
            <div class="task-toolbar-actions">
              <button class="btn" :disabled="reconciling" @click="handleReconcile">{{ reconciling ? '核对中' : '官方对账' }}</button>
              <button class="btn" @click="loadVideoTasks">刷新</button>
            </div>
          </div>
          <div v-if="videoTasks.length === 0" class="loading-state">暂无视频任务</div>
          <article v-for="task in videoTasks" :key="task.id" class="task-card">
            <div class="task-card-head">
              <span class="task-status" :class="`task-status--${task.status}`">{{ taskLabel(task) }}</span>
              <time>{{ new Date(task.create_time).toLocaleString() }}</time>
            </div>
            <p>分镜 {{ storyboards.find((sb) => sb.id === task.storyboard_id)?.scene_number || '-' }}</p>
            <small v-if="task.error_message">{{ task.error_message }}</small>
            <video v-if="task.result_url" :src="task.result_url" controls preload="metadata"></video>
            <div class="task-actions">
              <button
                v-if="task.status === 'pending' || task.status === 'queued'"
                class="btn"
                :disabled="taskActionId === task.id"
                @click="handleCancelTask(task)"
              >取消</button>
              <button
                v-if="['done', 'error'].includes(task.status)"
                class="btn"
                :disabled="taskActionId === task.id"
                @click="handleDeleteTask(task)"
              >删除记录</button>
            </div>
          </article>
        </div>
      </aside>
    </main>
  </div>
</template>

<style scoped>
.workbench-page {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.topbar {
  min-height: 78px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-4);
  padding: var(--sp-4) var(--sp-5);
  border-bottom: 1px solid var(--border);
  background: rgba(22, 24, 31, 0.96);
}

.title {
  margin-top: 2px;
  font-size: 22px;
  line-height: 1.2;
}

.topbar-actions {
  display: flex;
  align-items: end;
  gap: var(--sp-3);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.field span {
  font-size: 11px;
  color: var(--text-muted);
}

.compact {
  width: 150px;
}

.style-field {
  width: 290px;
}

.select {
  appearance: auto;
}

.workbench {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 330px minmax(360px, 1fr) 430px;
}

.track-panel,
.prompt-panel {
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: rgba(18, 20, 27, 0.96);
}

.track-panel {
  border-right: 1px solid var(--border);
}

.prompt-panel {
  border-left: 1px solid var(--border);
  padding: var(--sp-4);
  gap: var(--sp-4);
}

.panel-menu {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  padding: var(--sp-3);
  border-bottom: 1px solid var(--border);
}

.batch-actions,
.task-toolbar-actions {
  display: flex;
  gap: var(--sp-2);
}

.check-all {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
  color: var(--text-secondary);
  font-size: 13px;
}

.track-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--sp-3);
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}

.track-item {
  width: 100%;
  min-height: 76px;
  display: grid;
  grid-template-columns: 18px 42px minmax(0, 1fr) 58px;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: rgba(9, 11, 16, 0.42);
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}

.track-item:hover,
.track-item.active {
  border-color: var(--td-brand-color, var(--accent));
  background: rgba(0, 82, 217, 0.10);
}

.track-index {
  display: grid;
  place-items: center;
  height: 42px;
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 800;
}

.track-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.track-title {
  font-size: 13px;
  font-weight: 700;
}

.track-desc {
  overflow: hidden;
  color: var(--text-muted);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.prompt-state,
.status-pill {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 3px 6px;
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  text-align: center;
}

.prompt-state.ready,
.status-pill.ready {
  border-color: rgba(54, 179, 126, 0.36);
  background: rgba(54, 179, 126, 0.12);
  color: var(--success);
}

.canvas-column {
  min-width: 0;
  min-height: 0;
  background:
    linear-gradient(90deg, rgba(255,255,255,0.020) 1px, transparent 1px),
    linear-gradient(180deg, rgba(255,255,255,0.016) 1px, transparent 1px),
    var(--bg-void);
  background-size: 36px 36px;
}

.canvas-area {
  width: 100%;
  height: 100%;
}

.canvas-area :deep(.vue-flow) {
  background: transparent !important;
}

.prompt-header {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: var(--sp-3);
}

.panel-eyebrow {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
}

.prompt-header h2 {
  margin-top: 2px;
  font-size: 19px;
}

.shot-summary {
  display: grid;
  gap: var(--sp-3);
  padding: var(--sp-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: rgba(8, 10, 14, 0.35);
}

.summary-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  color: var(--text-muted);
  font-size: 12px;
}

.summary-row strong {
  color: var(--text-secondary);
  font-weight: 600;
}

.shot-summary p {
  color: var(--text-primary);
  font-size: 13px;
  line-height: 1.55;
}

.prompt-editor {
  flex: 1;
  min-height: 260px;
  width: 100%;
  resize: none;
  padding: var(--sp-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  outline: none;
  background: #090b10;
  color: var(--text-primary);
  font-family: var(--font-ui);
  font-size: 13px;
  line-height: 1.65;
}

.prompt-editor:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-glow);
}

.prompt-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-3);
}

.panel-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  padding: 3px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-void);
}

.panel-tabs button {
  min-height: 32px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.panel-tabs button.active {
  background: var(--bg-elevated);
  color: var(--text-primary);
}

.generation-form,
.task-center {
  min-height: 0;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--sp-4);
  overflow-y: auto;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--sp-3);
}

.toggle-row {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  color: var(--text-secondary);
  font-size: 13px;
}

.reference-summary {
  padding: var(--sp-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: rgba(8, 10, 14, 0.35);
}

.reference-summary {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: var(--sp-2);
  font-size: 13px;
}

.reference-summary p {
  grid-column: 1 / -1;
  color: var(--text-muted);
  line-height: 1.5;
}

.submit-video {
  width: 100%;
  min-height: 42px;
}

.media-picker {
  display: grid;
  gap: var(--sp-2);
}

.media-picker-head,
.public-url-row,
.upload-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-2);
}

.media-picker-head {
  color: var(--text-muted);
  font-size: 12px;
}

.upload-btn {
  position: relative;
  flex: 1;
  justify-content: center;
  overflow: hidden;
  text-align: center;
}

.upload-btn input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.public-url-row .input {
  min-width: 0;
  flex: 1;
}

.media-list {
  display: grid;
  gap: 6px;
  max-height: 154px;
  overflow-y: auto;
}

.media-item {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr) 20px;
  align-items: center;
  gap: var(--sp-2);
  min-height: 36px;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-void);
  color: var(--text-secondary);
  text-align: left;
  cursor: pointer;
}

.media-item.selected {
  border-color: var(--accent);
  background: var(--accent-subtle);
}

.media-type {
  color: var(--text-muted);
  font-family: var(--font-mono);
  font-size: 10px;
  text-transform: uppercase;
}

.task-toolbar,
.task-card-head,
.task-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-2);
}

.task-toolbar {
  color: var(--text-muted);
  font-size: 12px;
}

.task-card {
  display: grid;
  gap: var(--sp-2);
  padding: var(--sp-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: rgba(8, 10, 14, 0.35);
}

.task-card time,
.task-card small {
  color: var(--text-muted);
  font-size: 11px;
}

.task-card small {
  color: var(--error);
  line-height: 1.45;
}

.task-card video {
  width: 100%;
  border-radius: var(--radius-sm);
  background: #000;
}

.task-status {
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 700;
}

.task-status--done { color: var(--success); }
.task-status--error { color: var(--error); }
.task-status--queued,
.task-status--running { color: var(--warning); }

.task-actions {
  justify-content: flex-end;
}

.loading-state {
  padding: var(--sp-8);
  color: var(--text-muted);
  text-align: center;
}

.toast {
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 20;
  padding: 10px 14px;
  border-radius: var(--radius-md);
  color: #fff;
  font-weight: 700;
  box-shadow: var(--shadow-lg);
}

.toast--success {
  background: var(--success);
}

.toast--error {
  background: var(--error);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@media (max-width: 1180px) {
  .workbench {
    grid-template-columns: 280px minmax(320px, 1fr);
  }

  .prompt-panel {
    display: none;
  }
}

@media (max-width: 760px) {
  .topbar,
  .topbar-actions {
    align-items: stretch;
    flex-direction: column;
  }

  .compact,
  .style-field {
    width: 100%;
  }

  .workbench {
    grid-template-columns: 1fr;
  }

  .track-panel {
    max-height: 280px;
    border-right: none;
    border-bottom: 1px solid var(--border);
  }
}
</style>
